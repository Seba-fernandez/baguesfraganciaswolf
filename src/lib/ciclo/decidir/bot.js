// bot.js — lo que el bot diario decide (scripts/bot/actualizar.mjs). Pura.
//
// Usa el mismo control que el boton del panel (control.js) y le suma dos cosas:
//   - lo que Sebas cambio a mano no se pisa: en el ciclo ya cargado solo se toca
//     un precio si CAMBIO EL CATALOGO y la tienda seguia con el anterior;
//   - los avisos: que hizo, que falta decidir y si falta el catalogo.
import { prepararCiclo, leerBaguesOnline, leerUnlockOnline, ciclosParaHoy } from './preparar.js';
import { controlarCiclo } from './control.js';
import { codigoDeCiclo, ciclosSiguientes } from '../leer/leerVisor.js';
import { ofertasDeShopify } from '../leer/cruce.js';
import { completarUnlock, tachadosImpresos, paginasConPromo, cierreImpreso } from '../leer/leerPaginas.js';

const DIA = 86400000;
/** Cuantos dias esperar a que salga la linea que falta antes de seguir con la otra. */
export const DIAS_DE_ESPERA = 3;
const pesos = (n) => `$ ${Number(n).toLocaleString('es-AR')}`;
const dias = (desde, hasta) => Math.round((Date.parse(`${hasta}T12:00:00Z`) - Date.parse(`${desde}T12:00:00Z`)) / DIA);

/** Que catalogos buscar hoy, en orden. */
export function catalogosDeHoy(ajustes, hoy) {
  const cargado = codigoDeCiclo(ajustes.ciclo_nombre);
  return ciclosParaHoy(cargado, ciclosSiguientes(cargado), ajustes.ciclo_hasta, hoy);
}

/** Lo que Sebas ya contesto y la ultima lectura del catalogo de ese ciclo, de las cargas guardadas. */
export function historia(cargas, ciclo) {
  const decididas = cargas.flatMap((c) => c.propuesta?.decididas || []);
  const ultima = cargas.find((c) => c.aplicada_en && c.lectura?.bagues && (c.archivos || []).some((a) => String(a.nombre).includes(ciclo)));
  const antes = new Map(['unlock', 'bagues'].flatMap((l) => ultima?.lectura?.[l] || []).map((p) => [String(p.codigo), p]));
  const consultadas = new Set((cargas.find((c) => c.propuesta?.pendientes)?.propuesta.pendientes || []).map((x) => x.clave));
  return { decididas, antes, consultadas };
}

/**
 *   online   { ciclo, bagues: [...], unlock: [...]|null } del visor
 *   webs     { bagues, unlock }: products.json de cada tienda ([] si no contesto)
 *   paginas  { bagues, unlock }: OCR, o null si no se corrio
 * Devuelve el plan de control.js con `cambiaCiclo`, `esperar` y `nuevasDudas`.
 */
export function planDelBot({ filas, ajustes, cargas, online, webs, tabla = null, paginas = null, hoy }) {
  const cargado = codigoDeCiclo(ajustes.ciclo_nombre);
  const cambiaCiclo = online.ciclo !== cargado;
  const { decididas, antes, consultadas } = historia(cargas, online.ciclo);
  if (cambiaCiclo && !online.unlock?.length && ajustes.ciclo_hasta && dias(ajustes.ciclo_hasta, hoy) < DIAS_DE_ESPERA) return { esperar: true, cambiaCiclo };

  const web = webs.bagues.filter((p) => /eau de parfum/i.test(p.title)).map((p) => ({
    titulo: p.title,
    precio: Math.round(Number(p.variants?.[0]?.price)) || null,
    lista: Math.round(Number(p.variants?.[0]?.compare_at_price)) || null,
    descripcion: String(p.body_html || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200),
  }));
  const ofertas = ofertasDeShopify(webs.unlock);
  let unlock = online.unlock?.length ? leerUnlockOnline(online.unlock, { tabla, ofertas, filas, mismoCiclo: !cambiaCiclo }) : null;
  if (unlock && paginas) unlock = completarUnlock(unlock, paginas.unlock);
  const listo = prepararCiclo({ ciclo: online.ciclo, productos: online.bagues, web, tabla, unlockOnline: unlock, filas, ajustes, hastaPdf: paginas ? cierreImpreso(paginas.unlock, online.ciclo) : null });
  const impresos = paginas ? tachadosImpresos(online.bagues, paginas.bagues) : {};
  const listas = { ...listo.listas, ...impresos };
  const dudosos = listo.listasDeLaWeb ? Object.fromEntries(Object.entries(listo.listas).filter(([precio]) => !impresos[precio])) : {};
  const plan = controlarCiclo({
    filas, ofertas, ajustes, decididas, codigoCiclo: online.ciclo, tachadosDudosos: dudosos, ciclo: listo.ciclo,
    leidos: { unlock: listo.unlock, bagues: leerBaguesOnline(online.bagues, listas, filas, web) },
  });
  plan.avisos = plan.avisos.filter((a) => !/^Sin el PDF de Bagués/.test(a));

  if (!cambiaCiclo) {
    // Mismo ciclo: solo lo que cambio el catalogo, y solo si Sebas no lo habia tocado.
    const enTienda = new Map(filas.flatMap((f) => (f.presentaciones || []).map((p) => [String(p.codigo), p])));
    const leidoAhora = new Map([...(listo.unlock || []), ...online.bagues].map((p) => [String(p.codigo), p]));
    plan.operaciones = plan.operaciones.filter((o) => {
      const previo = antes.get(o.codigo);
      const suyo = enTienda.get(o.codigo);
      if (o.tipo === 'desactivar') return Boolean(previo);
      if (!previo?.precio) return false;
      if (o.tipo === 'precio') return leidoAhora.get(o.codigo)?.precio !== previo.precio && Number(suyo?.precio) === previo.precio;
      return false;
    });
    plan.nuevos = plan.nuevos.filter((n) => !antes.has(n.codigo));
    plan.promosCiclo = null;
    plan.cambiosGrupo = [];
    plan.ciclo = null;
    plan.alDia = !plan.operaciones.length && !plan.nuevos.length;
  }
  const conPromo = paginas && cambiaCiclo ? paginasConPromo(online.bagues, paginas.bagues) : [];
  if (conPromo.length) plan.avisos.push(`Parece haber una promo de cantidad en los perfumes (páginas ${conPromo.join(', ')}). Miralo y, si es un 2x1, cargalo en “Promo 2x1 en la tienda”.`);
  const vivos = new Set(plan.operaciones.map((o) => o.codigo));
  for (const k of ['bajan', 'suben', 'vuelven', 'salen']) plan.detalle[k] = plan.detalle[k].filter((x) => vivos.has(x.codigo));
  plan.detalle.nuevos = plan.detalle.nuevos.filter((x) => plan.nuevos.some((n) => n.codigo === x.codigo));
  return { ...plan, cambiaCiclo, nombre: listo.ciclo.nombre, leidos: { unlock: listo.unlock, bagues: online.bagues }, nuevasDudas: plan.pendientes.filter((x) => !consultadas.has(x.clave)) };
}

const PANEL = 'https://baguesfraganciaswolf.vercel.app/panel/productos/ciclo';
const lista = (items, texto) => items.slice(0, 40).map((x) => `- ${texto(x)}`).join('\n') + (items.length > 40 ? `\n- y ${items.length - 40} más` : '');

/** El aviso para Sebas (issue de GitHub, que le llega por mail), o null si no hay nada que contar. */
export function avisoDelBot({ plan, ajustes, publicado, hoy }) {
  const partes = [];
  let titulo = null;
  const vencio = ajustes.ciclo_hasta && dias(ajustes.ciclo_hasta, hoy) > 0;
  if (vencio && (!publicado || publicado === codigoDeCiclo(ajustes.ciclo_nombre))) {
    return { titulo: 'Falta el catálogo nuevo', cuerpo: `El ${ajustes.ciclo_nombre} venció el ${ajustes.ciclo_hasta.split('-').reverse().join('/')} y no encuentro el siguiente en catalogo.bagues.net.\n\nLo sigo buscando todos los días. Si ya lo tenés, pasame el link o el PDF, o subilo en ${PANEL}` };
  }
  if (!plan || plan.esperar) return null;
  if (plan.frenos.length) {
    return { titulo: `No cargué el ${plan.nombre}: algo no cierra`, cuerpo: `No cambié nada en la tienda.\n\n${lista(plan.frenos, (x) => x)}\n\nMiralo en ${PANEL}` };
  }
  if (!plan.alDia) {
    titulo = plan.cambiaCiclo ? `Tienda actualizada al ${plan.nombre}` : 'Actualicé precios que cambiaron en el catálogo';
    const d = plan.detalle;
    partes.push([`Bajaron ${d.bajan.length}`, `subieron ${d.suben.length}`, `nuevos ${d.nuevos.length}`, `volvieron ${d.vuelven.length}`, `salieron ${d.salen.length}`].join(', ') + '.');
    if (!plan.cambiaCiclo) partes.push(lista([...d.bajan, ...d.suben], (x) => `${x.nombre} ${x.ml} ml: de ${pesos(x.antes)} a ${pesos(x.despues)}`));
    if (d.nuevos.length) partes.push(`**Nuevos**\n${lista(d.nuevos, (x) => `${x.nombre} ${x.ml} ml, ${pesos(x.despues)}`)}`);
  }
  if (plan.nuevasDudas.length) {
    titulo = titulo ? `${titulo}, y ${plan.nuevasDudas.length} para decidir` : `Catálogo: ${plan.nuevasDudas.length} para decidir`;
    partes.push(`**Para que decidas** (se contesta en ${PANEL})\n${lista(plan.nuevasDudas, (x) => `\`${x.nombre}\`${x.ml ? ` ${x.ml} ml` : ''}: ${x.motivo}${x.opciones.length ? ` ${x.opciones.map((o) => pesos(o.precio)).join(' o ')}.` : ''}`)}`);
  }
  if (titulo && plan.avisos.length) partes.push(`**Para saber**\n${lista(plan.avisos, (x) => x)}`);
  return titulo ? { titulo, cuerpo: partes.filter(Boolean).join('\n\n') } : null;
}
