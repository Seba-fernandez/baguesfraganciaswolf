// node scripts/qa/tabla13.test.mjs — la tabla del ciclo 13/26 se lee entera.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { leerTabla } from '../../src/lib/ciclo/leer/leerTabla.js';
import { problemaDeLeido } from '../../src/lib/ciclo/decidir/comparar.js';

const t = leerTabla(fs.readFileSync(new URL('../../src/data/ciclos/C1326.csv', import.meta.url), 'utf8'));
assert.deepEqual(t.ciclo, { nombre: 'Ciclo 13/26', hasta: '2027-01-08' });
assert.equal(t.ignoradas.length, 0);
assert.equal(t.unlock.length, 69);
assert.equal(t.bagues.length, 86);
for (const linea of ['unlock', 'bagues']) {
  for (const p of t[linea]) assert.equal(problemaDeLeido(p, linea), null, `${p.codigo}: ${problemaDeLeido(p, linea)}`);
}
// Un precio unico del catalogo no conserva el tachado viejo (Scandal Intense 80 ml).
const intense = t.unlock.find((p) => p.codigo === '20281070');
assert.equal(intense.precio, 57399);
assert.equal(intense.precio_anterior, null);
assert.ok(!intense.conservarAnterior);
console.log('tabla 13/26: ok');
