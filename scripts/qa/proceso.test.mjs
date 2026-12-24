// Pruebas del proceso de carga: precio a mano, visor, planilla, minis de Unlock.
// Solo datos inventados: el repo es publico.
//   node scripts/qa/proceso.test.mjs
import assert from 'node:assert/strict';
import { revisarPrecio, conPrecio } from '../../src/lib/ciclo/decidir/precios.js';
import { leerVisor, bloquesDePrecio, cajaDelVisor, codigoDeCiclo, ciclosSiguientes } from '../../src/lib/ciclo/leer/leerVisor.js';
import { armarPlantilla } from '../../src/lib/ciclo/leer/plantilla.js';
import { leerTabla } from '../../src/lib/ciclo/leer/leerTabla.js';
import { leerUnlock } from '../../src/lib/ciclo/leer/leerUnlock.js';
import { compararCiclo } from '../../src/lib/ciclo/decidir/comparar.js';
import { leerCatalogoVisor, esCicloDelVisor } from '../../supabase/functions/tiendas/visor.js';
import { prepararCiclo, typeDeFicha, cierreSiguiente, leerBaguesOnline, leerUnlockOnline } from '../../src/lib/ciclo/decidir/preparar.js';
import { nuevosParaAplicar } from '../../src/lib/ciclo/decidir/panel.js';
import { idDelPdf, pedirPdf } from '../../supabase/functions/tiendas/drive.js';
import { diferencias } from '../vigilancia/diferencias.mjs';

let n = 0;
const ok = async (nombre, fn) => { await fn(); n++; console.log(`  ok  ${nombre}`); };

const BASE = [
  { id: 'a', nombre: 'Alfa', inspirado_en: 'Alfa', activo: true, presentaciones: [
    { ml: 100, linea: 'unlock', codigo: '20280001', precio: 40000, precio_anterior: 50000, activo: true },
    { ml: 25, linea: 'unlock', codigo: '20280002', precio: 20000, precio_anterior: 22000, activo: true },
    { ml: 50, linea: 'bagues', codigo: '10280001', precio: 24000, activo: true, nombre_proveedor: 'Caja Uno' },
  ] },
  { id: 'b', nombre: 'Beta; "raro"', inspirado_en: 'Beta', activo: false, presentaciones: [
    { ml: 50, linea: 'bagues', codigo: '10280002', precio: 24000, precio_anterior: 30000, activo: false },
  ] },
];

await ok('dos precios pegados no se guardan (el 1.919.921.299 del 14/12)', () => {
  assert.match(revisarPrecio('1919921299', 19199).error, /pegado/);
  assert.equal(revisarPrecio('', 19199).error, 'Escribí el precio.');
  assert.equal(revisarPrecio('0', 19199).error != null, true);
});
await ok('un salto de mas de la mitad pide confirmar; corregir un precio imposible, no', () => {
  assert.ok(revisarPrecio('40000', 20000).salto);
  assert.equal(revisarPrecio('22000', 20000).salto, null);
  assert.deepEqual(revisarPrecio('19.999', 1919921299), { precio: 19999, error: null, salto: null });
});
await ok('conPrecio saca un tachado que ya no es mayor y conserva el codigo', () => {
  const p = conPrecio({ codigo: '20280002', precio: 1, precio_anterior: 22000 }, 23000);
  assert.deepEqual(p, { codigo: '20280002', precio: 23000, precio_anterior: null });
  assert.equal(conPrecio({ precio: 1, precio_anterior: 22000 }, 20000).precio_anterior, 22000);
});

const VISOR = [
  { codigo: '10280001', nombre: 'Caja Uno eau de parfum / 50 ml', precio: 20000, pagina: 7 },
  { codigo: '10280001', nombre: 'Caja Uno eau de parfum / 50 ml', precio: 20000, pagina: 9 },
  { codigo: '10280003', nombre: 'Caja Tres Eau de parfum femenino', precio: 15000, pagina: 9 },
];
await ok('leerVisor: sin repetidos, con tachado por bloque y nunca uno menor que el precio', () => {
  const r = leerVisor(VISOR, { 20000: '30000', 15000: '15' });
  assert.equal(r.length, 2);
  assert.deepEqual([r[0].precio, r[0].precio_anterior, r[0].ml], [20000, 30000, 50]);
  assert.equal(r[1].precio_anterior, null);
  assert.equal(cajaDelVisor(VISOR[2].nombre), 'Caja Tres');
  assert.deepEqual(bloquesDePrecio(VISOR)[0], { precio: 20000, cantidad: 1 });
});
await ok('leerVisor: el mismo codigo con dos precios frena la carga', () => {
  const p = compararCiclo(BASE, { bagues: leerVisor([VISOR[0], { ...VISOR[1], precio: 21000 }]), unlock: null });
  assert.equal(p.grupos.sinPrecio.length, 1);
  assert.ok(p.bloqueos.length);
});
await ok('ciclo: "Ciclo 13/26" es C1326 y despues puede venir C1426 o C0127', () => {
  assert.equal(codigoDeCiclo('Ciclo 9/26'), 'C0926');
  assert.deepEqual(ciclosSiguientes('C1326'), ['C1426', 'C0127']);
  assert.deepEqual(ciclosSiguientes('C0926'), ['C1026']);
});
await ok('visor: solo acepta un ciclo bien escrito y avisa si cambio de forma', async () => {
  for (const malo of ['../x', 'C13', 'C1326/..', 'C0026', '']) assert.equal(esCicloDelVisor(malo), false);
  await assert.rejects(() => leerCatalogoVisor('https://otro'), /inválido/);
  assert.equal(await leerCatalogoVisor('C0127', 'bagues', async () => new Response('', { status: 404 })), null);
  await assert.rejects(() => leerCatalogoVisor('C1326', 'unlock', async () => new Response('<html>')), /cambió de forma/);
});

await ok('planilla: bajarla y subirla sin tocar nada no cambia nada', () => {
  const csv = armarPlantilla(BASE, { ciclo_nombre: 'Ciclo 9/26', ciclo_hasta: '2026-10-01' });
  const t = leerTabla(csv);
  assert.deepEqual(t.ciclo, { nombre: 'Ciclo 9/26', hasta: '2026-10-01' });
  assert.equal(t.ignoradas.length, 0);
  const p = compararCiclo(BASE, t);
  assert.deepEqual([p.operaciones, p.bloqueos], [[], []]);
});
await ok('planilla: como la guarda Excel (";" de mas y la fecha dada vuelta)', () => {
  const csv = armarPlantilla(BASE, { ciclo_nombre: 'Ciclo 9/26', ciclo_hasta: '2026-10-01' })
    .replace('# ciclo=Ciclo 9/26', '# ciclo=Ciclo 9/26;;;;;;;').replace('# hasta=2026-10-01', '# hasta=1/10/2026;;;;;;;') + ';;;;;;;;\r\n';
  const t = leerTabla(csv);
  assert.deepEqual(t.ciclo, { nombre: 'Ciclo 9/26', hasta: '2026-10-01' });
  assert.equal(t.ignoradas.length, 0);
});
await ok('planilla: "no" saca el tamaño y un precio cambiado se propone', () => {
  const csv = armarPlantilla(BASE).replace('unlock;20280002;Alfa;25;20000;22000;leido;si', 'unlock;20280002;Alfa;25;20000;22000;leido;no').replace(';40000;50000;', ';41.000;50000;');
  const p = compararCiclo(BASE, leerTabla(csv));
  assert.deepEqual(p.operaciones, [
    { tipo: 'precio', codigo: '20280001', precio: 41000, precio_anterior: 50000 },
    { tipo: 'desactivar', codigo: '20280002' },
  ]);
});
await ok('planilla: un nombre que parece formula sale como texto', () => {
  const csv = armarPlantilla([{ nombre: '=1+1', activo: true, presentaciones: [{ ...BASE[0].presentaciones[0] }] }]);
  assert.match(csv, /;'=1\+1;/);
});

const cartel = (rotulo, precios) => [{ n: 1, ancho: 900, alto: 590, items: [
  { x: 270, y: 293, s: '20280002' }, { x: 270, y: 307, s: '25ml' }, ...rotulo, ...precios,
] }];
const PARTIDO = [{ x: 92, y: 446, s: 'FRAGANCIAS' }, { x: 115, y: 466, s: 'MINI' }];
await ok('minis de Unlock: cartel partido en dos y con dos precios (ciclo 12/26)', () => {
  const [p] = leerUnlock(cartel(PARTIDO, [{ x: 188, y: 457, s: '$ 23.000' }, { x: 281, y: 462, s: '$19.000' }]));
  assert.deepEqual([p.precio, p.precio_anterior], [19000, 23000]);
});
await ok('minis de Unlock: el cartel entero con un solo precio sigue andando', () => {
  const [p] = leerUnlock(cartel([{ x: 92, y: 446, s: 'FRAGANCIAS MINI' }], [{ x: 188, y: 457, s: '$ 21.000' }]));
  assert.deepEqual([p.precio, p.precio_anterior], [21000, null]);
});
await ok('minis de Unlock: con tres precios no se elige uno', () => {
  const [p] = leerUnlock(cartel(PARTIDO, ['$ 23.000', '$19.000', '$ 15.000'].map((s, i) => ({ x: 150 + i * 30, y: 457, s }))));
  assert.equal(p.precio, null);
});

await ok('un precio solo que iguala o pasa el tachado viejo se pide confirmar', () => {
  const p = compararCiclo(BASE, { bagues: null, unlock: [
    { codigo: '20280001', ml: 100, precio: 41000, precio_anterior: 50000 },
    { codigo: '20280002', ml: 25, precio: 22500, precio_anterior: null },
  ] });
  assert.deepEqual(p.grupos.revisar.map((x) => x.codigo), ['20280002']);
});
await ok('sin_dato: un tachado viejo menor que el precio nuevo no hace caer la carga', () => {
  const p = compararCiclo(BASE, leerTabla('codigo,precio\n20280001,55000\n20280002,20000'));
  assert.equal(p.operaciones.find((o) => o.codigo === '20280001').precio_anterior, null);
  assert.equal(p.operaciones.find((o) => o.codigo === '20280002'), undefined);
});
await ok('sin ml en el PDF valen los de la base; un nuevo sin precio se puede dejar afuera', () => {
  const leidos = { unlock: null, bagues: [{ codigo: '10280001', ml: null, precio: 24000, precio_anterior: null }, { codigo: '10280009', ml: 50, precio: null }] };
  assert.equal(compararCiclo(BASE, leidos).bloqueos.length, 1);
  const p = compararCiclo(BASE, leidos, { decisionesPrecio: { 10280009: { modo: 'omitir' } } });
  assert.equal(p.bloqueos.length, 0);
  assert.equal(p.grupos.nuevos.length, 0);
});

await ok('alarma: compara las dos lineas por codigo', () => {
  const unlock = [{ codigo: '20280001', nombre: 'UNLOCK *LF* 100 ML', precio: 39000 }, { codigo: '20280002', nombre: 'UNLOCK *LF* 25 ML', precio: 20000 }, { codigo: '20280009', nombre: 'UNLOCK G*M* 100 ML', precio: 30000 }];
  const d = diferencias(BASE, [VISOR, unlock]);
  assert.deepEqual(d.precios.map((x) => [x.codigo, x.tienda, x.proveedora]), [['20280001', 40000, 39000], ['10280001', 24000, 20000]]);
  assert.deepEqual(d.nuevos.map((x) => x.codigo), ['10280003', '20280009']);
  assert.deepEqual(diferencias(BASE, [null, null]).precios, []);
});
await ok('Unlock online: tachados, y un tamaño nuevo reconocido por su nombre tapado', () => {
  const online = [
    { codigo: '20280001', nombre: 'UNLOCK *LF* 100 ML', precio: 39000, pagina: 2 },
    { codigo: '20280002', nombre: 'UNLOCK *LF* / 25 ml', precio: 19000, pagina: 5 },
    { codigo: '20280003', nombre: 'UNLOCK *LF* / 60 ml', precio: 30000, pagina: 6 },
    { codigo: '20280004', nombre: 'UNLOCK G*M* 90 ML', precio: 31000, pagina: 7 },
  ];
  const ofertas = [{ titulo: '*LF*', ml: 100, precio: 39000, lista: 60000 }, { titulo: 'OTR* MINI', ml: 25, precio: 19000, lista: 24000 }];
  const r = leerUnlockOnline(online, { ofertas, filas: BASE });
  assert.deepEqual(r.map((p) => [p.ml, p.precio, p.precio_anterior]), [[100, 39000, 60000], [25, 19000, 24000], [60, 30000, null], [90, 31000, null]]);
  // El tachado que ya tenia la tienda vale solo si es el mismo ciclo.
  const igual = [{ codigo: '20280001', nombre: 'UNLOCK *LF* 100 ML', precio: 40000 }];
  assert.equal(leerUnlockOnline(igual, { filas: BASE })[0].precio_anterior, null);
  assert.equal(leerUnlockOnline(igual, { filas: BASE, mismoCiclo: true })[0].precio_anterior, 50000);
  const c = compararCiclo(BASE, { unlock: r, bagues: null });
  const { lista, faltan } = nuevosParaAplicar(c.grupos.nuevos, {});
  assert.deepEqual([lista.length, lista[0].codigo, lista[0].sumar_a, lista[0].nombre_proveedor], [1, '20280003', 'a', 'Alfa']);
  assert.deepEqual(faltan.map((x) => x.codigo), ['20280004']);
  assert.equal(r[3].titulo, 'G*M*');
});

const WEB = [
  { titulo: 'Caja Tres Eau de Parfum', precio: 15000, lista: 21000, descripcion: 'Type: Gama – Marca. Fresco.' },
  { titulo: 'Caja Uno Eau de Parfum', precio: 20000, lista: 29000, descripcion: 'Type Alfa by Bagués Rico.' },
];
await ok('automatico: fecha, tachados y ficha de lo nuevo salen solos', () => {
  const ajustes = { ciclo_nombre: 'Ciclo 9/26', ciclo_hasta: '2026-12-11' };
  const p = prepararCiclo({ ciclo: 'C1026', productos: VISOR, web: WEB, filas: BASE, ajustes });
  assert.deepEqual(p.ciclo, { nombre: 'Ciclo 10/26', hasta: '2027-01-08' });
  assert.deepEqual(p.listas, { 20000: '29000', 15000: '21000' });
  assert.equal(p.unlock, null);
  const c = compararCiclo(BASE, { unlock: null, bagues: leerBaguesOnline(VISOR, p.listas, BASE, WEB) });
  const { lista, faltan } = nuevosParaAplicar(c.grupos.nuevos, {});
  assert.deepEqual(faltan, []);
  assert.deepEqual([lista[0].codigo, lista[0].nombre_proveedor, lista[0].aroma.nombre, lista[0].aroma.genero], ['10280003', 'Caja Tres', 'Gama de Marca', 'masculino']);
  assert.deepEqual([c.grupos.cajas, c.grupos.types], [[], []]);
});
await ok('automatico: la tabla del ciclo manda sobre la web, y el ciclo ya cargado no se toca', () => {
  const tabla = leerTabla('# ciclo=Ciclo 10/26\n# hasta=2026-10-16\ncodigo,precio,precio_anterior\n10280001,20000,31000\n20280001,40000,50000');
  const p = prepararCiclo({ ciclo: 'C1026', productos: VISOR, web: WEB, tabla, filas: BASE, ajustes: { ciclo_nombre: 'Ciclo 9/26', ciclo_hasta: '2026-09-18' } });
  assert.equal(p.listas[20000], '31000');
  assert.equal(p.ciclo.hasta, '2026-10-16');
  assert.equal(p.unlock.length, 1);
  const cargado = [{ ...BASE[0], presentaciones: [{ ml: 50, linea: 'bagues', codigo: '10280001', precio: 20000, precio_anterior: null, activo: true }] }];
  const q = prepararCiclo({ ciclo: 'C1026', productos: VISOR, web: WEB, filas: cargado, ajustes: { ciclo_nombre: 'Ciclo 10/26', ciclo_hasta: '2026-10-16' } });
  assert.equal(q.listas[20000], undefined);
  assert.equal(q.ciclo.hasta, '2026-10-16');
});
await ok('automatico: un nombre que contiene a otro no se suma solo', () => {
  const filas = [{ id: 'z', nombre: '212', inspirado_en: '212', activo: true, presentaciones: [] }];
  const c = compararCiclo(filas, { unlock: null, bagues: [{ codigo: '10280003', ml: 50, precio: 15000, type: '212 Nuevo', caja: 'X', origen: 'visor' }] });
  assert.equal(c.grupos.nuevos[0].sumarA, null);
});
await ok('typeDeFicha y cierreSiguiente', () => {
  assert.equal(typeDeFicha('Type Cool – Casa.   Fresco'), 'Cool de Casa');
  assert.equal(typeDeFicha('Una fragancia rica'), null);
  assert.equal(cierreSiguiente('2026-11-13'), '2026-12-11');
  assert.equal(cierreSiguiente(null), null);
});
await ok('Drive: solo el PDF de Unlock de ese ciclo, y tiene que ser un PDF', async () => {
  const fila = (id, n) => `<a href="https://drive.google.com/file/d/${id}/view?usp=x" target="_blank"><div class="flip-entry-title">${n}</div></a>`;
  const html = fila('A'.repeat(25), 'Catálogo_Bagues_C1326.pdf') + fila('B'.repeat(25), 'Catálogo_Unlock_C1326.pdf');
  assert.equal(idDelPdf(html, 'C1326', 'unlock'), 'B'.repeat(25));
  assert.equal(idDelPdf(html, 'C0127', 'unlock'), null);
  const pedir = async (u) => new Response(u.includes('folderview') ? html : '<html>aviso', { headers: { 'content-type': 'text/html' } });
  await assert.rejects(() => pedirPdf('C1326', 'unlock', pedir), /no entregó un PDF/);
});

console.log(`\n${n} pruebas del proceso de carga, todas pasan.`);
