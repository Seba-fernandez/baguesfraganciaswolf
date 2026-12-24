// Pruebas de la carga de un toque (lib/ciclo/decidir/control.js): que entra solo, que se
// aparta y que frena todo. Al final, un simulacro que rompe el catalogo al azar.
// Solo datos inventados: el repo es publico.
//   node scripts/qa/control.test.mjs
import assert from 'node:assert/strict';
import { controlarCiclo, deshacerCiclo, resolverPendientes } from '../../src/lib/ciclo/decidir/control.js';
import { ciclosParaHoy, unirBagues } from '../../src/lib/ciclo/decidir/preparar.js';
import { leerTabla } from '../../src/lib/ciclo/leer/leerTabla.js';

let n = 0;
const ok = (nombre, fn) => { fn(); n++; console.log(`  ok  ${nombre}`); };

const cod = (pre, i) => `${pre}${String(i).padStart(4, '0')}`;
const LETRAS = 'ABCDEFGHIJKLMNOPQRST'.split('');
const BASE = LETRAS.map((l, i) => ({
  id: `p${i}`, nombre: `Aroma ${l}${l}`, inspirado_en: `Aroma ${l}${l}`, activo: true, presentaciones: [
    { ml: 100, linea: 'unlock', codigo: cod('2028', i), precio: 40000, precio_anterior: 50000, activo: true },
    { ml: 25, linea: 'unlock', codigo: cod('2028', i + 100), precio: 20000, precio_anterior: 23000, activo: true },
    { ml: 50, linea: 'bagues', codigo: cod('1028', i), precio: 30000, precio_anterior: null, grupo_promo: 'disenador', nombre_proveedor: `Caja ${l}`, activo: true },
  ],
}));
const AJUSTES = { ciclo_nombre: 'Ciclo 9/26', ciclo_hasta: '2026-10-01', promos_ciclo: [] };
const CICLO = { nombre: 'Ciclo 10/26', hasta: '2026-10-29' };
const unlock = () => BASE.flatMap((f) => [
  { codigo: f.presentaciones[0].codigo, ml: 100, precio: 38000, precio_anterior: 51000 },
  { codigo: f.presentaciones[1].codigo, ml: 25, precio: 19000, precio_anterior: 24000 },
]);
const bagues = () => BASE.map((f) => ({ codigo: f.presentaciones[2].codigo, ml: 50, precio: 25000, precio_anterior: 31000, origen: 'visor' }));
const correr = (extra = {}) => controlarCiclo({ filas: BASE, leidos: { unlock: unlock(), bagues: bagues() }, ciclo: CICLO, ajustes: AJUSTES, ...extra });
const con = (lista, codigo, patch) => lista.map((p) => (p.codigo === codigo ? { ...p, ...patch } : p));
const tienda = (titulo, ml, precio) => ({ titulo, ml, precio, lista: null });

ok('un catalogo sano entra entero, sin apartar nada', () => {
  const r = correr();
  assert.deepEqual([r.frenos, r.pendientes], [[], []]);
  assert.equal(r.resumen.precios, 60);
  assert.deepEqual(r.ciclo, CICLO);
});
ok('volver a correrlo con la tienda al dia no cambia nada', () => {
  const r = controlarCiclo({ filas: BASE, leidos: { unlock: null, bagues: BASE.map((f) => ({ ...f.presentaciones[2], origen: 'visor' })) }, ciclo: { nombre: AJUSTES.ciclo_nombre, hasta: AJUSTES.ciclo_hasta }, ajustes: AJUSTES });
  assert.equal(r.alDia, true);
});
ok('un precio ilegible queda como estaba y se consulta; la segunda fuente es una opcion', () => {
  const leidos = { unlock: con(unlock(), '20280003', { precio: null }), bagues: bagues() };
  const r = correr({ leidos });
  assert.equal(r.frenos.length, 0);
  assert.equal(r.operaciones.some((o) => o.codigo === '20280003'), false);
  assert.deepEqual(r.pendientes.map((x) => x.codigo), ['20280003']);
  const r2 = correr({ leidos, ofertas: [tienda('AR*MA DD', 100, 37500)] });
  assert.equal(r2.operaciones.some((o) => o.codigo === '20280003'), false);
  assert.deepEqual(r2.pendientes[0].opciones, [{ precio: 37500, lista: null, de: 'la web de Unlock' }]);
});
ok('el precio de lista leido como precio no entra, salvo que la otra fuente lo confirme', () => {
  const leidos = { unlock: con(unlock(), '20280104', { precio: 24000, precio_anterior: null }), bagues: null };
  const r = correr({ leidos });
  assert.equal(r.operaciones.some((o) => o.codigo === '20280104'), false);
  assert.equal(r.pendientes[0].codigo, '20280104');
  assert.equal(correr({ leidos, ofertas: [tienda('AR*MA EE MINI', 25, 19000)] }).pendientes.length, 1);
  assert.equal(correr({ leidos, ofertas: [tienda('AR*MA EE MINI', 25, 24000)] }).pendientes.length, 0);
});
ok('un salto raro se aparta; muchos frenan todo', () => {
  const r = correr({ leidos: { unlock: null, bagues: con(bagues(), '10280002', { precio: 12000 }) } });
  assert.deepEqual(r.pendientes.map((x) => x.codigo), ['10280002']);
  const muchos = bagues().map((p, i) => (i < 6 ? { ...p, precio: 12000 } : p));
  assert.ok(correr({ leidos: { unlock: null, bagues: muchos } }).frenos.length);
});
ok('uno pausado hace mucho vuelve con el precio de su bloque; con uno raro, no', () => {
  const filas = structuredClone(BASE);
  Object.assign(filas[2].presentaciones[2], { precio: 11000, activo: false });
  assert.equal(correr({ filas, leidos: { unlock: null, bagues: bagues() } }).resumen.vuelven, 1);
  assert.equal(correr({ filas, leidos: { unlock: null, bagues: con(bagues(), '10280002', { precio: 41000 }) } }).pendientes.length, 1);
});
ok('frena: otro archivo, catalogo incompleto, ciclo viejo o formato cambiado', () => {
  assert.ok(correr({ leidos: { unlock: null, bagues: [] } }).frenos.length);
  assert.ok(correr({ leidos: { unlock: null, bagues: bagues().slice(0, 10) } }).frenos.length);
  assert.ok(correr({ leidos: { unlock: bagues(), bagues: null } }).frenos.length);
  assert.match(correr({ ciclo: { nombre: 'Ciclo 8/26', hasta: null } }).frenos[0], /ya está en/);
  assert.equal(correr({ ciclo: { nombre: 'Ciclo 1/27', hasta: null } }).frenos.length, 0);
  assert.ok(correr({ leidos: { unlock: unlock().map((p, i) => (i < 12 ? { ...p, precio: null } : p)), bagues: null } }).frenos.length);
});
ok('un precio imposible en la tienda se corrige, o se pausa si no hay con que', () => {
  const filas = structuredClone(BASE);
  filas[1].presentaciones[1].precio = 1919921299;
  assert.equal(correr({ filas }).operaciones.find((o) => o.codigo === '20280101').precio, 19000);
  const r = correr({ filas, leidos: { unlock: con(unlock(), '20280101', { precio: null }), bagues: null } });
  assert.deepEqual(r.operaciones.find((o) => o.codigo === '20280101'), { tipo: 'desactivar', codigo: '20280101' });
});
ok('lo nuevo entra si se sabe que es; si no, queda afuera y no traba', () => {
  const r = correr({ leidos: { bagues: [...bagues(), { codigo: '10289001', ml: 50, precio: 15000, type: 'Gama de Marca', caja: 'Lugar', genero: 'femenino', origen: 'visor' }], unlock: [...unlock(), { codigo: '20289001', ml: 95, precio: 32000, titulo: 'AXA' }] } });
  assert.deepEqual(r.nuevos.map((x) => x.codigo), ['10289001']);
  assert.deepEqual(r.pendientes.map((x) => x.codigo), ['20289001']);
});

const regla = (codigos, precio = 30000) => ({ tipo: '2x1', titulo: '2x1 FIESTA', detalle: '', precio_par: precio, precio_unidad: precio / 2, desde: 2, hasta: 9, codigos });
const LISTA = () => BASE.map((f) => ({ codigo: f.presentaciones[2].codigo, ml: 50, precio: 30000, precio_anterior: 31000 }));
ok('promo 2x1 del PDF: se carga sola y solo para los perfumes de sus paginas', () => {
  const dentro = LISTA().slice(0, 15).map((p) => p.codigo);
  const r = correr({ leidos: { unlock: null, bagues: LISTA() }, promos: { reglas: [regla(dentro)], otras: [], avisos: [] } });
  assert.equal(r.promosCiclo.length, 1);
  assert.equal(r.promosCiclo[0].precio_par, 30000);
  assert.deepEqual(r.cambiosGrupo.map((x) => [x.codigo, x.a]), LISTA().slice(15).map((p) => [p.codigo, null]));
});
ok('promo que la tienda no sabe cobrar: se avisa y no se carga', () => {
  const r = correr({ promos: { reglas: [], otras: [{ precio_1: 20000, precio_c_u_llevando_2: 15000, desde: 2, hasta: 5 }], avisos: [] } });
  assert.equal(r.promosCiclo, null);
  assert.ok(r.avisos.some((a) => /no sabe cobrar/.test(a)));
});
ok('el 2x1 del ciclo anterior no pasa al nuevo; en el mismo ciclo no se toca', () => {
  const ajustes = { ...AJUSTES, promos_ciclo: [{ grupo: 'disenador', titulo: '2x1 Viejo', precio_par: 30000 }] };
  assert.deepEqual(correr({ ajustes }).promosCiclo, []);
  assert.equal(correr({ ajustes, ciclo: { nombre: AJUSTES.ciclo_nombre, hasta: AJUSTES.ciclo_hasta } }).promosCiclo, null);
});
ok('ciclosParaHoy: el vigente mientras dure, despues el que sigue', () => {
  assert.deepEqual(ciclosParaHoy('C1326', ['C1426', 'C0127'], '2027-01-08', '2027-01-08'), ['C1326']);
  assert.deepEqual(ciclosParaHoy('C1326', ['C1426', 'C0127'], '2027-01-08', '2027-01-09'), ['C1426', 'C0127', 'C1326']);
});
ok('unirBagues: precio del visor, tachado y caja del PDF', () => {
  const [p] = unirBagues([{ codigo: '10280001', ml: 50, precio: 25000, precio_anterior: null }], [{ codigo: '10280001', precio: 25000, precio_anterior: 31000, caja: 'Caja', type: 'T' }]);
  assert.deepEqual([p.precio, p.precio_anterior, p.caja, p.type], [25000, 31000, 'Caja', 'T']);
});

/** Aplica como la base (0017): sirve para probar deshacer y el simulacro. */
function aplicar(filas, plan) {
  const out = structuredClone(filas);
  const de = (c) => { for (const f of out) for (const p of f.presentaciones) if (p.codigo === c) return p; throw new Error(`no existe ${c}`); };
  for (const o of plan.operaciones) {
    const p = de(o.codigo);
    if (o.tipo === 'precio') {
      assert.ok(o.precio >= 1000 && o.precio <= 500000, `la base rechaza ${o.precio}`);
      assert.ok(o.precio_anterior == null || o.precio_anterior >= o.precio, 'la base rechaza ese tachado');
      Object.assign(p, { precio: o.precio, precio_anterior: o.precio_anterior });
    } else if (o.tipo === 'activar') p.activo = true;
    else if (o.tipo === 'desactivar') p.activo = false;
  }
  for (const g of plan.cambiosGrupo) de(g.codigo).grupo_promo = g.a;
  return out;
}
ok('deshacer deja la tienda exactamente como estaba', () => {
  const dentro = LISTA().slice(0, 15).map((p) => p.codigo);
  const r = correr({ leidos: { unlock: unlock().slice(3), bagues: LISTA() }, promos: { reglas: [regla(dentro)], otras: [], avisos: [] } });
  const d = deshacerCiclo(r, BASE, AJUSTES);
  assert.deepEqual(aplicar(aplicar(BASE, r), d), BASE);
  assert.deepEqual([d.ciclo, d.promosCiclo], [{ nombre: AJUSTES.ciclo_nombre, hasta: AJUSTES.ciclo_hasta }, []]);
});

ok('simulacro: 3.000 catalogos rotos al azar, ningun precio malo llega a la tienda', () => {
  // Generador con semilla: si falla, falla siempre igual.
  let x = 20261224;
  const azar = (k) => { x = (x * 1103515245 + 12345) % 2147483648; return Math.floor((x / 2147483648) * k); };
  const bueno = new Map([...unlock(), ...bagues()].map((p) => [p.codigo, p.precio]));
  const roturas = [
    (p) => ({ ...p, precio: null }), // ilegible
    (p) => ({ ...p, precio: Number(`${p.precio}${p.precio}`) }), // dos precios pegados
    (p) => ({ ...p, precio: p.precio_anterior, precio_anterior: null }), // la lista como precio
    (p) => ({ ...p, precio: Math.round(p.precio / 10) }), // una cifra de menos
    (p) => ({ ...p, precio: p.precio * 10 }), // una de mas
    (p) => ({ ...p, precio: p.precio_anterior, precio_anterior: p.precio }), // dados vuelta
    (p) => ({ ...p, codigo: p.codigo.slice(0, 7) }), // codigo cortado
    (p) => ({ ...p, ml: null }),
  ];
  let frenados = 0;
  for (let v = 0; v < 3000; v++) {
    const leidos = { unlock: unlock(), bagues: null };
    const rotas = 1 + azar(v % 10 === 0 ? 30 : 5);
    for (let k = 0; k < rotas; k++) { const i = azar(leidos.unlock.length); leidos.unlock[i] = roturas[azar(roturas.length)](unlock()[i]); }
    const r = correr({ leidos });
    if (r.frenos.length) { frenados++; continue; }
    const despues = aplicar(BASE, r);
    BASE.forEach((f, i) => f.presentaciones.forEach((antes, j) => {
      const p = despues[i].presentaciones[j];
      assert.ok(p.precio === antes.precio || p.precio === bueno.get(p.codigo), `vuelta ${v}: ${p.codigo} quedo a ${p.precio}`);
    }));
  }
  assert.ok(frenados > 0 && frenados < 1500, `frenados ${frenados}`);
});

ok('el catalogo se contradice: no entra ninguno de los dos y se consultan', () => {
  const r = correr({ leidos: { unlock: con(unlock(), '20280005', { origen: 'visor', pagina: 9, duda: { precio: 33000, de: 'la página del catálogo' } }), bagues: null }, codigoCiclo: 'C1026' });
  assert.equal(r.operaciones.some((o) => o.codigo === '20280005'), false);
  assert.deepEqual(r.pendientes[0].opciones.map((o) => o.precio), [38000, 33000]);
  assert.equal(r.pendientes[0].link, 'https://catalogo.bagues.net/Unlock-C1026/page/9');
});
ok('tachado dudoso: el precio entra igual y el tachado se consulta una vez por grupo', () => {
  const r = correr({ leidos: { unlock: null, bagues: bagues() }, tachadosDudosos: { 25000: '29000' } });
  assert.equal(r.resumen.precios, 20);
  assert.equal(r.pendientes.length, 1);
  assert.equal(r.pendientes[0].codigos.length, 20);
  const p = resolverPendientes(r.pendientes, { 'tachado-25000': { lista: 31000 } }, BASE);
  assert.deepEqual([p.operaciones.length, p.operaciones[0].precio, p.operaciones[0].precio_anterior, p.errores.length], [20, 25000, 31000, 0]);
  assert.equal(resolverPendientes(r.pendientes, { 'tachado-25000': { lista: 24000 } }, BASE).errores.length, 1);
});
ok('decidir: precio (y despausar), sumar un nuevo, crearlo, y lo no decidido no se toca', () => {
  const filas = structuredClone(BASE);
  filas[0].presentaciones[0].activo = false;
  const pend = [
    { id: '20280000', tipo: 'precio', codigo: '20280000', nombre: 'A' },
    { id: '20289001', tipo: 'nuevo', codigo: '20289001', linea: 'unlock', nombre: 'X', leido: { ml: 95, precio: 32000, precio_anterior: 49000 } },
    { id: '20289002', tipo: 'nuevo', codigo: '20289002', linea: 'unlock', nombre: 'Y', leido: { ml: 25, precio: 19000 } },
    { id: '20280007', tipo: 'precio', codigo: '20280007', nombre: 'H' },
  ];
  const r = resolverPendientes(pend, { 20280000: { precio: 39000, lista: 51000 }, 20289001: { sumarA: 'p3' }, 20289002: { crear: { nombre: 'Gama', genero: 'unisex' } } }, filas);
  assert.deepEqual(r.errores, []);
  assert.deepEqual(r.operaciones, [{ tipo: 'precio', codigo: '20280000', precio: 39000, precio_anterior: 51000 }, { tipo: 'activar', codigo: '20280000' }]);
  assert.deepEqual(r.nuevos.map((n) => [n.codigo, n.sumar_a || n.aroma.nombre, n.precio_anterior]), [['20289001', 'p3', 49000], ['20289002', 'Gama', null]]);
  assert.equal(resolverPendientes(pend, { 20280000: { precio: 1919921299 } }, filas).errores.length, 1);
  assert.equal(resolverPendientes(pend, { 20289002: { crear: { nombre: '', genero: 'unisex' } } }, filas).errores.length, 1);
});

ok('lo ya decidido no se vuelve a preguntar, y "no lo vendo" se respeta aunque despues se reconozca', () => {
  const nuevo = { codigo: '20289001', ml: 95, precio: 32000, precio_anterior: null, titulo: 'AXA', origen: 'visor' };
  const leidos = { bagues: null, unlock: [...con(unlock(), '20280003', { precio: null }), nuevo] };
  const r = correr({ leidos });
  assert.equal(r.pendientes.length, 2);
  const decididas = r.pendientes.map((x) => ({ clave: x.clave, codigo: x.codigo, noVender: x.tipo === 'nuevo' }));
  assert.equal(correr({ leidos, decididas }).pendientes.length, 0);
  const reconocido = { bagues: null, unlock: [...unlock(), { ...nuevo, sumarA: { id: 'p1', nombre: 'x' } }] };
  assert.equal(correr({ leidos: reconocido }).nuevos.length, 1);
  assert.equal(correr({ leidos: reconocido, decididas }).nuevos.length, 0);
});
ok('la tabla: "confirmado" no se vuelve a dudar', () => {
  const t = leerTabla('codigo,ml,precio,precio_anterior,estado\n20280100,25,24000,,confirmado');
  const leidos = { unlock: [...unlock().filter((p) => p.codigo !== '20280100'), ...t.unlock], bagues: null };
  assert.equal(correr({ leidos }).pendientes.length, 0);
});

console.log(`\n${n} pruebas del control, todas pasan.`);
