// actualizar.mjs — el bot del catalogo. Lo corre .github/workflows/bot-catalogo.yml
// todos los dias. Lee los catalogos online, aplica lo seguro, guarda las dudas para
// que aparezcan en el panel y deja escrito el aviso.
//   node scripts/bot/actualizar.mjs aviso.json [--ensayo]     (--ensayo: no toca nada)
//
// Que se hace con cada cosa lo decide src/lib/ciclo/decidir/bot.js (puro, con pruebas).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { leerCatalogoVisor, paginasDelVisor } from '../../supabase/functions/tiendas/visor.js';
import { AUDIENCIA } from '../../supabase/functions/bot-catalogo/github.js';
import { codigoDeCiclo } from '../../src/lib/ciclo/leer/leerVisor.js';
import { leerTabla } from '../../src/lib/ciclo/leer/leerTabla.js';
import { paramsDeAplicar } from '../../src/lib/ciclo/aplicar/llamada.js';
import { planDelBot, avisoDelBot, catalogosDeHoy } from '../../src/lib/ciclo/decidir/bot.js';

const PUERTA = 'https://wynownataftnompltsok.supabase.co/functions/v1/bot-catalogo';
const LIBRERIAS = ['rapidocr-onnxruntime==1.2.3', 'pillow==13.0.0'];
const RAIZ = path.resolve(import.meta.dirname, '../..');
const salida = process.argv[2];
const ENSAYO = process.argv.includes('--ensayo');
const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Cordoba' });

/** El token que GitHub le da a esta corrida (vence en minutos): se pide uno por llamada. */
async function puerta(cuerpo) {
  const { ACTIONS_ID_TOKEN_REQUEST_URL: url, ACTIONS_ID_TOKEN_REQUEST_TOKEN: clave } = process.env;
  if (!url || !clave) throw new Error('Esto corre solo en GitHub Actions, con permiso id-token.');
  const t = await fetch(`${url}&audience=${AUDIENCIA}`, { headers: { Authorization: `Bearer ${clave}` } });
  if (!t.ok) throw new Error(`GitHub no dio el token (${t.status})`);
  const { value } = await t.json();
  const r = await fetch(PUERTA, { method: 'POST', headers: { Authorization: `Bearer ${value}`, 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo), signal: AbortSignal.timeout(60000) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`La puerta de Supabase contestó ${r.status}: ${j.error || j.message || 'sin detalle'}`);
  return j;
}

async function tienda(sitio) {
  try {
    const r = await fetch(`https://${sitio}/products.json?limit=250`, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(20000) });
    return r.ok ? (await r.json()).products || [] : [];
  } catch { return []; }
}

/** Las paginas con perfumes (y la tapa), leidas como imagen. null si falla: el bot sigue y consulta mas. */
async function leerImagenes(online) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paginas-'));
  try {
    const pedidas = [];
    for (const linea of ['bagues', 'unlock']) {
      if (!online[linea]?.length) continue;
      const urls = await paginasDelVisor(online.ciclo, linea);
      for (const n of [...new Set([1, ...online[linea].map((p) => p.pagina)])].filter((x) => urls[x])) pedidas.push({ linea, n, url: urls[n] });
    }
    fs.writeFileSync(path.join(dir, 'p.json'), JSON.stringify(pedidas));
    const correr = (args) => { const r = spawnSync('python3', args, { stdio: 'inherit', timeout: 20 * 60000 }); if (r.status !== 0) throw new Error(`python3 ${args[0]} terminó con ${r.status}`); };
    correr(['-m', 'pip', 'install', '--quiet', ...LIBRERIAS]);
    correr([path.join(RAIZ, 'scripts/bot/leer_paginas.py'), path.join(dir, 'p.json'), path.join(dir, 'o.json')]);
    const leidas = JSON.parse(fs.readFileSync(path.join(dir, 'o.json'), 'utf8'));
    console.log(`Leí ${leidas.length} páginas como imagen.`);
    return { bagues: leidas.filter((p) => p.linea === 'bagues'), unlock: leidas.filter((p) => p.linea === 'unlock') };
  } catch (e) {
    console.log(`No pude leer las páginas como imagen: ${e.message}`);
    return null;
  }
}

const { filas, ajustes, cargas } = await puerta({ accion: 'estado' });
let online = null;
for (const ciclo of catalogosDeHoy(ajustes, hoy)) {
  const bagues = await leerCatalogoVisor(ciclo);
  if (bagues?.length) { online = { ciclo, bagues, unlock: await leerCatalogoVisor(ciclo, 'unlock') }; break; }
}

let plan = null;
if (online) {
  const [b, u] = await Promise.all([tienda('bagues.com.ar'), tienda('unlock.com.ar')]);
  const archivo = path.join(RAIZ, `src/data/ciclos/${online.ciclo}.csv`);
  const tabla = fs.existsSync(archivo) ? leerTabla(fs.readFileSync(archivo, 'utf8')) : null;
  const armar = (paginas) => planDelBot({ filas, ajustes, cargas, online, webs: { bagues: b, unlock: u }, tabla, paginas, hoy });
  plan = armar(null);
  // La lectura de imagenes tarda unos minutos: solo al cambiar de ciclo (y en el ensayo, para probarla).
  if ((plan.cambiaCiclo || ENSAYO) && !plan.esperar && !plan.frenos.length) plan = armar(await leerImagenes(online));
}

if (plan && !plan.esperar && !plan.frenos.length && !ENSAYO) {
  const carga = {
    archivos: [{ nombre: `Catálogo online ${online.ciclo}`, linea: 'bagues' }],
    lectura: plan.leidos,
    propuesta: { resumen: plan.resumen, avisos: plan.avisos, pendientes: plan.pendientes },
  };
  if (!plan.alDia) await puerta({ accion: 'aplicar', carga, params: paramsDeAplicar(plan) });
  // Sin lectura: `historia` busca la ultima lectura APLICADA, no esta.
  else if (plan.nuevasDudas.length) await puerta({ accion: 'anotar', carga: { ...carga, lectura: {} } });
}

const aviso = avisoDelBot({ plan, ajustes, publicado: online?.ciclo ?? null, hoy });
const quedaAlgo = Boolean(plan && !plan.esperar && plan.pendientes?.length);
if (salida) fs.writeFileSync(salida, JSON.stringify({ aviso, quedaAlgo }));
console.log(ENSAYO ? 'ENSAYO: no toqué nada.' : 'Listo.', online ? `Catálogo ${online.ciclo} (cargado: ${codigoDeCiclo(ajustes.ciclo_nombre)}).` : 'No hay catálogo publicado.');
console.log(aviso ? `${aviso.titulo}\n\n${aviso.cuerpo}` : 'Sin novedades.');
