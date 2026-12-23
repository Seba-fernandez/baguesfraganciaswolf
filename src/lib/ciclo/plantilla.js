// plantilla.js — el catalogo de hoy como planilla, para editarlo sin escanear.
//
// Se baja, se abre en Excel o Google Sheets, se cambian precios, se pone "no"
// en `activo` para sacar un tamaño o se agrega una fila con un codigo nuevo, y
// se vuelve a subir en "Cargar ciclo nuevo": la lee leerTabla.js y pasa por la
// misma revision que un PDF. Punto y coma y BOM: asi Excel en castellano la
// abre en columnas y con tildes.
const COLUMNAS = ['linea', 'codigo', 'titulo', 'ml', 'precio', 'precio_anterior', 'estado', 'activo', 'nota'];

// Un texto que empieza con = + - @ Excel lo ejecuta como formula: va con apostrofo.
const celda = (v) => {
  let t = String(v ?? '');
  if (/^[=+\-@\t]/.test(t)) t = `'${t}`;
  return /[;"\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
};

export function armarPlantilla(filas, { ciclo_nombre: nombre, ciclo_hasta: hasta } = {}) {
  const renglones = [];
  for (const f of filas) {
    for (const p of f.presentaciones || []) {
      if (!p?.codigo) continue;
      const linea = p.linea || (String(p.codigo).startsWith('2028') ? 'unlock' : 'bagues');
      const activo = p.activo !== false;
      // Un perfume pausado entero desde el panel sigue pausado: se avisa en `nota` (la lectura la ignora).
      renglones.push({ linea, activo, orden: `${linea}|${f.nombre}`, datos: [linea, p.codigo, f.nombre, p.ml, p.precio, p.precio_anterior, 'leido', activo ? 'si' : 'no', f.activo === false ? 'perfume pausado en el panel' : ''] });
    }
  }
  renglones.sort((a, b) => a.orden.localeCompare(b.orden, 'es'));
  const cabeza = [nombre && `# ciclo=${nombre}`, hasta && `# hasta=${hasta}`, COLUMNAS.join(';')].filter(Boolean);
  return `\uFEFF${[...cabeza, ...renglones.map((r) => r.datos.map(celda).join(';'))].join('\r\n')}\r\n`;
}
