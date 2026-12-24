// precios.mjs — la alarma de precios. La corre .github/workflows/vigilar-precios.yml
// una vez por dia. Lee la tienda (con la clave publica) y las webs de Bagués y
// Unlock, y escribe un informe si algo no coincide o si salio un ciclo nuevo.
// NO cambia ningun precio: solo avisa.
//   VITE_SUPABASE_URL=... VITE_SUPABASE_ANON_KEY=... node scripts/vigilancia/precios.mjs informe.md
import fs from 'node:fs';
import { leerCatalogoVisor } from '../../supabase/functions/tiendas/visor.js';
import { codigoDeCiclo, ciclosSiguientes } from '../../src/lib/ciclo/leerVisor.js';
import { diferencias, CONFIRMADOS } from './diferencias.mjs';

const { VITE_SUPABASE_URL: URL_BASE, VITE_SUPABASE_ANON_KEY: CLAVE } = process.env;
if (!URL_BASE || !CLAVE) throw new Error('Faltan VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY');

async function json(url, headers = {}) {
  const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0', ...headers }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`${new URL(url).hostname} contestó ${r.status}`);
  return r.json();
}
const base = (ruta) => json(`${URL_BASE}/rest/v1/${ruta}`, { apikey: CLAVE });
const pesos = (n) => `$ ${Number(n).toLocaleString('es-AR')}`;

const [filas, [ajustes]] = await Promise.all([
  base('products?select=nombre,inspirado_en,activo,presentaciones'),
  base('settings?select=ciclo_nombre,ciclo_hasta&limit=1'),
]);
const ciclo = codigoDeCiclo(ajustes?.ciclo_nombre);
const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Cordoba' });
const vencido = Boolean(ajustes?.ciclo_hasta && ajustes.ciclo_hasta < hoy);

// El ciclo que sigue: si ya esta publicado se avisa, y si el cargado vencio se compara contra ese.
let siguiente = null;
for (const c of ciclosSiguientes(ciclo)) {
  const productos = await leerCatalogoVisor(c);
  if (productos?.length) { siguiente = { ciclo: c, productos }; break; }
}
const usado = vencido && siguiente ? siguiente : { ciclo, productos: ciclo ? await leerCatalogoVisor(ciclo) : null };
const unlock = (await json('https://unlock.com.ar/products.json?limit=250')).products || [];
const { precios, nuevos } = diferencias(filas, usado.productos, unlock, CONFIRMADOS[usado.ciclo]);

const partes = [];
if (vencido) partes.push(`**${ajustes.ciclo_nombre} venció el ${ajustes.ciclo_hasta.split('-').reverse().join('/')}** y la tienda sigue con esos precios.`);
if (siguiente) partes.push(`**Ya está publicado el catálogo ${siguiente.ciclo}.** Se carga en Panel > Catálogo > Cargar ciclo nuevo > Traer Bagués.`);
if (precios.length) {
  partes.push(`**${precios.length} precios no coinciden** con las webs de las proveedoras (${usado.ciclo} y unlock.com.ar):`);
  partes.push(['| Perfume | Código | Tu tienda | Proveedora |', '| --- | --- | --- | --- |',
    ...precios.map((x) => `| ${x.nombre} ${x.ml} ml | ${x.codigo} | ${pesos(x.tienda)} | ${pesos(x.proveedora)} |`)].join('\n'));
}
if (nuevos.length) partes.push(`**No se ven en la tienda** (nuevos o pausados): ${nuevos.map((x) => `${x.nombre} (${x.codigo}, ${pesos(x.precio)})`).join(', ')}.`);

const informe = partes.join('\n\n');
if (process.argv[2]) fs.writeFileSync(process.argv[2], informe);
console.log(informe || 'Todo coincide.');
