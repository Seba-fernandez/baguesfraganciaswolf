// La puerta del bot que actualiza el catalogo (.github/workflows/bot-catalogo.yml).
//
// No hay ninguna clave guardada: GitHub le da a cada corrida un token firmado que
// vence en minutos y dice de que repo, rama y workflow viene. Aca se comprueba la
// firma y que sea EXACTAMENTE ese workflow, en main. Un fork o una rama no entran.
//
//   POST { accion: 'estado' }                   -> perfumes, ajustes del ciclo y cargas
//   POST { accion: 'aplicar', carga, params }   -> registra y llama a aplicar_ciclo()
//   POST { accion: 'anotar', carga }            -> solo registra (dudas sin cambios)
//
// Nunca lee pedidos ni clientas. Escribe solo por aplicar_ciclo(): mismas
// validaciones, respaldo y todo o nada que el panel.
// Se despliega con el conector de Supabase, con verify_jwt en false: el token es
// de GitHub, no de Supabase, y lo valida `esElBot`.
import { esElBot } from './github.js';

const URL_BASE = Deno.env.get('SUPABASE_URL')!;
const CLAVE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const MAXIMO = 2 * 1024 * 1024;

async function base(ruta: string, opciones: RequestInit = {}) {
  const r = await fetch(`${URL_BASE}/rest/v1/${ruta}`, {
    ...opciones,
    headers: { apikey: CLAVE, Authorization: `Bearer ${CLAVE}`, 'Content-Type': 'application/json', Prefer: 'return=representation' },
    signal: AbortSignal.timeout(25000),
  });
  const cuerpo = await r.json().catch(() => null);
  if (!r.ok) throw new Error(cuerpo?.message || `la base contestó ${r.status}`);
  return cuerpo;
}

const json = (cuerpo: unknown, status = 200) => new Response(JSON.stringify(cuerpo), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'solo POST' }, 405);
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!(await esElBot(token))) return json({ error: 'solo el bot del catálogo' }, 403);
  const texto = await req.text();
  if (texto.length > MAXIMO) return json({ error: 'pedido demasiado grande' }, 413);

  try {
    const { accion, carga, params } = JSON.parse(texto);
    if (accion === 'estado') {
      const [filas, ajustes, cargas] = await Promise.all([
        base('products?select=id,slug,nombre,inspirado_en,activo,genero,imagen_url,presentaciones'),
        base('settings?select=ciclo_nombre,ciclo_hasta,promos_ciclo&id=eq.1'),
        base('ciclo_cargas?select=creada_en,aplicada_en,archivos,lectura,propuesta&order=creada_en.desc&limit=60'),
      ]);
      return json({ filas, ajustes: ajustes[0], cargas });
    }
    if (accion === 'aplicar' || accion === 'anotar') {
      const [fila] = await base('ciclo_cargas', {
        method: 'POST',
        body: JSON.stringify({ archivos: carga?.archivos ?? [], lectura: carga?.lectura ?? {}, propuesta: { ...(carga?.propuesta ?? {}), bot: true } }),
      });
      if (accion === 'anotar') return json({ ok: true });
      const { p_operaciones, p_nuevos, p_ciclo, p_promos, p_grupos } = params;
      const resultado = await base('rpc/aplicar_ciclo', { method: 'POST', body: JSON.stringify({ p_carga: fila.id, p_operaciones, p_nuevos, p_ciclo, p_promos, p_grupos }) });
      return json({ ok: true, resultado });
    }
    return json({ error: 'accion desconocida' }, 400);
  } catch (e) {
    return json({ error: (e as Error).message }, 502);
  }
});
