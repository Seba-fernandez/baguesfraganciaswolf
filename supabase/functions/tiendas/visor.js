// visor.js — lee el catalogo online de Bagues (catalogo.bagues.net/C1326).
//
// Las paginas del visor son imagenes, pero su buscador contesta datos: codigo,
// nombre, precio y pagina de cada producto. Buscar "1028" (como empiezan los
// codigos de perfume de 50 ml) trae todos de una. Verificado con el ciclo 13/26:
// 86 perfumes, los mismos codigos y precios que se habian leido a mano.
//
// Lo usan la funcion "tiendas" (Deno) y scripts/vigilancia/precios.mjs (Node):
// solo fetch, sin dependencias.
const SITIO = 'https://catalogo.bagues.net';
const NAVEGADOR = { 'User-Agent': 'Mozilla/5.0' };

/** true si el texto es un ciclo del visor: C + ciclo (2) + año (2). */
export const esCicloDelVisor = (t) => /^C(0[1-9]|1[0-9])\d{2}$/.test(String(t || ''));

/**
 * [{ codigo, nombre, precio, pagina }] del catalogo, o null si ese ciclo
 * todavia no esta publicado. Cualquier otra respuesta rara es un Error.
 */
export async function leerCatalogoVisor(ciclo, pedir = fetch) {
  if (!esCicloDelVisor(ciclo)) throw new Error('ciclo inválido: se escribe como C1326');
  const hoja = await pedir(`${SITIO}/${ciclo}`, { headers: NAVEGADOR, signal: AbortSignal.timeout(20000) });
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
    body: new URLSearchParams({ term: '1028', _token: token }).toString(),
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
    .filter((p) => /^1028\d{4}$/.test(p.codigo));
}
