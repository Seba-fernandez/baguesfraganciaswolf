// servidor.js — lo que la pantalla "Cargar ciclo" le pide al navegador y a la base.
//
// Solo lo usa el panel (importa lib/supabase: no puede entrar en la tienda).
//   leerArchivo     PDF -> paginas -> linea -> perfumes leidos
//   traerVisor      los perfumes del catalogo online de Bagues (funcion "tiendas")
//   guardarPromos   pone o saca el 2x1 (con copia previa, por aplicar_ciclo)
//   buscarCaja      busca la caja en bagues.com.ar (funcion "tiendas")
//   imagenDeTienda  baja la foto por la misma funcion (el navegador no puede directo)
//   subirFoto       guarda la foto armada en Storage y la pone en el perfume
//   ponerFoto       pone una foto ya subida (desde el celular) en el perfume
//   aplicarCiclo    registra la carga y llama a aplicar_ciclo() UNA sola vez: precios, ciclo y
//                   promos 2x1 (settings.promos_ciclo y grupo_promo) entran juntos o no entra nada
import { supabase } from '../../supabase';
import { leerPdf } from '../leer/pdf.js';
import { leerUnlock } from '../leer/leerUnlock.js';
import { leerBagues } from '../leer/leerBagues.js';
import { leerTabla, TAMANO_MAXIMO_TABLA } from '../leer/leerTabla.js';
import { lineaDePaginas } from '../decidir/panel.js';
import { cicloDelPdf } from '../decidir/comparar.js';
import { promosDelPdf } from '../leer/leerPromos.js';
import { codigoDeCiclo } from '../leer/leerVisor.js';
import { paramsDeAplicar } from './llamada.js';

export const TAMANO_MAXIMO_PDF = 60 * 1024 * 1024;

let pdfjsCargado = null;
/** pdf.js (version "legacy", la que anda tambien en Safari viejos) recien cuando hace falta. */
function cargarPdfjs() {
  if (!pdfjsCargado) {
    pdfjsCargado = Promise.all([
      import('pdfjs-dist/legacy/build/pdf.mjs'),
      import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
    ]).then(([pdfjs, worker]) => {
      pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
      return pdfjs;
    }).catch((e) => {
      pdfjsCargado = null;
      throw e;
    });
  }
  return pdfjsCargado;
}

/**
 * Lee la tabla del ciclo (CSV) cuando no hay PDF. Devuelve un archivo por linea
 * que traiga filas, con la misma forma que `leerArchivo` de un PDF.
 */
async function leerArchivoTabla(archivo) {
  if (archivo.size > TAMANO_MAXIMO_TABLA) throw new Error(`${archivo.name} pesa más de ${TAMANO_MAXIMO_TABLA / 1048576} MB: no parece una tabla del ciclo.`);
  const t = leerTabla(await archivo.text());
  const lineas = ['unlock', 'bagues'].filter((l) => t[l].length);
  if (!lineas.length) throw new Error(`En ${archivo.name} no hay ninguna fila usable.${t.ignoradas[0] ? ` Primera fila ignorada: ${t.ignoradas[0].donde}, ${t.ignoradas[0].motivo}.` : ''}`);
  return lineas.map((linea) => ({
    nombre: archivo.name,
    tamano: archivo.size,
    paginas: null,
    linea,
    leidos: t[linea],
    ciclo: t.ciclo,
    ignoradas: t.ignoradas,
    cuentas: { unlock: t.unlock.length, bagues: t.bagues.length },
  }));
}

/**
 * Lee un PDF del ciclo o, si no hay PDF, la tabla (.csv). Devuelve
 *   { nombre, tamano, paginas: n, linea, leidos, ciclo, cuentas }
 * (la tabla devuelve una lista, un archivo por linea).
 * `linea` sale de los codigos que trae (no del nombre del archivo).
 */
export async function leerArchivo(archivo, alAvanzar) {
  if (/\.(csv|tsv)$/i.test(archivo.name) || /^text\/(csv|tab-separated-values)$/.test(archivo.type)) return leerArchivoTabla(archivo);
  if (/\.mht(ml)?$/i.test(archivo.name)) {
    throw new Error(`${archivo.name} es una página guardada del visor: trae solo 3 imágenes y no sirve para cargar el ciclo. Usá la tabla del ciclo (.csv) o el PDF.`);
  }
  if (!/\.pdf$/i.test(archivo.name) && archivo.type !== 'application/pdf') {
    throw new Error(`${archivo.name} no es un PDF ni una tabla (.csv).`);
  }
  if (archivo.size > TAMANO_MAXIMO_PDF) {
    throw new Error(`${archivo.name} pesa ${Math.round(archivo.size / 1048576)} MB; el tope es ${TAMANO_MAXIMO_PDF / 1048576} MB.`);
  }
  const pdfjs = await cargarPdfjs();
  const paginas = await leerPdf(pdfjs, await archivo.arrayBuffer(), { alAvanzar });
  const cuentas = lineaDePaginas(paginas);
  if (!cuentas.linea) throw new Error(`En ${archivo.name} no hay códigos de Bagués (1028...) ni de Unlock (2028...). ¿Es el catálogo del ciclo?`);
  const leidos = cuentas.linea === 'unlock' ? leerUnlock(paginas) : leerBagues(paginas);
  return {
    nombre: archivo.name,
    tamano: archivo.size,
    paginas: paginas.length,
    linea: cuentas.linea,
    leidos,
    ciclo: cicloDelPdf(paginas),
    // Las promos 2x1 del catalogo de Bagues (solo se proponen: nada se escribe solo).
    promos: cuentas.linea === 'bagues' ? promosDelPdf(paginas) : null,
    cuentas: { unlock: cuentas.unlock, bagues: cuentas.bagues },
  };
}

async function token() {
  const { data } = await supabase.auth.getSession();
  const t = data?.session?.access_token;
  if (!t) throw new Error('Se cerró la sesión. Volvé a entrar al panel.');
  return t;
}

function urlFuncion(params) {
  return `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/tiendas?${new URLSearchParams(params)}`;
}

async function pedirFuncion(params) {
  const r = await fetch(urlFuncion(params), {
    headers: { Authorization: `Bearer ${await token()}`, apikey: import.meta.env.VITE_SUPABASE_ANON_KEY },
  });
  if (!r.ok) {
    let motivo = `la función contestó ${r.status}`;
    try { motivo = (await r.json()).error || motivo; } catch { /* sin cuerpo */ }
    throw new Error(motivo);
  }
  return r;
}

/** [{ codigo, nombre, precio, pagina }] del catalogo online de Bagues ("C1326"). */
export async function traerVisor(ciclo) {
  const r = await pedirFuncion({ accion: 'visor', ciclo });
  return (await r.json()).productos || [];
}

/** El catalogo publicado mas nuevo de la lista, con las fichas de bagues.com.ar. */
export async function traerPreparado(ciclos) {
  const r = await pedirFuncion({ accion: 'preparar', ciclos: ciclos.join(',') });
  return r.json();
}

/** El PDF de esa linea que esta en la carpeta de Drive, ya leido. null si no esta. */
export async function traerPdfDeDrive(ciclo, linea) {
  const r = await pedirFuncion({ accion: 'pdf', ciclo, linea });
  if (r.status === 204) return null;
  const leido = await leerArchivo(new File([await r.blob()], `${linea} ${ciclo}.pdf`, { type: 'application/pdf' }));
  // El nombre del archivo no alcanza: tiene que ser de esa linea y, si lo dice adentro, de ese ciclo.
  const suyo = codigoDeCiclo(leido.ciclo?.nombre);
  if (leido.linea !== linea || (suyo && suyo !== ciclo)) throw new Error('el archivo es de otro ciclo o de la otra línea');
  return leido;
}

const TABLAS = import.meta.glob('../../../data/ciclos/*.csv', { query: '?raw', import: 'default' });
/** La tabla del ciclo guardada en el repo, si hay. */
export async function traerTabla(ciclo) {
  const abrir = TABLAS[`../../../data/ciclos/${ciclo}.csv`];
  return abrir ? leerTabla(await abrir()) : null;
}

/** Lo que Sebas ya decidio en la bandeja: [{ clave, codigo, noVender }]. Queda en ciclo_cargas: vale en cualquier equipo. */
export async function traerDecididas() {
  const { data, error } = await supabase.from('ciclo_cargas').select('propuesta').not('propuesta->decididas', 'is', null).limit(200);
  if (error) throw new Error(`No pude leer tus decisiones anteriores: ${error.message}`);
  return (data || []).flatMap((x) => x.propuesta?.decididas || []);
}

/** Las dudas que dejo la ultima lectura (del bot o del boton) y que todavia no se contestaron. */
export async function traerPendientes() {
  const { data, error } = await supabase.from('ciclo_cargas').select('propuesta').not('propuesta->pendientes', 'is', null).order('creada_en', { ascending: false }).limit(1);
  if (error) throw new Error(`No pude leer las dudas guardadas: ${error.message}`);
  const pendientes = data?.[0]?.propuesta?.pendientes || [];
  if (!pendientes.length) return [];
  const ya = new Set((await traerDecididas()).map((x) => x.clave));
  return pendientes.filter((x) => !ya.has(x.clave));
}

/** Anota decisiones que no cambian nada en la tienda ("dejar el de hoy", "no lo vendo"). */
export async function anotarDecididas(decididas) {
  const { error } = await supabase.from('ciclo_cargas').insert({ archivos: [], lectura: {}, propuesta: { decididas } });
  if (error) throw new Error(`No se pudo guardar tu decisión: ${error.message}`);
}

/** Deja `promos` como settings.promos_ciclo. La base guarda una copia antes. */
export async function guardarPromos(promos) {
  const { error } = await supabase.rpc('aplicar_ciclo', paramsDeAplicar({ promosCiclo: promos }));
  if (error) throw new Error(`La base no cambió nada: ${error.message}`);
}

/** [{ titulo, sku, descripcion, imagenes }] de la tienda de la linea. */
export async function buscarCaja(linea, q) {
  const r = await pedirFuncion({ accion: 'buscar', linea, q });
  return (await r.json()).resultados || [];
}

export async function imagenDeTienda(url) {
  const r = await pedirFuncion({ accion: 'imagen', url });
  return r.blob();
}

/** Sube la foto a Storage (bucket "productos") y la pone como foto del perfume. */
export async function subirFoto(producto, blob) {
  const ext = blob.type === 'image/webp' ? 'webp' : blob.type === 'image/png' ? 'png' : 'jpg';
  const ruta = `ciclo/${producto.slug || producto.id}-${Date.now().toString(36)}.${ext}`;
  const { error } = await supabase.storage.from('productos').upload(ruta, blob, { cacheControl: '31536000', upsert: false, contentType: blob.type });
  if (error) throw new Error(`No se pudo subir la foto: ${error.message}`);
  const { data } = supabase.storage.from('productos').getPublicUrl(ruta);
  const { error: e2 } = await supabase.from('products').update({ imagen_url: data.publicUrl }).eq('id', producto.id);
  if (e2) throw new Error(`La foto se subió pero no se pudo poner en el perfume: ${e2.message}`);
  return data.publicUrl;
}

/** Pone como foto del perfume una que ya esta subida (la de ImageUpload). */
export async function ponerFoto(producto, url) {
  const { error } = await supabase.from('products').update({ imagen_url: url }).eq('id', producto.id);
  if (error) throw new Error(`No se pudo poner la foto: ${error.message}`);
}

/**
 * Cambia de una vez el precio de las minis (ver lib/minis.js). Usa la misma
 * funcion que el ciclo: todo o nada y copia del catalogo antes de tocar nada.
 */
export async function aplicarPreciosMinis(operaciones) {
  const { data, error } = await supabase.rpc('aplicar_ciclo', paramsDeAplicar({ operaciones }));
  if (error) throw new Error(`La base no cambió nada: ${error.message}`);
  return data;
}

/**
 * Registra la carga (que se leyo y que se propuso) y aplica. Todo o nada: si
 * la base rechaza una operacion, no cambia ninguna y devuelve el motivo.
 *   promosCiclo   el settings.promos_ciclo completo que queda (ver promosCicloResultantes), o null
 *   cambiosGrupo  [{ codigo, a, ... }]: presentaciones cuyo grupo_promo cambia
 * Las promos van en la MISMA llamada que el ciclo: la base copia products y
 * settings antes de tocar nada y, si un codigo no existe, frena todo.
 */
export async function aplicarCiclo({ archivos, lectura, propuesta, operaciones = [], nuevos = [], ciclo = null, promosCiclo = null, cambiosGrupo = [] }) {
  // Se arman los parametros ANTES de registrar la carga: si algo esta mal, no queda nada a medias.
  const params = paramsDeAplicar({ operaciones, nuevos, ciclo, promosCiclo, cambiosGrupo });
  const { data: carga, error: e1 } = await supabase
    .from('ciclo_cargas')
    .insert({ archivos, lectura, propuesta })
    .select('id')
    .single();
  if (e1) throw new Error(`No se pudo registrar la carga: ${e1.message}`);
  const { data, error } = await supabase.rpc('aplicar_ciclo', { ...params, p_carga: carga.id });
  if (error) throw new Error(`La base no aplicó nada: ${error.message}`);
  return data;
}
