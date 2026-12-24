// control.js — la carga de un toque: que se aplica solo y que no.
//
// Regla de Sebas (24/12/2026): lo seguro entra solo; lo que no es seguro se lo
// traemos para que decida, con las opciones a la vista. Entonces cada cosa cae en:
//   se aplica     lo que se leyo bien (y lo dudoso que una segunda fuente confirma)
//   se consulta   `pendientes`: mientras no decide, ese perfume queda como estaba.
//                 Nunca traban al resto.
//   se frena      señales de que el catalogo ENTERO esta mal (otro archivo, un ciclo
//                 viejo, muchos precios ilegibles): no cambia nada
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
 *   decididas  lo que Sebas ya contesto: no se vuelve a preguntar mientras la duda sea la misma
 */
export function controlarCiclo({ filas, leidos, ofertas = [], promos = null, ciclo, ajustes = {}, codigoCiclo = null, tachadosDudosos = {}, decididas = [] }) {
  const frenos = [];
  const pendientes = [];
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
  const leidoDe = new Map(['unlock', 'bagues'].flatMap((l) => leidos[l] || []).map((p) => [String(p.codigo), p]));
  /** Una duda para la bandeja. `opciones`: [{ precio, lista, de }], sin repetir precio. */
  const consultar = (tipo, codigo, motivo, opciones = [], extra = {}) => {
    if (pendientes.some((x) => x.id === String(codigo))) return;
    const b = enBase.get(String(codigo));
    const l = leidoDe.get(String(codigo)) || {};
    const linea = String(codigo).startsWith('2028') ? 'unlock' : 'bagues';
    const unicas = opciones.filter((o, i) => o?.precio && opciones.findIndex((z) => z?.precio === o.precio) === i);
    pendientes.push({
      id: String(codigo), tipo, codigo: String(codigo), linea,
      nombre: b?.f.nombre || l.titulo || l.caja || 'Sin nombre legible',
      ml: b?.p.ml || l.ml || null,
      actual: b ? { precio: Number(b.p.precio), lista: b.p.precio_anterior ?? null, activo: b.f.activo !== false && b.p.activo !== false } : null,
      motivo,
      opciones: unicas,
      // Solo el catalogo online tiene un link por pagina.
      link: l.origen === 'visor' && l.pagina && codigoCiclo ? `https://catalogo.bagues.net/${linea === 'unlock' ? 'Unlock-' : ''}${codigoCiclo}/page/${l.pagina}` : null,
      clave: [codigo, ...unicas.map((o) => o.precio)].join('|'),
      ...extra,
    });
  };
  const delCatalogo = (p) => ({ precio: p.precio, lista: p.precio_anterior ?? null, de: 'el catálogo' });
  const deLaWeb = (codigo) => { const s = segunda(codigo); return s && { precio: s.precio, lista: s.lista, de: 'la web de Unlock' }; };
  const frenarSiSonMuchos = (lista, que) => {
    for (const linea of ['unlock', 'bagues']) {
      const n = lista.filter((x) => x.linea === linea).length;
      const total = leidos[linea]?.length || 0;
      if (n >= MINIMO_DUDOSOS && n > total * TOPE_DUDOSOS) frenos.push(`${n} de ${total} precios de ${linea === 'unlock' ? 'Unlock' : 'Bagués'} ${que}. Puede haber cambiado el formato del catálogo.`);
    }
  };

  // 1. Precios que no se pudieron leer: quedan como estaban y se consultan.
  const primera = compararCiclo(filas, leidos);
  const decisionesPrecio = {};
  for (const x of primera.grupos.sinPrecio) {
    decisionesPrecio[x.codigo] = { modo: x.enBase ? 'mantener' : 'omitir' };
    consultar(x.enBase ? 'precio' : 'nuevo', x.codigo, 'No se puede leer el precio en el catálogo.', [deLaWeb(x.codigo)], x.enBase ? {} : { leido: leidoDe.get(String(x.codigo)) });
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
  const apartar = (codigo, motivo, opciones) => { fuera.add(String(codigo)); consultar('precio', codigo, motivo, opciones); };
  for (const l of leidoDe.values()) {
    if (l.duda && enBase.has(String(l.codigo))) apartar(l.codigo, 'El catálogo se contradice: su página muestra un precio y sus datos, otro.', [{ ...delCatalogo(l), de: 'los datos del catálogo online' }, { ...l.duda, lista: l.precio_anterior ?? null }]);
  }
  for (const x of p.grupos.revisar) {
    if (!enBase.has(String(x.codigo)) || segunda(x.codigo)?.precio === x.precio) continue;
    apartar(x.codigo, 'Vino un solo precio y puede ser el de lista, no el de venta.', [{ precio: x.precio, lista: x.lista ?? null, de: 'el catálogo' }, deLaWeb(x.codigo)]);
  }
  for (const x of noCoinciden) apartar(x.codigo, 'Cambia más de la mitad de un ciclo al otro.', [{ precio: x.despues.precio, lista: x.despues.precio_anterior, de: 'el catálogo' }, deLaWeb(x.codigo)]);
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
  const noVender = new Set(decididas.filter((x) => x.noVender).map((x) => String(x.codigo)));
  for (const n of p.grupos.nuevos) {
    if (noVender.has(n.codigo)) { decisiones[n.codigo] = { modo: 'omitir' }; continue; }
    const raro = Boolean(n.leido?.revisar);
    if (decisionInicial(n).modo !== 'pendiente' && !raro) continue;
    decisiones[n.codigo] = { modo: 'omitir' };
    consultar('nuevo', n.codigo, 'Es nuevo y el catálogo le tapa el nombre.', [delCatalogo(n.leido)], { leido: n.leido, sugeridos: (n.sugeridos || []).map((x) => ({ id: x.id, nombre: x.nombre })) });
  }
  const { lista: nuevos, faltan } = nuevosParaAplicar(p.grupos.nuevos, decisiones);
  for (const x of faltan) consultar('nuevo', x.codigo, `Es nuevo y le falta un dato: ${x.motivo}.`, [delCatalogo(leidoDe.get(x.codigo))], { leido: leidoDe.get(x.codigo) });

  // El precio es seguro pero el tachado no: el precio entra igual y se consulta el tachado.
  for (const [precio, lista] of Object.entries(tachadosDudosos)) {
    const codigos = (leidos.bagues || []).filter((x) => x.precio === Number(precio) && !fuera.has(String(x.codigo))).map((x) => String(x.codigo));
    if (codigos.length) pendientes.push({ id: `tachado-${precio}`, tipo: 'tachado', linea: 'bagues', codigos, nombre: `Los ${codigos.length} Bagués a ${pesos(precio)}`, precio: Number(precio), sugerida: Number(lista), motivo: 'Puse el tachado de su web. El del catálogo puede ser otro.', opciones: [], link: null, clave: `tachado|${nuevo}|${precio}` });
  }
  for (const l of leidos.unlock || []) {
    if (l.sinTachado && enBase.has(String(l.codigo)) && !fuera.has(String(l.codigo))) consultar('tachado', l.codigo, 'No encontré su precio tachado: quedó sin tachar.', [], { codigos: [String(l.codigo)], precio: l.precio, clave: `tachado|${nuevo}|${l.codigo}` });
  }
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
  const yaDecidio = new Set(decididas.map((x) => x.clave));
  // Que cambio, para leerlo: cada cosa en su grupo.
  const fila = (codigo) => { const x = enBase.get(codigo); return { codigo, nombre: x.f.nombre, ml: x.p.ml }; };
  const cambios = operaciones.filter((o) => o.tipo === 'precio').map((o) => ({ ...fila(o.codigo), antes: Number(enBase.get(o.codigo).p.precio), despues: o.precio }));
  const de = (tipo) => operaciones.filter((o) => o.tipo === tipo).map((o) => fila(o.codigo));
  const detalle = {
    bajan: cambios.filter((x) => x.despues < x.antes),
    suben: cambios.filter((x) => x.despues > x.antes),
    vuelven: de('activar'),
    salen: de('desactivar'),
    nuevos: nuevos.map((n) => ({ codigo: n.codigo, ml: n.ml, nombre: n.aroma?.nombre || filas.find((f) => f.id === n.sumar_a)?.nombre || n.codigo, despues: n.precio })),
  };
  const cuenta = (tipo) => operaciones.filter((o) => o.tipo === tipo).length;
  return {
    frenos,
    operaciones,
    nuevos,
    ciclo: cicloNuevo,
    promosCiclo,
    cambiosGrupo,
    pendientes: pendientes.filter((x) => !yaDecidio.has(x.clave) && !noVender.has(x.codigo)),
    detalle,
    avisos,
    resumen: { precios: cuenta('precio'), salen: cuenta('desactivar'), vuelven: cuenta('activar'), nuevos: nuevos.length },
    alDia: !operaciones.length && !nuevos.length && !cicloNuevo && !promosCiclo && !cambiosGrupo.length,
  };
}

/**
 * De las decisiones de la bandeja a lo que recibe aplicar_ciclo().
 *   decisiones: { [id]: { precio, lista } | { lista } | { sumarA } | { crear: { nombre, genero }, precio? } }
 * Lo que no tiene decision no se toca. Con algo en `errores` no se aplica nada.
 */
export function resolverPendientes(pendientes, decisiones, filas) {
  const enBase = new Map(filas.flatMap((f) => (f.presentaciones || []).map((p) => [String(p.codigo), p])));
  const operaciones = [];
  const nuevos = [];
  const errores = [];
  const poner = (codigo, precio, lista) => operaciones.push({ tipo: 'precio', codigo, precio, precio_anterior: Number(lista) > precio ? Number(lista) : null });
  for (const x of pendientes) {
    const d = decisiones[x.id];
    if (!d || d.dejar) continue;
    if (x.tipo === 'tachado') {
      if (d.lista != null && (!posible(d.lista) || Number(d.lista) <= x.precio)) { errores.push(`${x.nombre}: el tachado tiene que ser mayor que ${pesos(x.precio)}.`); continue; }
      for (const c of x.codigos) if (enBase.has(c)) poner(c, x.precio, d.lista);
      continue;
    }
    const precio = Number(d.precio ?? x.leido?.precio);
    if (!posible(precio)) { errores.push(`${x.nombre}: escribí un precio entre ${pesos(PRECIO_MIN)} y ${pesos(PRECIO_MAX)}.`); continue; }
    if (x.tipo === 'precio') {
      poner(x.codigo, precio, d.lista);
      if (enBase.get(x.codigo)?.activo === false) operaciones.push({ tipo: 'activar', codigo: x.codigo });
      continue;
    }
    const n = { codigo: x.codigo, linea: x.linea, sumarA: d.sumarA ? { id: d.sumarA, nombre: filas.find((f) => f.id === d.sumarA)?.nombre } : null, leido: { ...x.leido, precio } };
    const { lista, faltan } = nuevosParaAplicar([n], { [x.codigo]: d.sumarA ? { modo: 'sumar', id: d.sumarA } : { modo: 'nuevo', ...d.crear } });
    nuevos.push(...lista);
    errores.push(...faltan.map((z) => `${x.nombre}: ${z.motivo}.`));
  }
  return { operaciones, nuevos, errores };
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
