// preparar.js — junta las fuentes del ciclo para la carga de un toque.
//
// Junta lo publicado y completa lo que antes se copiaba a mano:
//   precios de Bagués   el visor (por codigo)
//   tachado             1) la tabla del ciclo si esta en src/data/ciclos,
//                       2) el que ya tiene la tienda para ese precio (mismo ciclo),
//                       3) el que muestra bagues.com.ar
//   nombre de lo nuevo  el "Type" de bagues.com.ar
//   hasta cuando va     la tabla, o el cierre anterior + 28 dias
//   Unlock              la tabla del ciclo o el PDF de la carpeta de Drive
// Pura: scripts/qa/proceso.test.mjs. Nada de esto escribe en la base.
import { leerVisor, bloquesDePrecio, codigoDeCiclo } from './leerVisor.js';

const DIAS_DE_CICLO = 28; // 10/26 al 13/26: 16/10, 13/11, 11/12 y 8/1
const plano = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '')
  .replace(/eau de (parfum|toilette)|\bby bagues\b/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();

/** "Type: Her – Burberry." -> "Her de Burberry". null si la ficha no lo dice. */
export function typeDeFicha(descripcion) {
  const m = String(descripcion || '').match(/\bType:?\s+([^.]{2,70}?)(?:\s+by\s+Bagu[ée]s\b|\.|\s{2,}|$)/i);
  return m ? m[1].trim().replace(/\s+[–-]\s+/, ' de ') : null;
}

export function cierreSiguiente(hasta) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(hasta || '')) return null;
  const d = new Date(`${hasta}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + DIAS_DE_CICLO);
  return d.toISOString().slice(0, 10);
}

/** Que catalogos buscar: el vigente mientras dure; vencido, el que sigue (y si no salio, el mismo). */
export function ciclosParaHoy(cargado, siguientes, hasta, hoy) {
  const vencido = !hasta || hasta < hoy;
  return [...(vencido ? siguientes : []), cargado].filter(Boolean);
}

/**
 * Bagués del visor y del PDF en una sola lista. El precio es el del visor (son
 * datos, no un dibujo); el PDF completa tachado, caja y Type.
 */
export function unirBagues(visor, pdf) {
  if (!visor || !pdf) return visor || pdf || null;
  const delPdf = new Map(pdf.map((p) => [String(p.codigo), p]));
  return visor.map((v) => {
    const p = delPdf.get(v.codigo);
    if (!p) return v;
    const lista = p.precio === v.precio ? p.precio_anterior ?? null : v.precio_anterior;
    return { ...p, ...v, precio_anterior: v.precio && lista > v.precio ? lista : null, caja: p.caja || v.caja || '', type: p.type || v.type || '', genero: p.genero || v.genero };
  });
}

/** El valor mas repetido, o null. */
function masRepetido(valores) {
  const cuenta = new Map();
  for (const v of valores) if (v) cuenta.set(v, (cuenta.get(v) || 0) + 1);
  return [...cuenta].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

/** { [precio]: tachado } para cada bloque de precio del visor. */
export function tachadosDe(productos, { tabla, web = [], filas = [], mismoCiclo }) {
  const enTienda = mismoCiclo
    ? filas.flatMap((f) => (f.presentaciones || []).filter((p) => String(p.codigo).startsWith('1028') && p.activo !== false)) : null;
  const salida = {};
  for (const { precio } of bloquesDePrecio(productos)) {
    const deTabla = (tabla?.bagues || []).filter((p) => p.precio === precio);
    const cargados = (enTienda || []).filter((p) => Number(p.precio) === precio);
    // El primero que CONOCE ese precio decide, aunque diga "sin tachado".
    const fuente = deTabla.length ? deTabla.map((p) => p.precio_anterior)
      : cargados.length ? cargados.map((p) => Number(p.precio_anterior))
        : web.filter((p) => p.precio === precio).map((p) => p.lista);
    const lista = masRepetido(fuente);
    if (lista > precio) salida[precio] = String(lista);
  }
  return salida;
}

/** A los codigos que la tienda no tiene les pone caja, Type y genero, para darlos de alta sin escribir. */
export function conFicha(leidos, filas, web) {
  const conocidos = new Set(filas.flatMap((f) => (f.presentaciones || []).map((p) => String(p.codigo))));
  return leidos.map((p) => {
    if (conocidos.has(p.codigo)) return p;
    const fichas = web.filter((w) => plano(w.titulo) === plano(p.titulo));
    const type = fichas.length === 1 ? typeDeFicha(fichas[0].descripcion) : null;
    // Los codigos de Bagués: 10281... femeninos, 10282... masculinos.
    return type ? { ...p, caja: p.titulo, type, genero: p.codigo.startsWith('10281') ? 'femenino' : 'masculino' } : p;
  });
}

/**
 *   ciclo      "C1326", el que se va a cargar
 *   productos  lo del visor;  web: [{ titulo, precio, lista, descripcion }]
 *   tabla      lo de leerTabla() para ese ciclo, o null
 *   unlockPdf  lo leido del PDF de Drive, o null
 * Devuelve { ciclo: { nombre, hasta }, listas, unlock, deDonde }.
 */
export function prepararCiclo({ ciclo, productos, web = [], tabla = null, unlockPdf = null, filas = [], ajustes = {}, hastaPdf = null }) {
  const mismoCiclo = codigoDeCiclo(ajustes.ciclo_nombre) === ciclo;
  const hasta = tabla?.ciclo?.hasta || hastaPdf || (mismoCiclo ? ajustes.ciclo_hasta : cierreSiguiente(ajustes.ciclo_hasta)) || null;
  const unlock = tabla?.unlock?.length ? tabla.unlock : unlockPdf;
  return {
    ciclo: { nombre: `Ciclo ${Number(ciclo.slice(1, 3))}/${ciclo.slice(3)}`, hasta },
    listas: tachadosDe(productos, { tabla, web, filas, mismoCiclo }),
    unlock: unlock || null,
    deDonde: tabla?.unlock?.length ? 'tabla' : unlockPdf ? 'pdf' : null,
  };
}

/** Lo leido de Bagués con sus tachados y la ficha de lo nuevo. */
export const leerBaguesOnline = (productos, listas, filas, web) => conFicha(leerVisor(productos, listas), filas, web);
