// Pruebas del bot del catalogo: que decide, que no pisa, que avisa, y la puerta.
// Solo datos inventados: el repo es publico.   node scripts/qa/bot.test.mjs
import assert from 'node:assert/strict';
import { planDelBot, avisoDelBot, catalogosDeHoy } from '../../src/lib/ciclo/decidir/bot.js';
import { completarUnlock, tachadosImpresos, paginasConPromo, cierreImpreso } from '../../src/lib/ciclo/leer/leerPaginas.js';
import { esElBot } from '../../supabase/functions/bot-catalogo/github.js';

let n = 0;
const ok = async (nombre, fn) => { await fn(); n++; console.log(`  ok  ${nombre}`); };
const cod = (pre, i) => `${pre}${String(i).padStart(4, '0')}`;
const LETRAS = 'ABCDEFGHIJ'.split('');
const FILAS = LETRAS.map((l, i) => ({ id: `p${i}`, nombre: `Aroma ${l}${l}`, inspirado_en: `Aroma ${l}${l}`, activo: true, presentaciones: [
  { ml: 100, linea: 'unlock', codigo: cod('2028', i), precio: 40000, precio_anterior: 50000, activo: true },
  { ml: 50, linea: 'bagues', codigo: cod('1028', i), precio: 30000, precio_anterior: 35000, activo: true },
] }));
const AJUSTES = { ciclo_nombre: 'Ciclo 9/26', ciclo_hasta: '2026-10-01', promos_ciclo: [] };
const cat = (ciclo, pu = 40000, pb = 30000) => ({ ciclo,
  unlock: LETRAS.map((l, i) => ({ codigo: cod('2028', i), nombre: `UNLOCK AR*MA ${l}${l} 100 ML`, precio: pu, pagina: i + 2 })),
  bagues: LETRAS.map((l, i) => ({ codigo: cod('1028', i), nombre: `Caja ${l} eau de parfum / 50 ml`, precio: pb, pagina: i + 2 })) });
const CARGA = { aplicada_en: 'x', archivos: [{ nombre: 'Catálogo online C0926' }], lectura: { unlock: cat('C0926').unlock, bagues: cat('C0926').bagues }, propuesta: {} };
const plan = (extra) => planDelBot({ filas: FILAS, ajustes: AJUSTES, cargas: [CARGA], online: cat('C0926'), webs: { bagues: [], unlock: [] }, hoy: '2026-09-20', ...extra });

await ok('todo igual: no hace nada ni avisa', () => {
  const p = plan();
  assert.equal(p.alDia, true);
  assert.equal(avisoDelBot({ plan: p, ajustes: AJUSTES, publicado: 'C0926', hoy: '2026-09-20' }), null);
});
await ok('no pisa un precio que Sebas cambio a mano', () => {
  const filas = structuredClone(FILAS);
  filas[0].presentaciones[0].precio = 42000;
  filas[1].presentaciones[1].activo = false; // lo pauso el
  const p = plan({ filas });
  assert.deepEqual([p.operaciones, p.alDia], [[], true]);
});
await ok('si el catalogo cambia a mitad de ciclo lo sigue, salvo en lo que Sebas toco', () => {
  const online = cat('C0926');
  online.unlock[0].precio = 38000;
  online.unlock[1].precio = 38000;
  const filas = structuredClone(FILAS);
  filas[1].presentaciones[0].precio = 41000;
  const p = plan({ filas, online });
  assert.deepEqual(p.operaciones.map((o) => [o.codigo, o.precio]), [['20280000', 38000]]);
  assert.match(avisoDelBot({ plan: p, ajustes: AJUSTES, publicado: 'C0926', hoy: '2026-09-20' }).cuerpo, /Aroma AA 100 ml: de \$ 40\.000 a \$ 38\.000/);
});
await ok('no revive lo que Sebas saco ni suma lo que ya habia dejado afuera', () => {
  const online = cat('C0926');
  const extra = { codigo: '20289001', nombre: 'UNLOCK AR*MA AA 25 ML', precio: 19000, pagina: 9 };
  online.unlock.push(extra);
  const previa = structuredClone(CARGA);
  previa.lectura.unlock.push(extra);
  assert.equal(plan({ online, cargas: [previa] }).nuevos.length, 0);
  assert.equal(plan({ online }).nuevos.length, 1);
});
await ok('vencido y con catalogo nuevo: cambia de ciclo', () => {
  assert.deepEqual(catalogosDeHoy(AJUSTES, '2026-10-01'), ['C0926']);
  assert.deepEqual(catalogosDeHoy(AJUSTES, '2026-10-02'), ['C1026', 'C0926']);
  const p = plan({ online: cat('C1026', 38000, 25000), hoy: '2026-10-02' });
  assert.equal(p.cambiaCiclo, true);
  assert.equal(p.resumen.precios, 20);
  assert.deepEqual(p.ciclo, { nombre: 'Ciclo 10/26', hasta: '2026-10-29' });
  assert.match(avisoDelBot({ plan: p, ajustes: AJUSTES, publicado: 'C1026', hoy: '2026-10-02' }).titulo, /^Tienda actualizada al Ciclo 10\/26/);
});
await ok('si falta una linea espera tres dias y despues sigue con la otra', () => {
  const online = { ...cat('C1026', 38000, 25000), unlock: null };
  assert.equal(plan({ online, hoy: '2026-10-02' }).esperar, true);
  const p = plan({ online, hoy: '2026-10-05' });
  assert.equal(p.operaciones.filter((o) => o.codigo.startsWith('2028')).length, 0);
  assert.equal(p.resumen.precios, 10);
});
await ok('vencido y sin catalogo nuevo: avisa que falta', () => {
  assert.equal(avisoDelBot({ plan: plan(), ajustes: AJUSTES, publicado: 'C0926', hoy: '2026-10-02' }).titulo, 'Falta el catálogo nuevo');
  assert.equal(avisoDelBot({ plan: null, ajustes: AJUSTES, publicado: null, hoy: '2026-10-02' }).titulo, 'Falta el catálogo nuevo');
});
await ok('un catalogo roto no toca nada y se avisa', () => {
  const online = cat('C1026', 38000, 25000);
  online.unlock = online.unlock.slice(0, 3);
  const p = plan({ online, hoy: '2026-10-02' });
  assert.ok(p.frenos.length);
  assert.match(avisoDelBot({ plan: p, ajustes: AJUSTES, publicado: 'C1026', hoy: '2026-10-02' }).titulo, /No cargué/);
});
await ok('una duda se avisa una sola vez', () => {
  const online = cat('C1026', 38000, 25000);
  online.unlock.push({ codigo: '20289009', nombre: 'UNLOCK G*M* 90 ML', precio: 31000, pagina: 9 });
  const p = plan({ online, hoy: '2026-10-02' });
  const suya = p.nuevasDudas.filter((x) => x.codigo === '20289009');
  assert.equal(suya.length, 1);
  assert.equal(plan({ online, hoy: '2026-10-02', cargas: [{ propuesta: { pendientes: p.pendientes } }, CARGA] }).nuevasDudas.length, 0);
});

const pag = (num, textos) => ({ n: num, ancho: 480, alto: 590, items: textos.map(([x, y, s]) => ({ x, y, s })) });
const UNA = (precio, lista) => pag(2, [[115, 482, '100ml'], [169, 488, lista], [117, 490, '20280000'], [114, 524, precio], [111, 541, 'PRECIO SINIMPUESTOS S25.867']]);
await ok('imagen: completa el tachado, y si el precio impreso es otro lo hace duda', () => {
  const p = { codigo: '20280000', ml: 100, precio: 31000, precio_anterior: null, sinTachado: true };
  const [bien] = completarUnlock([p], [UNA('S31.000', '$48.000')]);
  assert.deepEqual([bien.precio_anterior, bien.sinTachado, bien.duda], [48000, undefined, undefined]);
  const [mal] = completarUnlock([p], [UNA('$29.000', '$48.000')]);
  assert.deepEqual([mal.precio, mal.duda.precio], [31000, 29000]);
  assert.equal(completarUnlock([p], [UNA('ilegible', '$48.000')])[0].duda, undefined);
});
await ok('imagen: tachado de Bagués, promo de cantidad y fecha de la tapa', () => {
  const productos = [{ codigo: '10280001', precio: 25000, pagina: 2 }];
  assert.deepEqual(tachadosImpresos(productos, [pag(2, [[1, 1, '$31.000'], [1, 9, '$25.000c/u'], [1, 12, 'Precio sin impuestos nacionales:$20.661']])]), { 25000: '31000' });
  assert.deepEqual(paginasConPromo(productos, [pag(2, [[1, 1, 'Llevá 2x1']]), pag(3, [[1, 1, '2x1']])]), [2]);
  assert.deepEqual(paginasConPromo(productos, [pag(2, [[1, 1, '212x10'], [1, 1, '12x1']])]), []);
  assert.equal(cierreImpreso([pag(1, [[1, 1, 'CICLO13/26'], [1, 2, '14DIC-08ENE']])], 'C1326'), '2027-01-08');
  assert.equal(cierreImpreso([pag(1, [[1, 1, 'CICLO13/26'], [1, 2, '14DIC-08ENE']])], 'C0127'), null);
});

// ---- La puerta: tokens firmados con una llave propia que hace de GitHub.
const par = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const jwk = { ...(await crypto.subtle.exportKey('jwk', par.publicKey)), kid: 'k1' };
const b64 = (x) => Buffer.from(typeof x === 'string' ? x : JSON.stringify(x)).toString('base64url');
const BUENO = { iss: 'https://token.actions.githubusercontent.com', aud: 'bot-catalogo', exp: 2000, nbf: 900, repository: 'Seba-fernandez/baguesfraganciaswolf', repository_id: '1215175132', ref: 'refs/heads/main', event_name: 'schedule', job_workflow_ref: 'Seba-fernandez/baguesfraganciaswolf/.github/workflows/bot-catalogo.yml@refs/heads/main' };
async function firmar(datos, cabeza = { alg: 'RS256', kid: 'k1' }) {
  const t = `${b64(cabeza)}.${b64({ ...BUENO, ...datos })}`;
  return `${t}.${Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', par.privateKey, new TextEncoder().encode(t))).toString('base64url')}`;
}
const entra = async (token) => esElBot(token, async () => [jwk], 1000);
await ok('puerta: entra solo nuestro workflow, en main y con la firma de GitHub', async () => {
  assert.equal(await entra(await firmar({})), true);
  for (const malo of [{ exp: 999 }, { nbf: 5000 }, { aud: 'otra' }, { iss: 'https://otro' }, { repository_id: '1' }, { repository: 'otro/repo' }, { ref: 'refs/heads/rama' }, { event_name: 'pull_request' }, { event_name: 'push' },
    { job_workflow_ref: BUENO.job_workflow_ref.replace('bot-catalogo', 'otro') }, { job_workflow_ref: BUENO.job_workflow_ref.replace('heads/main', 'heads/x') }]) {
    assert.equal(await entra(await firmar(malo)), false, JSON.stringify(malo));
  }
  const bueno = await firmar({});
  const [h, , f] = bueno.split('.');
  assert.equal(await entra(`${h}.${b64({ ...BUENO, ref: 'refs/heads/main', extra: 1 })}.${f}`), false);
  assert.equal(await entra(await firmar({}, { alg: 'none', kid: 'k1' })), false);
  assert.equal(await entra(await firmar({}, { alg: 'RS256', kid: 'otra' })), false);
  for (const basura of ['', 'a.b.c', undefined]) assert.equal(await entra(basura), false);
});

console.log(`\n${n} pruebas del bot, todas pasan.`);
