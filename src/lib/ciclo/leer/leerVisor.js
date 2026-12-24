// leerVisor.js — de lo que contesta el visor de Bagues (ver
// supabase/functions/tiendas/visor.js) a lo que espera compararCiclo().
//
// El visor da el precio del ciclo pero NO el tachado: ese solo esta en la
// imagen. Como Bagues usa un precio por bloque (13/26: 22.999, 24.999 y
// 15.999), se pide UNA vez por precio y vale para todos los de ese precio.
// Sin ese dato el perfume queda sin tachado: nunca se arrastra uno viejo.

/** "Arizona eau de parfum / 50 ml" -> "Arizona". */
export function cajaDelVisor(nombre) {
  return String(nombre || '')
    .replace(/\/?\s*\d{2,3}\s?ml\b/gi, ' ')
    .replace(/eau de (?:parfum|toilette)/gi, ' ')
    .replace(/\b(?:femenino|masculino)\b/gi, ' ')
    .replace(/[/\s]+/g, ' ').trim();
}

/** [{ precio, cantidad }] de mas a menos repetido: los bloques del catalogo. */
export function bloquesDePrecio(productos) {
  const cuenta = new Map();
  // Cada codigo una vez: el visor repite los que salen en dos paginas.
  for (const p of new Map(productos.map((x) => [x.codigo, x])).values()) if (p.precio) cuenta.set(p.precio, (cuenta.get(p.precio) || 0) + 1);
  return [...cuenta].map(([precio, cantidad]) => ({ precio, cantidad })).sort((a, b) => b.cantidad - a.cantidad);
}

/** `listas`: { [precio]: precioDeLista }. Una lista que no es mayor que el precio no se usa. */
export function leerVisor(productos, listas = {}) {
  const vistos = new Map();
  for (const p of productos) {
    const previo = vistos.get(p.codigo);
    if (previo) {
      // El mismo codigo en dos paginas con precios distintos: no se elige uno, se pregunta.
      if (previo.precio !== p.precio) previo.precio = null;
      continue;
    }
    vistos.set(p.codigo, { ...p });
  }
  return [...vistos.values()].map((p) => {
    const lista = Number(listas[p.precio]) || 0;
    return {
      codigo: p.codigo,
      ml: Number(p.nombre.match(/(\d{2,3})\s?ml/i)?.[1]) || 50,
      precio: p.precio,
      precio_anterior: p.precio && lista > p.precio ? lista : null,
      titulo: cajaDelVisor(p.nombre),
      pagina: p.pagina || undefined,
      avisos: [],
      origen: 'visor',
    };
  });
}

/** "Ciclo 13/26" -> "C1326". null si no tiene esa forma. */
export function codigoDeCiclo(nombre) {
  const m = String(nombre || '').match(/(\d{1,2})\s*\/\s*(\d{2})\b/);
  return m ? `C${m[1].padStart(2, '0')}${m[2]}` : null;
}

/** El que sigue: C1326 -> [C1426, C0127] (el año puede cerrar en 13 o seguir). */
export function ciclosSiguientes(codigo) {
  const m = String(codigo || '').match(/^C(\d{2})(\d{2})$/);
  if (!m) return [];
  const n = Number(m[1]);
  const otro = `C01${String(Number(m[2]) + 1).padStart(2, '0')}`;
  const sigue = `C${String(n + 1).padStart(2, '0')}${m[2]}`;
  return n >= 12 ? [sigue, otro] : [sigue];
}
