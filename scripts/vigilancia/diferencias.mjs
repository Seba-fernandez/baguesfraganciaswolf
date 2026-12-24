// diferencias.mjs — que precios de la tienda no coinciden con los catalogos
// online de las proveedoras, por CODIGO. Pura: la usa precios.mjs y se prueba en
// scripts/qa/proceso.test.mjs.

/** `catalogos`: las listas de leerCatalogoVisor() (las que no se pudieron leer, null). */
export function diferencias(filas, catalogos) {
  const activos = [];
  const todos = new Set();
  for (const f of filas) for (const p of f.presentaciones || []) {
    if (!p?.codigo) continue;
    todos.add(String(p.codigo));
    if (f.activo !== false && p.activo !== false) activos.push({ f, p, codigo: String(p.codigo) });
  }
  const publicados = new Map(catalogos.flatMap((c) => c || []).map((p) => [p.codigo, p]));
  const precios = activos
    .filter((x) => publicados.get(x.codigo)?.precio && publicados.get(x.codigo).precio !== Number(x.p.precio))
    .map((x) => ({ codigo: x.codigo, nombre: x.f.nombre, ml: x.p.ml, tienda: Number(x.p.precio), proveedora: publicados.get(x.codigo).precio }));
  const nuevos = [...publicados.values()].filter((p) => !todos.has(p.codigo)).map((p) => ({ codigo: p.codigo, nombre: p.nombre, precio: p.precio }));
  return { precios, nuevos };
}
