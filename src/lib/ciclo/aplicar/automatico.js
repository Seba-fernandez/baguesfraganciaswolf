// automatico.js — "Actualizar catálogo": lee, aplica lo seguro y trae las dudas.
//
// Este archivo solo busca y manda (importa servidor.js: es del panel). Que se
// aplica, que se consulta y que frena todo lo decide control.js, que es puro.
import { leerArchivo, aplicarCiclo, traerPreparado, traerTabla, traerPdfDeDrive, traerDecididas, anotarDecididas } from './servidor.js';
import { codigoDeCiclo, ciclosSiguientes } from '../leer/leerVisor.js';
import { prepararCiclo, leerBaguesOnline, leerUnlockOnline, unirBagues, ciclosParaHoy } from '../decidir/preparar.js';
import { ofertasDeShopify } from '../leer/cruce.js';
import { controlarCiclo, deshacerCiclo, resolverPendientes } from '../decidir/control.js';

const HOY = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Cordoba' });

/**
 * `archivos`: los que subio Sebas ([] = todo del catalogo online).
 * `alPaso(texto)`: para la pantalla.
 * Devuelve { frenos, alDia, ciclo, resumen, pendientes, detalle, avisos, deshacer } y no
 * toca la base si hay frenos o si no hay nada que cambiar.
 */
export async function actualizarCatalogo({ archivos = [], filas, ajustes, alPaso = () => {} }) {
  const subidos = {};
  for (const a of archivos) {
    alPaso(`Leyendo ${a.name}`);
    for (const l of [].concat(await leerArchivo(a, (n, t) => alPaso(`Leyendo ${a.name}: página ${n} de ${t}`)))) subidos[l.linea] = l;
  }
  const delArchivo = codigoDeCiclo((subidos.unlock || subidos.bagues)?.ciclo?.nombre);
  const cargado = codigoDeCiclo(ajustes.ciclo_nombre);
  const extra = [];

  alPaso('Leyendo los precios de Bagués');
  let online = null;
  try {
    online = await traerPreparado(delArchivo ? [delArchivo] : ciclosParaHoy(cargado, ciclosSiguientes(cargado), ajustes.ciclo_hasta, HOY()));
  } catch (e) {
    // Con un PDF en la mano se sigue; sin nada, no hay de donde leer.
    if (!archivos.length) throw e;
    extra.push(`No pude leer el catálogo online (${e.message}): usé solo lo que subiste.`);
  }
  const cual = online?.ciclo || delArchivo;
  if (!cual) throw new Error('No pude saber de qué ciclo es el catálogo.');

  alPaso('Buscando Unlock y las promos');
  const guardada = await traerTabla(cual);
  const ofertas = ofertasDeShopify(online?.unlock);
  const unlockOnline = online?.productosUnlock?.length ? leerUnlockOnline(online.productosUnlock, { tabla: guardada, ofertas, filas, mismoCiclo: cual === cargado }) : null;
  const deDrive = async (linea) => {
    try { return await traerPdfDeDrive(cual, linea); } catch (e) { extra.push(`No pude leer el PDF de ${linea === 'unlock' ? 'Unlock' : 'Bagués'} de Drive: ${e.message}.`); return null; }
  };
  const pdfUnlock = subidos.unlock || unlockOnline || guardada?.unlock.length ? null : await deDrive('unlock');
  // El PDF de Bagués pesa 35 MB: se baja solo al cambiar de ciclo (trae promos, cajas y tachados).
  const pdfBagues = subidos.bagues || (cual !== cargado ? await deDrive('bagues') : null);

  alPaso('Controlando los precios');
  const decididas = await traerDecididas();
  const listo = prepararCiclo({ ciclo: cual, productos: online?.productos || [], web: online?.web, tabla: guardada, unlockSubido: subidos.unlock?.leidos, unlockOnline, unlockPdf: pdfUnlock?.leidos, filas, ajustes, hastaPdf: (subidos.unlock || subidos.bagues || pdfUnlock || pdfBagues)?.ciclo?.hasta });
  const visor = online ? leerBaguesOnline(online.productos, listo.listas, filas, online.web) : null;
  const leidos = { unlock: listo.unlock, bagues: unirBagues(visor, pdfBagues?.leidos) };
  if (!leidos.unlock) extra.push('No pude leer Unlock de este ciclo: esos precios quedaron como estaban. Probá de nuevo más tarde o subí su PDF.');
  const plan = controlarCiclo({ filas, leidos, ofertas, promos: pdfBagues?.promos || null, ciclo: listo.ciclo, ajustes, codigoCiclo: cual, decididas, tachadosDudosos: listo.listasDeLaWeb && !pdfBagues ? listo.listas : {} });
  plan.avisos.push(...extra);
  const informe = { ciclo: listo.ciclo, alDia: plan.alDia, frenos: plan.frenos, resumen: plan.resumen, pendientes: plan.pendientes, detalle: plan.detalle, avisos: plan.avisos, promos: plan.promosCiclo };
  if (plan.frenos.length || plan.alDia) return informe;

  alPaso('Subiendo los cambios a la tienda');
  await aplicarCiclo({
    archivos: [...Object.values(subidos).map((a) => ({ nombre: a.nombre, linea: a.linea, paginas: a.paginas, tamano: a.tamano })), ...(online ? [{ nombre: `Catálogo online ${cual}`, linea: 'bagues' }] : [])],
    lectura: leidos,
    propuesta: { automatico: true, resumen: plan.resumen, pendientes: plan.pendientes, avisos: plan.avisos },
    ...plan,
  });
  return { ...informe, deshacer: deshacerCiclo(plan, filas, ajustes) };
}

/** Vuelve atras la ultima carga con lo que dejo `actualizarCatalogo` en `deshacer`. */
export const deshacerCatalogo = (deshacer) => aplicarCiclo({ archivos: [], lectura: {}, propuesta: { deshacer: true }, ...deshacer });

/** Guarda lo que Sebas decidio en la bandeja de dudas (una sola llamada: todo o nada). */
export async function guardarDecisiones(pendientes, decisiones, filas) {
  const plan = resolverPendientes(pendientes, decisiones, filas);
  if (plan.errores.length) throw new Error(plan.errores[0]);
  const decididas = pendientes.filter((x) => decisiones[x.id]).map((x) => ({ clave: x.clave, codigo: x.codigo, noVender: x.tipo === 'nuevo' && Boolean(decisiones[x.id].dejar) }));
  if (plan.operaciones.length + plan.nuevos.length) {
    await aplicarCiclo({ archivos: [], lectura: {}, propuesta: { decididas }, operaciones: plan.operaciones, nuevos: plan.nuevos });
  } else if (decididas.length) await anotarDecididas(decididas);
}
