// ============================================================================
// oferta.js — la oferta del ciclo cuando NO hay 2x1: el precio tachado que
// repite el catalogo en casi toda una linea (ciclo 13/26: Bagués de 50 ml,
// $ 31.499 -> $ 22.999 c/u).
//
// Sale de los datos, nunca de un numero escrito a mano: se busca el par
// (precio de lista, precio del ciclo) que mas se repite entre los tamaños
// activos de la linea. Si se repite menos de MINIMO_PARA_OFERTA veces no es
// "la oferta del ciclo", es un precio suelto, y el hero no la anuncia.
//
// El porcentaje se redondea para ABAJO: 26,98 % se anuncia como 26 %. Un
// descuento anunciado nunca puede ser mayor que el real.
//
// Funcion pura: se prueba con node scripts/qa/oferta.test.mjs
// ============================================================================

export const MINIMO_PARA_OFERTA = 5;

/**
 * { antes, ahora, ahorro, porcentaje, cantidad } o null.
 * `products`: las filas de la tienda (con `presentaciones`).
 */
export function ofertaDelCiclo(products, linea = 'bagues') {
  const cuenta = new Map();
  for (const pr of products || []) {
    if (!pr || pr.activo === false) continue;
    for (const p of pr.presentaciones || []) {
      if (!p || p.activo === false || p.linea !== linea) continue;
      const ahora = Number(p.precio);
      const antes = Number(p.precio_anterior);
      if (!(ahora > 0) || !(antes > ahora)) continue;
      const clave = `${antes}|${ahora}`;
      cuenta.set(clave, (cuenta.get(clave) || 0) + 1);
    }
  }
  let mejor = null;
  for (const [clave, n] of cuenta) {
    if (!mejor || n > mejor.n) mejor = { clave, n };
  }
  if (!mejor || mejor.n < MINIMO_PARA_OFERTA) return null;
  const [antes, ahora] = mejor.clave.split('|').map(Number);
  return {
    antes,
    ahora,
    ahorro: antes - ahora,
    porcentaje: Math.floor((1 - ahora / antes) * 100),
    cantidad: mejor.n,
  };
}
