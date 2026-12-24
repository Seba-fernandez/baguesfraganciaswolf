// leerPaginas.js — lo que solo se ve en la IMAGEN de las paginas del catalogo
// online (OCR de scripts/bot/leer_paginas.py): el tachado, un 2x1 y si el precio
// impreso contradice al dato. Nunca pisa un precio: completa o hace dudar.
import { leerUnlock } from './leerUnlock.js';

const PRECIO = /\$?\s?(\d{2,3})[.,](\d{3})(?!\d)/g;
const preciosDe = (pagina) => pagina.items
  .filter((i) => !/IMPUESTO/i.test(i.s))
  .flatMap((i) => [...i.s.matchAll(PRECIO)].map((m) => Number(m[1] + m[2])));

/** El OCR confunde "$" con "S" o lo pierde: se lo devuelve para que lo entienda leerUnlock. */
const conPesos = (pagina) => ({ ...pagina, items: pagina.items.map((i) => ({ ...i, s: i.s.trim().replace(/^[S$]?\s?(\d{2,3})[.,](\d{3})$/, '$$$1.$2') })) });

/**
 * Unlock: a lo leido del visor le suma el tachado impreso. Si el precio impreso
 * es otro, agrega `duda`: el catalogo se contradice y lo decide Sebas.
 */
export function completarUnlock(leidos, paginas) {
  const impresos = new Map(leerUnlock(paginas.map(conPesos)).map((p) => [p.codigo, p]));
  return leidos.map((p) => {
    const i = impresos.get(p.codigo);
    if (!i?.precio || !p.precio) return p;
    if (i.precio === p.precio) {
      if (!(i.precio_anterior > p.precio)) return { ...p, confirmado: true }; // el tachado puede no haberse leido
      const { sinTachado: _ya, ...resto } = p;
      return { ...resto, precio_anterior: i.precio_anterior, confirmado: true };
    }
    // Con los DOS precios a la vista y ninguno igual al dato. Si solo se leyo el tachado, no es una contradiccion.
    if (i.precio_anterior && i.precio_anterior !== p.precio) return { ...p, precio_anterior: i.precio_anterior > p.precio ? i.precio_anterior : p.precio_anterior, sinTachado: false, duda: { precio: i.precio, de: 'la página impresa' } };
    return p;
  });
}

/** Bagués: { [precio]: tachado }. Hay un precio por pagina; gana el tachado que mas paginas repiten. */
export function tachadosImpresos(productos, paginas) {
  const votos = new Map();
  for (const pagina of paginas) {
    const vistos = new Set(preciosDe(pagina));
    const suyos = new Set(productos.filter((p) => p.pagina === pagina.n && p.precio && vistos.has(p.precio)).map((p) => p.precio));
    if (suyos.size !== 1) continue;
    const [precio] = suyos;
    const mayores = [...vistos].filter((v) => v > precio && v < precio * 2.5);
    if (mayores.length !== 1) continue;
    const v = votos.get(precio) || new Map();
    v.set(mayores[0], (v.get(mayores[0]) || 0) + 1);
    votos.set(precio, v);
  }
  return Object.fromEntries([...votos].map(([precio, v]) => [precio, String([...v].sort((a, b) => b[1] - a[1])[0][0])]));
}

const MESES = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'];
/** El cierre que dice la tapa ("CICLO 13/26", "14 DIC - 08 ENE") -> "2027-01-08". null si no se lee. */
export function cierreImpreso(paginas, ciclo) {
  const t = paginas.flatMap((p) => p.items.map((i) => i.s)).join(' ').toUpperCase();
  const c = t.match(/CICLO\s*(\d{1,2})\s*\/\s*(\d{2})/);
  if (!c || `C${c[1].padStart(2, '0')}${c[2]}` !== ciclo) return null;
  const r = t.match(/(\d{1,2})\s*([A-Z]{3})\s*[-–]\s*(\d{1,2})\s*([A-Z]{3})/);
  const de = MESES.indexOf(r?.[2]);
  const a = MESES.indexOf(r?.[4]);
  if (de < 0 || a < 0 || Number(r[3]) < 1 || Number(r[3]) > 31) return null;
  return `${2000 + Number(c[2]) + (a < de ? 1 : 0)}-${String(a + 1).padStart(2, '0')}-${r[3].padStart(2, '0')}`;
}

/** Paginas con perfumes que muestran una promo de cantidad ("2x1", "llevá 2"). */
export function paginasConPromo(productos, paginas) {
  const conPerfume = new Set(productos.map((p) => p.pagina));
  return paginas.filter((p) => conPerfume.has(p.n) && p.items.some((i) => /(?<![\dA-Za-z])2\s?[xX×]\s?1(?!\d)|LLEV[AÁ](NDO)?\s?[23]\b/i.test(i.s))).map((p) => p.n);
}
