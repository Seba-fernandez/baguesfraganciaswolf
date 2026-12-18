// node scripts/qa/oferta.test.mjs — la oferta del ciclo que anuncia el hero.
import assert from 'node:assert/strict';
import { ofertaDelCiclo, MINIMO_PARA_OFERTA } from '../../src/lib/oferta.js';

const pres = (precio, precio_anterior, extra = {}) => ({ ml: 50, linea: 'bagues', codigo: '10282038', precio, precio_anterior, activo: true, ...extra });
const fila = (...presentaciones) => ({ activo: true, presentaciones });

// Ciclo 13/26: 75 de diseñador a 31.499 -> 22.999, 9 árabes a 34.199 -> 24.999, 2 lanzamientos a 15.999.
const c13 = [
  ...Array.from({ length: 75 }, () => fila(pres(22999, 31499))),
  ...Array.from({ length: 9 }, () => fila(pres(24999, 34199))),
  fila(pres(15999, 31499)), fila(pres(15999, 31499)),
  fila({ ml: 100, linea: 'unlock', codigo: '20282030', precio: 36299, precio_anterior: 55799, activo: true }),
];
const o = ofertaDelCiclo(c13);
assert.deepEqual(o, { antes: 31499, ahora: 22999, ahorro: 8500, porcentaje: 26, cantidad: 75 });

// 26,98 % se anuncia como 26, nunca como 27: el anuncio no puede superar al descuento real.
assert.equal(o.porcentaje, 26);

// Sin precio de lista no hay oferta (ciclo 12/26: 30.999 sin tachado).
assert.equal(ofertaDelCiclo(Array.from({ length: 80 }, () => fila(pres(30999, null)))), null);

// Pocos tachados sueltos no son "la oferta del ciclo".
assert.equal(ofertaDelCiclo(Array.from({ length: MINIMO_PARA_OFERTA - 1 }, () => fila(pres(22999, 31499)))), null);

// Lo inactivo no cuenta: ni el tamaño ni la fila.
const apagados = [
  ...Array.from({ length: 10 }, () => fila(pres(22999, 31499, { activo: false }))),
  ...Array.from({ length: 10 }, () => ({ activo: false, presentaciones: [pres(22999, 31499)] })),
];
assert.equal(ofertaDelCiclo(apagados), null);

// Un "tachado" menor que el precio es un error de carga: no se anuncia.
assert.equal(ofertaDelCiclo(Array.from({ length: 10 }, () => fila(pres(31499, 22999)))), null);

// Datos que todavia no llegaron.
assert.equal(ofertaDelCiclo(undefined), null);
assert.equal(ofertaDelCiclo([null, { presentaciones: null }]), null);

console.log('oferta: ok');
