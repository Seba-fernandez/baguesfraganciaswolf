// precios.js — la unica regla de "este precio se puede guardar" del panel.
//
// Por que existe: el editor y la tabla rapida guardaban cualquier numero. El
// 14/12/2026 un precio nuevo se escribio al lado del viejo sin borrarlo
// ("19199" + "21299") y la tienda mostro $ 1.919.921.299. La carga del ciclo ya
// estaba protegida por aplicar_ciclo(); los cambios a mano, no. Mismos topes
// que la base (migracion 0017). Sin JSX ni base: scripts/qa/precios.test.mjs
import { PRECIO_MIN, PRECIO_MAX, SALTO, aEntero } from '../../minis.js';

const pesos = (n) => `$ ${Number(n).toLocaleString('es-AR')}`;

/**
 * Revisa un precio escrito a mano contra el que estaba.
 * Devuelve { precio, error, salto }:
 *   error  no se puede guardar (texto para mostrar)
 *   salto  se puede, pero cambia mas de la mitad: pedir confirmacion (texto)
 */
export function revisarPrecio(texto, anterior = null) {
  const precio = aEntero(texto);
  if (precio == null) return { precio: null, error: 'Escribí el precio.', salto: null };
  if (precio < PRECIO_MIN || precio > PRECIO_MAX) {
    return { precio, error: `${pesos(precio)} no puede ser: tiene que estar entre ${pesos(PRECIO_MIN)} y ${pesos(PRECIO_MAX)}. ¿Quedó pegado el precio viejo?`, salto: null };
  }
  const antes = Number(anterior) || 0;
  // Si lo que habia ya era imposible, corregirlo no es un salto.
  const comparable = antes >= PRECIO_MIN && antes <= PRECIO_MAX;
  const salto = comparable && Math.abs(precio / antes - 1) > SALTO ? `pasa de ${pesos(antes)} a ${pesos(precio)}` : null;
  return { precio, error: null, salto };
}

/** La presentacion con el precio nuevo. Un tachado que ya no es mayor que el precio se saca. */
export function conPrecio(pres, precio) {
  const lista = Number(pres.precio_anterior) || 0;
  return { ...pres, precio, ...(lista && lista <= precio ? { precio_anterior: null } : {}) };
}
