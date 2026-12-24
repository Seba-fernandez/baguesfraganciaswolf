// Intermediario con las tiendas de las proveedoras (bagues.com.ar y unlock.com.ar).
//
// Para que sirve: cuando entra un perfume nuevo en el ciclo, el panel busca su
// caja en la tienda de Bagues (foto con fondo transparente y descripcion) para
// armar la foto sobre la pared vino. El navegador no puede leer esas tiendas
// directo (no lo permiten, y la politica de seguridad de la tienda tampoco deja
// cargar fotos de otros sitios): lo hace esta funcion, que vive en Supabase.
//
// Solo la usa la cuenta de la tienda: el token de quien llama se le pasa a
// es_admin() de la base (la misma funcion de las politicas RLS), asi el email
// del admin no esta escrito aca. Solo lee: no guarda nada. Solo pide a las dos
// tiendas, a su CDN de fotos y a la propia base (para es_admin).
//
//   GET ?accion=buscar&linea=bagues&q=Niza   -> [{ titulo, sku, descripcion, imagenes }]
//   GET ?accion=imagen&url=https://cdn.shopify.com/...  -> la imagen
//
//   GET ?accion=visor&ciclo=C1326 -> { productos: [{ codigo, nombre, precio, pagina }] }
//   GET ?accion=preparar&ciclos=C1326,C0127,C1226 -> el primero que este publicado:
//       { ciclo, productos, web: [{ titulo, precio, lista, descripcion }],
//         unlock: products.json recortado,
//         productosUnlock: lo del catalogo online de Unlock, o null }
//   GET ?accion=pdf&ciclo=C1326&linea=unlock -> el PDF, o 204 si no esta en la carpeta de Drive
//
// Se despliega con el conector de Supabase (deploy_edge_function, verify_jwt).

import { esCicloDelVisor, leerCatalogoVisor } from './visor.js';
import { pedirPdf } from './drive.js';

const TIENDAS: Record<string, string> = {
  bagues: 'https://bagues.com.ar',
  unlock: 'https://unlock.com.ar',
};
const HOSTS_DE_FOTOS = ['cdn.shopify.com', 'bagues.com.ar', 'unlock.com.ar'];
const MAX_IMAGEN = 8 * 1024 * 1024;
const UNA_HORA = 60 * 60 * 1000;

const memoria: Record<string, { hora: number; productos: any[] }> = {};

function origenPermitido(origen: string | null) {
  if (!origen) return null;
  if (origen === 'https://baguesfraganciaswolf.vercel.app') return origen;
  if (/^https:\/\/[a-z0-9-]+\.vercel\.app$/.test(origen)) return origen; // vistas previas
  if (/^http:\/\/localhost:\d+$/.test(origen)) return origen;
  return null;
}

function cabeceras(req: Request, extra: Record<string, string> = {}) {
  const origen = origenPermitido(req.headers.get('origin'));
  return {
    ...(origen ? { 'Access-Control-Allow-Origin': origen, Vary: 'Origin' } : {}),
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    ...extra,
  };
}

// ¿Quien llama es el admin? Se lo pregunta a la base con su mismo token:
// PostgREST verifica la firma del JWT y es_admin() mira el email que trae.
// Cualquier falla (sin token, base caida, respuesta rara) es un no.
// SUPABASE_URL y SUPABASE_ANON_KEY las pone Supabase en toda funcion. La
// clave publica va primero la que manda el panel (la misma con la que ya habla
// con la base); una clave ajena no sirve: la rechaza nuestra propia base.
async function esAdmin(req: Request): Promise<boolean> {
  const autorizacion = req.headers.get('authorization') || '';
  if (!/^Bearer\s+[\w-]+\.[\w-]+\.[\w-]+$/i.test(autorizacion)) return false;
  const base = Deno.env.get('SUPABASE_URL');
  const clave = req.headers.get('apikey') || Deno.env.get('SUPABASE_ANON_KEY');
  if (!base || !clave) return false;
  try {
    const r = await fetch(`${base}/rest/v1/rpc/es_admin`, {
      method: 'POST',
      headers: { apikey: clave, Authorization: autorizacion, 'Content-Type': 'application/json' },
      body: '{}',
      signal: AbortSignal.timeout(8000),
    });
    return r.ok && (await r.json()) === true;
  } catch {
    return false;
  }
}

async function productosDe(linea: string) {
  const guardado = memoria[linea];
  if (guardado && Date.now() - guardado.hora < UNA_HORA) return guardado.productos;
  const productos: any[] = [];
  for (let pagina = 1; pagina <= 8; pagina++) {
    const r = await fetch(`${TIENDAS[linea]}/products.json?limit=250&page=${pagina}`, { signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error(`la tienda contesto ${r.status}`);
    const tanda = (await r.json()).products || [];
    if (!tanda.length) break;
    productos.push(...tanda);
  }
  memoria[linea] = { hora: Date.now(), productos };
  return productos;
}

const plano = (t: string) => String(t || '').toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/[^a-z0-9]+/g, ' ').trim();
const textoPlano = (html: string) => String(html || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

function buscar(productos: any[], q: string) {
  const palabras = plano(q).split(' ').filter(Boolean);
  if (!palabras.length) return [];
  return productos
    .map((p) => {
      const titulo = plano(p.title);
      const todas = palabras.every((w) => titulo.split(' ').includes(w));
      const empieza = titulo.startsWith(palabras.join(' '));
      const perfume = /eau de (parfum|toilette)/.test(titulo) ? 1 : 0;
      return { p, puntos: (todas ? 4 : 0) + (empieza ? 2 : 0) + perfume };
    })
    .filter((x) => x.puntos >= 4)
    .sort((a, b) => b.puntos - a.puntos)
    .slice(0, 5)
    .map(({ p }) => ({
      titulo: p.title,
      sku: p.variants?.[0]?.sku || '',
      descripcion: textoPlano(p.body_html).slice(0, 900),
      imagenes: (p.images || []).slice(0, 4).map((i: any) => i.src),
    }));
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cabeceras(req) });
  const json = (cuerpo: unknown, estado = 200) =>
    new Response(JSON.stringify(cuerpo), { status: estado, headers: cabeceras(req, { 'Content-Type': 'application/json' }) });

  if (!(await esAdmin(req))) return json({ error: 'Solo la cuenta de la tienda' }, 403);
  const url = new URL(req.url);
  const accion = url.searchParams.get('accion');

  try {
    if (accion === 'buscar') {
      const linea = url.searchParams.get('linea') || '';
      const q = (url.searchParams.get('q') || '').slice(0, 80);
      if (!TIENDAS[linea]) return json({ error: 'linea invalida' }, 400);
      return json({ resultados: buscar(await productosDe(linea), q) });
    }
    if (accion === 'imagen') {
      const destino = new URL(url.searchParams.get('url') || '');
      if (destino.protocol !== 'https:' || !HOSTS_DE_FOTOS.includes(destino.hostname)) return json({ error: 'sitio no permitido' }, 400);
      const r = await fetch(destino, { signal: AbortSignal.timeout(20000) });
      const tipo = r.headers.get('content-type') || '';
      if (!r.ok || !tipo.startsWith('image/')) return json({ error: 'no es una imagen' }, 502);
      const datos = new Uint8Array(await r.arrayBuffer());
      if (datos.byteLength > MAX_IMAGEN) return json({ error: 'imagen demasiado grande' }, 413);
      return new Response(datos, { headers: cabeceras(req, { 'Content-Type': tipo, 'Cache-Control': 'private, max-age=3600' }) });
    }
    if (accion === 'visor') {
      const ciclo = url.searchParams.get('ciclo') || '';
      if (!esCicloDelVisor(ciclo)) return json({ error: 'ciclo invalido' }, 400);
      const productos = await leerCatalogoVisor(ciclo);
      if (!productos) return json({ error: `el catálogo ${ciclo} todavía no está publicado` }, 404);
      return json({ productos });
    }
    if (accion === 'preparar') {
      const ciclos = (url.searchParams.get('ciclos') || '').split(',').slice(0, 3);
      if (!ciclos.every(esCicloDelVisor)) return json({ error: 'ciclo invalido' }, 400);
      for (const ciclo of ciclos) {
        const productos = await leerCatalogoVisor(ciclo);
        if (!productos?.length) continue;
        // Sin la web se carga igual: solo faltan nombres nuevos y tachados.
        const [web, unlock, productosUnlock] = await Promise.all([
          productosDe('bagues').catch(() => []),
          productosDe('unlock').catch(() => []),
          leerCatalogoVisor(ciclo, 'unlock').catch(() => null),
        ]);
        return json({
          ciclo,
          productos,
          productosUnlock,
          unlock: unlock.flatMap((p) => (p.variants || []).map((v: any) => ({
            title: p.title, variants: [{ title: v.title, price: v.price, compare_at_price: v.compare_at_price }],
          }))),
          web: web.filter((p) => /eau de parfum/i.test(p.title)).map((p) => ({
            titulo: p.title,
            precio: Math.round(Number(p.variants?.[0]?.price)) || null,
            lista: Math.round(Number(p.variants?.[0]?.compare_at_price)) || null,
            descripcion: textoPlano(p.body_html).slice(0, 200),
          })),
        });
      }
      return json({ error: 'no encontré ningún catálogo publicado' }, 404);
    }
    if (accion === 'pdf') {
      const ciclo = url.searchParams.get('ciclo') || '';
      const linea = url.searchParams.get('linea') || '';
      if (!esCicloDelVisor(ciclo) || !TIENDAS[linea]) return json({ error: 'pedido invalido' }, 400);
      const r = await pedirPdf(ciclo, linea);
      if (!r) return new Response(null, { status: 204, headers: cabeceras(req) });
      return new Response(r.body, { headers: cabeceras(req, { 'Content-Type': 'application/pdf' }) });
    }
    return json({ error: 'accion desconocida' }, 400);
  } catch (e) {
    return json({ error: `no se pudo leer la tienda: ${(e as Error).message}` }, 502);
  }
});
