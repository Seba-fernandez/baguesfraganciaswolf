import { useState } from 'react';
import { pesos } from '../../../lib/format';
import { revisarPrecio } from '../../../lib/ciclo/decidir/precios.js';
import { precioCadaUno } from '../../../lib/promos';
import { guardarPromos } from '../../../lib/ciclo/aplicar/servidor.js';
import s from '../panel.module.css';
import c from './Ciclo.module.css';

// El 2x1 de los Bagués de diseñador es la unica promo que la tienda sabe cobrar.
const GRUPO = 'disenador';
const DETALLE = 'Llevando dos pagás una. Combinalos como quieras.';

/** Las promos cargadas hoy: poner, cambiar o sacar el 2x1 sin depender del catalogo. */
export default function PromosActuales({ promos, alCambiar }) {
  const [titulo, setTitulo] = useState('2x1');
  const [precio, setPrecio] = useState('');
  const [porSacar, setPorSacar] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState(null);
  const lista = promos || [];
  const revision = precio ? revisarPrecio(precio) : null;

  async function guardar(nuevas) {
    setGuardando(true);
    setError(null);
    try {
      await guardarPromos(nuevas);
      await alCambiar();
      setPrecio('');
      setPorSacar(null);
    } catch (e) {
      setError(e.message);
    }
    setGuardando(false);
  }

  return (
    <details className={c.grupo} open={lista.length > 0}>
      <summary>Promo 2x1 en la tienda<span className={c.grupoCuenta}>{lista.length ? 'cargada' : 'ninguna'}</span></summary>
      <ul className={c.filas}>
        {lista.map((p) => (
          <li key={p.grupo} className={c.nuevo}>
            <span className={c.filaNombre}>{p.titulo || 'Promo'}: el par a {pesos(p.precio_par)} ({pesos(precioCadaUno(p.precio_par))} c/u)</span>
            <div className={c.modos}>
              {porSacar === p.grupo ? (
                <>
                  <button type="button" className={c.modo} disabled={guardando} onClick={() => setPorSacar(null)}>No, dejarla</button>
                  <button type="button" className={`${c.modo} ${c.modoOn}`} disabled={guardando} onClick={() => guardar(lista.filter((x) => x.grupo !== p.grupo))}>Sí, sacarla de la tienda</button>
                </>
              ) : <button type="button" className={c.modo} onClick={() => setPorSacar(p.grupo)}>Sacar la promo</button>}
            </div>
          </li>
        ))}
        <li className={c.nuevo}>
          <span className={c.filaDato}>Vale para todos los Bagués de diseñador de 50 ml. Los árabes quedan afuera.</span>
          <div className={c.campos}>
            <label>Nombre<input className={s.input} value={titulo} maxLength={40} onChange={(e) => setTitulo(e.target.value)} /></label>
            <label>Precio del par<input className={s.input} inputMode="numeric" placeholder="Ej: 30999" value={precio} onChange={(e) => setPrecio(e.target.value.replace(/\D/g, ''))} /></label>
          </div>
          {revision?.error && <span className={c.sospechoso}>{revision.error}</span>}
          <button type="button" className={`${s.btn} ${s.btnGhost}`} disabled={guardando || !titulo.trim() || !revision || Boolean(revision.error)}
            onClick={() => guardar([...lista.filter((x) => x.grupo !== GRUPO), { grupo: GRUPO, titulo: titulo.trim(), detalle: DETALLE, precio_par: revision.precio }])}>
            {guardando ? 'Guardando…' : lista.some((x) => x.grupo === GRUPO) ? 'Cambiar el 2x1' : 'Cargar el 2x1'}
          </button>
        </li>
      </ul>
      {error && <p className={c.bloqueo} role="alert">{error}</p>}
    </details>
  );
}
