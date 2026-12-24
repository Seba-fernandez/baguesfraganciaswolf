// visor.js — lee los catalogos online: Bagués (catalogo.bagues.net/C1326) y
// Unlock (catalogo.bagues.net/Unlock-C1326).
//
// Las paginas del visor son imagenes, pero su buscador contesta datos: codigo,
// nombre, precio y pagina de cada producto. Buscar "1028" (como empiezan los
// codigos de perfume de 50 ml; los de Unlock, "2028") trae todos de una.
// Verificado con el ciclo 13/26 pagina por pagina: 86 y 69 codigos.
//
// Lo usan la funcion "tiendas" (Deno) y el bot, scripts/bot/actualizar.mjs (Node):
// solo fetch, sin dependencias.
const SITIO = 'https://catalogo.bagues.net';
const NAVEGADOR = { 'User-Agent': 'Mozilla/5.0' };

/** true si el texto es un ciclo del visor: C + ciclo (2) + año (2). */
export const esCicloDelVisor = (t) => /^C(0[1-9]|1[0-9])\d{2}$/.test(String(t || ''));

/**
 * [{ codigo, nombre, precio, pagina }] del catalogo, o null si ese ciclo
 * todavia no esta publicado. Cualquier otra respuesta rara es un Error.
 */
export async function leerCatalogoVisor(ciclo, linea = 'bagues', pedir = fetch) {
  const prefijo = linea === 'unlock' ? '2028' : '1028';
  if (!esCicloDelVisor(ciclo)) throw new Error('ciclo inválido: se escribe como C1326');
  const hoja = await pedir(`${SITIO}/${linea === 'unlock' ? 'Unlock-' : ''}${ciclo}`, { headers: NAVEGADOR, signal: AbortSignal.timeout(20000) });
  if (hoja.status === 404) return null;
  if (!hoja.ok) throw new Error(`el visor contestó ${hoja.status}`);
  const html = await hoja.text();
  const id = html.match(/\/catalogue\/(\d+)\/search/)?.[1];
  const token = html.match(/name="csrf-token" content="([^"]+)"/)?.[1];
  if (!id || !token) throw new Error('el visor cambió de forma: no encontré su buscador');
  const galletas = (hoja.headers.getSetCookie?.() || []).map((c) => c.split(';')[0]).join('; ');
  const r = await pedir(`${SITIO}/catalogue/${id}/search`, {
    method: 'POST',
    headers: { ...NAVEGADOR, Cookie: galletas, 'X-Requested-With': 'XMLHttpRequest', 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ term: prefijo, _token: token }).toString(),
    signal: AbortSignal.timeout(20000),
  });
  if (!r.ok) throw new Error(`el buscador del visor contestó ${r.status}`);
  const lista = await r.json();
  if (!Array.isArray(lista)) throw new Error('el buscador del visor contestó algo que no es una lista');
  return lista
    .map((x) => ({
      codigo: String(x?.product?.code ?? ''),
      nombre: String(x?.product?.description ?? '').slice(0, 120),
      precio: Math.round(Number(x?.product?.price)) || null,
      pagina: Number(x?.page) || null,
    }))
    .filter((p) => /^\d{8}$/.test(p.codigo) && p.codigo.startsWith(prefijo));
}

/** { [numero de pagina]: url de su imagen }. Solo la usa el bot. */
export async function paginasDelVisor(ciclo, linea = 'bagues', pedir = fetch) {
  if (!esCicloDelVisor(ciclo)) throw new Error('ciclo inválido: se escribe como C1326');
  const hoja = await pedir(`${SITIO}/${linea === 'unlock' ? 'Unlock-' : ''}${ciclo}`, { headers: NAVEGADOR, signal: AbortSignal.timeout(20000) });
  const id = (await hoja.text()).match(/\/catalogue\/(\d+)\/search/)?.[1];
  if (!hoja.ok || !id) throw new Error('el visor cambió de forma: no encontré sus páginas');
  const r = await pedir(`${SITIO}/catalogue/${id}/slider?mode=portrait`, { headers: { ...NAVEGADOR, 'X-Requested-With': 'XMLHttpRequest' }, signal: AbortSignal.timeout(20000) });
  const salida = {};
  for (const m of (await r.text()).matchAll(/data-background="([^"]+)"[^>]*data-page="(\d+)"/g)) salida[m[2]] = m[1];
  return salida;
}
