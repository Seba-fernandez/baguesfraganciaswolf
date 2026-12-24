// control.js — la carga de un toque: que se aplica solo y que no.
//
// Sebas no quiere que la carga le pregunte nada. Entonces cada cosa cae en uno
// de tres lugares, y ninguno es una pregunta:
//   se aplica   lo que se leyo bien (y lo dudoso que una segunda fuente confirma)
//   se aparta   un precio dudoso: ese perfume queda como estaba y se informa
//   se frena    señales de que el catalogo ENTERO esta mal (otro archivo, un ciclo
//               viejo, muchos precios ilegibles): no cambia nada
// Funcion pura: scripts/qa/control.test.mjs.
import { compararCiclo, parecido } from './comparar.js';
import { nuevosParaAplicar, decisionInicial } from './panel.js';
import { codigoDeCiclo } from '../leer/leerVisor.js';
import { propuestaDePromos, promosCicloResultantes } from '../leer/leerPromos.js';
import { cruzador } from '../leer/cruce.js';
import { PRECIO_MIN, PRECIO_MAX } from '../../minis.js';

/** Mas que esta parte de la linea ilegible o con saltos raros: el problema es el catalogo, no el perfume. */
export const TOPE_DUDOSOS = 0.2;
const MINIMO_DUDOSOS = 5;

const pesos = (n) => `$ ${Number(n).toLocaleString('es-AR')}`;
const orden = (codigo) => { const m = String(codigo || '').match(/^C(\d{2})(\d{2})$/); return m ? Number(m[2]) * 100 + Number(m[1]) : 0; };
const posible = (n) => Number(n) >= PRECIO_MIN && Number(n) <= PRECIO_MAX;

/**
 *   filas      los perfumes de la base;  ajustes: settings
 *   leidos     { unlock: [...]|null, bagues: [...]|null }
 *   ofertas    lo de unlock.com.ar (cruce.js), [] si no contesto
 *   promos     lo de promosDelPdf() del PDF de Bagués, o null si no hubo PDF
 *   ciclo      { nombre, hasta }
 */
export function controlarCiclo({ filas, leidos, ofertas = [], promos = null, ciclo, ajustes = {} }) {
  const frenos = [];
  const apartados = [];
  const avisos = [];
  const actual = codigoDeCiclo(ajustes.ciclo_nombre);
  const nuevo = codigoDeCiclo(ciclo?.nombre);
  if (actual && nuevo && orden(nuevo) < orden(actual)) frenos.push(`Ese catálogo es del ${ciclo.nombre} y la tienda ya está en el ${ajustes.ciclo_nombre}.`);

  const enBase = new Map();
  for (const f of filas) for (const p of f.presentaciones || []) if (p?.codigo) enBase.set(String(p.codigo), { f, p });
  const cruzar = cruzador(ofertas);
  const segunda = (codigo) => {
    const x = enBase.get(String(codigo));
    return x && String(codigo).startsWith('2028') ? cruzar(x.f, x.p.ml) : null;
  };
  const frenarSiSonMuchos = (lista, que) => {
    for (const linea of ['unlock', 'bagues']) {
      const n = lista.filter((x) => x.linea === linea).length;
      const total = leidos[linea]?.length || 0;
      if (n >= MINIMO_DUDOSOS && n > total * TOPE_DUDOSOS) frenos.push(`${n} de ${total} precios de ${linea === 'unlock' ? 'Unlock' : 'Bagués'} ${que}. Puede haber cambiado el formato del catálogo.`);
    }
  };

  // 1. Precios que no se pudieron leer: la segunda fuente, o queda como estaba.
  const primera = compararCiclo(filas, leidos);
  const decisionesPrecio = {};
  const sinLeer = [];
  for (const x of primera.grupos.sinPrecio) {
    const s = x.enBase ? segunda(x.codigo) : null;
    if (s) {
      decisionesPrecio[x.codigo] = { modo: 'precio', precio: s.precio };
      avisos.push(`${x.nombre} (${x.codigo}): no se leía en el catálogo y tomé ${pesos(s.precio)} de unlock.com.ar.`);
    } else {
      decisionesPrecio[x.codigo] = { modo: x.enBase ? 'mantener' : 'omitir' };
      sinLeer.push(x);
      apartados.push({ codigo: x.codigo, nombre: x.nombre || x.codigo, motivo: x.enBase ? `no pude leer su precio; sigue a ${pesos(x.precioActual)}` : 'es nuevo y no pude leer su precio' });
    }
  }
  frenarSiSonMuchos(primera.grupos.sinPrecio, 'no se pudieron leer');
  const p = compararCiclo(filas, leidos, { decisionesPrecio });
  frenos.push(...p.bloqueos);

  // 2. Precios leidos pero dudosos: entran solo si la segunda fuente dice lo mismo.
  const saltos = p.grupos.precios.filter((x) => x.sospechoso && posible(x.antes.precio));
  // Uno que vuelve de estar pausado se compara contra un precio viejo: vale si es el de su bloque del catalogo.
  const vuelveConSuBloque = (x) => enBase.get(String(x.codigo)).p.activo === false
    && leidos[x.linea].filter((l) => l.precio === x.despues.precio).length > MINIMO_DUDOSOS;
  const noCoinciden = saltos.filter((x) => segunda(x.codigo)?.precio !== x.despues.precio && !vuelveConSuBloque(x));
  frenarSiSonMuchos(noCoinciden, 'cambian más de la mitad');
  const fuera = new Set();
  const apartar = (x, precio, motivo) => {
    if (fuera.has(x.codigo)) return;
    fuera.add(x.codigo);
    apartados.push({ codigo: x.codigo, nombre: `${x.nombre}${x.ml ? ` ${x.ml} ml` : ''}`, motivo });
  };
  for (const x of p.grupos.revisar) {
    if (!enBase.has(String(x.codigo)) || segunda(x.codigo)?.precio === x.precio) continue;
    apartar(x, x.precio, `leí ${pesos(x.precio)}, pero puede ser el precio de lista`);
  }
  for (const x of noCoinciden) apartar(x, x.despues.precio, `pasaba de ${pesos(x.antes.precio)} a ${pesos(x.despues.precio)}`);
  const operaciones = p.operaciones.filter((o) => !(fuera.has(o.codigo) && (o.tipo === 'precio' || o.tipo === 'activar')));

  // 3. Un precio imposible que quedo sin corregir no puede seguir a la vista.
  const tocados = new Set(operaciones.filter((o) => o.tipo === 'precio' || o.tipo === 'desactivar').map((o) => o.codigo));
  for (const [codigo, { f, p: pres }] of enBase) {
    const linea = codigo.startsWith('2028') ? 'unlock' : 'bagues';
    if (!leidos[linea] || pres.activo === false || posible(pres.precio) || tocados.has(codigo)) continue;
    operaciones.push({ tipo: 'desactivar', codigo });
    avisos.push(`${f.nombre} ${pres.ml} ml (${codigo}): lo pausé porque figura a ${pesos(pres.precio)} y no pude leer el correcto.`);
  }

  // 4. Lo nuevo entra si se sabe que perfume es. Si no, queda afuera y se avisa.
  const decisiones = {};
  for (const n of p.grupos.nuevos) {
    const raro = Boolean(n.leido?.revisar);
    if (decisionInicial(n).modo !== 'pendiente' && !raro) continue;
    decisiones[n.codigo] = { modo: 'omitir' };
    apartados.push({ codigo: n.codigo, nombre: n.leido?.titulo || (n.linea === 'unlock' ? 'Unlock nuevo' : 'Bagués nuevo'), motivo: `es nuevo (${n.leido?.ml || '?'} ml a ${pesos(n.leido?.precio)}) y no pude saber qué perfume es` });
  }
  const { lista: nuevos, faltan } = nuevosParaAplicar(p.grupos.nuevos, decisiones);
  for (const x of faltan) apartados.push({ codigo: x.codigo, nombre: 'Código nuevo', motivo: x.motivo });
  for (const t of p.grupos.types) {
    if (parecido(t.despues, t.inspirado) < 0.34) avisos.push(`${t.nombre} (${t.codigo}): el catálogo ahora dice “Type ${t.despues}”. Fijate si esa caja cambió de perfume.`);
  }

  // 5. Promos: las del PDF de este ciclo. Una del ciclo anterior no pasa al nuevo.
  const cambiaCiclo = Boolean(nuevo && nuevo !== actual);
  const viejas = ajustes.promos_ciclo || [];
  let promosCiclo = null;
  const cambiosGrupo = [];
  if (promos && leidos.bagues) {
    const pr = propuestaDePromos(promos, filas, viejas, leidos.bagues);
    const usadas = [];
    for (const r of pr.reglas) {
      if (!r.codigos.length) continue; // un 2x1 de otra cosa, no de perfumes
      if (r.bloqueos.length || usadas.some((u) => u.promo.grupo === r.promo.grupo)) {
        avisos.push(`Promo “${r.promo.titulo}” sin cargar: ${r.bloqueos[0] || 'hay otra con los mismos perfumes'}`);
        continue;
      }
      usadas.push(r);
      // Quien tiene el grupo pero no esta en las paginas de la promo, o vale otra cosa, sale del grupo.
      const precioDe = new Map(leidos.bagues.map((x) => [String(x.codigo), x.precio]));
      const ajenos = new Set([...r.fuera.map((x) => x.codigo), ...r.codigos.filter((c) => precioDe.get(c) && precioDe.get(c) !== r.promo.precio_par)]);
      cambiosGrupo.push(...r.cambiosGrupo.filter((x) => !ajenos.has(x.codigo)));
      for (const codigo of ajenos) if (enBase.get(codigo)?.p.grupo_promo) cambiosGrupo.push({ codigo, a: null });
    }
    const quedan = promosCicloResultantes(cambiaCiclo ? [] : viejas, usadas);
    if (JSON.stringify(quedan) !== JSON.stringify(viejas)) promosCiclo = quedan;
    for (const o of pr.otras) avisos.push(`El catálogo trae “llevá 1 por ${pesos(o.precio_1)} o 2 a ${pesos(o.precio_c_u_llevando_2)} c/u” (páginas ${o.desde} a ${o.hasta}). La tienda no sabe cobrar esa promo, así que no la cargué.`);
    avisos.push(...pr.avisos);
  } else if (cambiaCiclo && leidos.bagues) {
    if (viejas.length) { promosCiclo = []; avisos.push(`Saqué “${viejas.map((v) => v.titulo).join('”, “')}”: era del ciclo anterior.`); }
    avisos.push('Sin el PDF de Bagués no puedo saber si este ciclo trae un 2x1. Si lo trae, subí el PDF o cargalo abajo.');
  }

  const cicloNuevo = ciclo && (ciclo.nombre !== ajustes.ciclo_nombre || (ciclo.hasta && ciclo.hasta !== ajustes.ciclo_hasta)) ? ciclo : null;
  const cuenta = (tipo) => operaciones.filter((o) => o.tipo === tipo).length;
  return {
    frenos,
    operaciones,
    nuevos,
    ciclo: cicloNuevo,
    promosCiclo,
    cambiosGrupo,
    apartados,
    avisos,
    resumen: { precios: cuenta('precio'), salen: cuenta('desactivar'), vuelven: cuenta('activar'), nuevos: nuevos.length },
    alDia: !operaciones.length && !nuevos.length && !cicloNuevo && !promosCiclo && !cambiosGrupo.length,
  };
}

/** Lo que hay que mandar para volver a como estaba antes de `hecho` (lo que devolvio controlarCiclo). */
export function deshacerCiclo(hecho, filas, ajustes) {
  const antes = new Map(filas.flatMap((f) => (f.presentaciones || []).map((p) => [String(p.codigo), p])));
  const operaciones = [];
  for (const o of hecho.operaciones) {
    const p = antes.get(o.codigo);
    if (o.tipo === 'activar') operaciones.push({ tipo: 'desactivar', codigo: o.codigo });
    // Un precio imposible no vuelve: la base no lo acepta, y tampoco conviene.
    else if (o.tipo === 'desactivar' && posible(p.precio)) operaciones.push({ tipo: 'activar', codigo: o.codigo });
    else if (o.tipo === 'precio' && posible(p.precio)) operaciones.push({ tipo: 'precio', codigo: o.codigo, precio: Number(p.precio), precio_anterior: Number(p.precio_anterior) >= Number(p.precio) ? Number(p.precio_anterior) : null });
    else if (o.tipo === 'caja' && p.nombre_proveedor) operaciones.push({ tipo: 'caja', codigo: o.codigo, nombre_proveedor: p.nombre_proveedor });
  }
  for (const n of hecho.nuevos) operaciones.push({ tipo: 'desactivar', codigo: n.codigo });
  return {
    operaciones,
    nuevos: [],
    ciclo: hecho.ciclo ? { nombre: ajustes.ciclo_nombre, hasta: ajustes.ciclo_hasta } : null,
    promosCiclo: hecho.promosCiclo ? ajustes.promos_ciclo || [] : null,
    cambiosGrupo: hecho.cambiosGrupo.map((x) => ({ codigo: x.codigo, a: antes.get(String(x.codigo))?.grupo_promo || null })),
  };
}
