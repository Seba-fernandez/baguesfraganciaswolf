// diferencias.mjs — que precios de la tienda no coinciden con los de las
// proveedoras. Pura: la usa precios.mjs y se prueba en scripts/qa/proceso.test.mjs.
//   Bagués  por CODIGO, contra el visor del ciclo (exacto).
//   Unlock  su tienda no publica el codigo y tapa letras con "*" ("CHL*E"): se
//           empareja por nombre tapado y ml. Lo que no empareja con UNO solo, no se informa.
import { leerVisor } from '../../src/lib/ciclo/leerVisor.js';

const plano = (t) => String(t || '').toUpperCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/[^A-Z0-9*]+/g, ' ').trim();
const nombreTapado = (t) => plano(t).replace(/\b(MINI|UNLOCK|\d+ ?ML)\b/g, '').replace(/\s+/g, ' ').trim();
// "*" es cualquier letra; el resto ya son solo A-Z, 0-9 y espacios (nada que escapar).
const patron = (t) => new RegExp(`^${nombreTapado(t).replace(/\*/g, '.')}$`);

// Precios que Sebas miro en el catalogo y que la web de Unlock muestra distinto: manda
// el catalogo. Valen solo para ese ciclo y mientras la tienda tenga ese mismo precio.
export const CONFIRMADOS = {
  C1326: { 20281031: 29199, 20282016: 42999 },
};

export function diferencias(filas, visor, tiendaUnlock, confirmados = {}) {
  const activos = [];
  const todos = new Set();
  for (const f of filas) for (const p of f.presentaciones || []) {
    if (!p?.codigo) continue;
    todos.add(String(p.codigo));
    if (f.activo !== false && p.activo !== false) activos.push({ f, p, codigo: String(p.codigo) });
  }
  const precios = [];
  const anotar = (x, proveedora) => {
    if (Number(x.p.precio) !== proveedora && confirmados[x.codigo] !== Number(x.p.precio)) precios.push({ codigo: x.codigo, nombre: x.f.nombre, ml: x.p.ml, tienda: Number(x.p.precio), proveedora });
  };

  const bagues = visor ? leerVisor(visor) : [];
  const porCodigo = new Map(bagues.map((p) => [p.codigo, p]));
  for (const x of activos) {
    const p = porCodigo.get(x.codigo);
    if (p?.precio) anotar(x, p.precio);
  }

  const ofertas = tiendaUnlock.flatMap((prod) => (prod.variants || []).map((v) => ({
    re: patron(prod.title),
    ml: Number(`${v.title} ${prod.title}`.match(/(\d+)\s?ML/i)?.[1]) || null,
    precio: Math.round(Number(v.price)),
  }))).filter((o) => o.ml && o.precio);
  for (const x of activos.filter((a) => a.codigo.startsWith('2028'))) {
    const nombres = [plano(x.f.inspirado_en), plano(x.f.nombre)];
    const iguales = ofertas.filter((o) => o.ml === Number(x.p.ml) && nombres.some((n) => o.re.test(n)));
    if (iguales.length === 1) anotar(x, iguales[0].precio);
  }

  const nuevos = bagues.filter((p) => !todos.has(p.codigo)).map((p) => ({ codigo: p.codigo, nombre: p.titulo, precio: p.precio }));
  return { precios, nuevos };
}
