import { useState } from 'react';
import Toggle from '../ui/Toggle';
import { revisarPrecio, conPrecio } from '../../lib/ciclo/decidir/precios.js';
import s from './panel.module.css';

/**
 * Carga rápida del catálogo mensual: precio y disponibilidad de cada
 * presentación, editable en línea, sin abrir el sheet de cada producto.
 * Pensada para cuando solo cambian precios/disponibilidad (el caso común).
 */
export default function ProductosTabla({ products, onUpdate, onOpen }) {
  const [editValues, setEditValues] = useState({}); // clave -> string en edición

  const [errores, setErrores] = useState({}); // misma clave -> por que no se guardo

  // La clave es el lugar del tamaño en el perfume, no los ml: un perfume puede
  // tener dos tamaños iguales (uno por linea) y se cambiaban los dos.
  const keyOf = (id, i) => `${id}:${i}`;
  const sin = (k) => (v) => { const c = { ...v }; delete c[k]; return c; };

  function guardarPrecio(producto, i) {
    const k = keyOf(producto.id, i);
    const raw = editValues[k];
    if (raw === undefined) return;
    const pres = producto.presentaciones[i];
    setErrores(sin(k));
    if (raw === String(pres.precio ?? '')) { setEditValues(sin(k)); return; }
    const r = revisarPrecio(raw, pres.precio);
    if (r.error) { setErrores((e) => ({ ...e, [k]: r.error })); return; }
    if (r.salto && !confirm(`${producto.nombre} ${pres.ml} ml ${r.salto}. ¿Está bien?`)) { setEditValues(sin(k)); return; }
    onUpdate(producto.id, { presentaciones: producto.presentaciones.map((p, j) => (j === i ? conPrecio(p, r.precio) : p)) });
    setEditValues(sin(k));
  }

  function toggleDisponible(producto, i) {
    onUpdate(producto.id, { presentaciones: producto.presentaciones.map((p, j) => (j === i ? { ...p, activo: p.activo === false } : p)) });
  }

  return (
    <div className={s.tableWrap}>
      <table className={s.table}>
        <thead>
          <tr>
            <th>Perfume</th>
            <th>Presentaciones · precio</th>
            <th>En catálogo</th>
          </tr>
        </thead>
        <tbody>
          {products.map((p) => (
            <tr key={p.id} style={{ opacity: p.activo ? 1 : 0.5 }}>
              <td><button type="button" className={s.tableName} onClick={() => onOpen(p)}>{p.nombre}</button></td>
              <td>
                <div className={s.tablePresCell}>
                  {(p.presentaciones || []).map((pres, i) => {
                    const k = keyOf(p.id, i);
                    const valor = editValues[k] ?? String(pres.precio ?? '');
                    return (
                      <div key={pres.codigo || i} className={s.tablePresOne} style={{ opacity: pres.activo === false ? 0.45 : 1 }}>
                        <span className={s.tableMl}>{pres.ml}ml</span>
                        <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                          <input
                            className={s.tablePriceInput}
                            inputMode="numeric"
                            value={valor}
                            onChange={(e) => setEditValues((v) => ({ ...v, [k]: e.target.value.replace(/\D/g, '') }))}
                            onFocus={(e) => e.target.select()}
                            aria-label={`Precio de ${p.nombre} ${pres.ml} ml`}
                            aria-invalid={errores[k] ? 'true' : undefined}
                            onBlur={() => guardarPrecio(p, i)}
                            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                          />
                          <button
                            type="button"
                            title={pres.activo === false ? 'Reactivar tamaño' : 'Pausar tamaño'}
                            onClick={() => toggleDisponible(p, i)}
                            style={{ fontSize: 14, lineHeight: 1, padding: 4 }}
                          >
                            {pres.activo === false ? '⏸' : '✓'}
                          </button>
                        </div>
                        {errores[k] && <span role="alert" style={{ color: 'var(--danger)', fontSize: 11.5, maxWidth: 180 }}>{errores[k]}</span>}
                      </div>
                    );
                  })}
                  {!p.presentaciones?.length && <span className={s.cardMeta}>Sin presentaciones</span>}
                </div>
              </td>
              <td>
                <Toggle
                  checked={p.activo}
                  onChange={(v) => onUpdate(p.id, { activo: v })}
                  label={`${p.activo ? 'Pausar' : 'Activar'} ${p.nombre}`}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
