// drive.js — los PDF del ciclo, de la carpeta publica de Drive que la tienda
// comparte con las clientas (la del Linktree del pie). Si estan
// ahi, el panel los lee solo. La carpeta esta fija: no se le puede pedir otra.
const CARPETA = '1G3VumfCHtDxQxUd88Fp5A4_OXPZp_i2y';
const MAXIMO = 60 * 1024 * 1024;
const NAVEGADOR = { 'User-Agent': 'Mozilla/5.0' };

/** El id del PDF de esa linea y ese ciclo en el listado de la carpeta, o null. */
export function idDelPdf(html, ciclo, linea) {
  const marca = linea === 'unlock' ? /unlock/i : /bagu[eé]s/i;
  for (const m of String(html).matchAll(/file\/d\/([\w-]{20,})\/[^"]*"[\s\S]*?flip-entry-title">([^<]+)</g)) {
    if (marca.test(m[2]) && /\.pdf$/i.test(m[2].trim()) && m[2].toUpperCase().includes(ciclo)) return m[1];
  }
  return null;
}

/** La respuesta de Drive con el PDF (sin guardarlo en memoria: el de Bagués pesa 35 MB), o null si no esta. */
export async function pedirPdf(ciclo, linea, pedir = fetch) {
  const lista = await pedir(`https://drive.google.com/embeddedfolderview?id=${CARPETA}`, { headers: NAVEGADOR, signal: AbortSignal.timeout(15000) });
  if (!lista.ok) throw new Error(`Drive contestó ${lista.status}`);
  const id = idDelPdf(await lista.text(), ciclo, linea);
  if (!id) return null;
  const r = await pedir(`https://drive.usercontent.google.com/download?id=${id}&export=download&confirm=t`, { headers: NAVEGADOR, signal: AbortSignal.timeout(90000) });
  if (!r.ok) throw new Error(`Drive contestó ${r.status}`);
  // Drive a veces contesta una pagina de aviso en vez del archivo.
  if (/text\/html/i.test(r.headers.get('content-type') || 'text/html')) throw new Error('Drive no entregó un PDF');
  if (Number(r.headers.get('content-length')) > MAXIMO) throw new Error('el PDF de Drive pesa demasiado');
  return r;
}
