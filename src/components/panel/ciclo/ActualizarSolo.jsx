import { useState } from 'react';
import { actualizarCatalogo, deshacerCatalogo } from '../../../lib/ciclo/aplicar/automatico.js';
import { pesos } from '../../../lib/format';
import s from '../panel.module.css';
import c from './Ciclo.module.css';

const plural = (n, uno, varios) => (n === 1 ? uno : varios);

/** Un toque: lee el catalogo, controla, sube y cuenta que hizo. No pregunta nada. */
export default function ActualizarSolo({ products, settings, alTerminar }) {
  const [paso, setPaso] = useState(null); // texto mientras trabaja
  const [r, setR] = useState(null);
  const [error, setError] = useState(null);
  const [volvio, setVolvio] = useState(false);

  async function correr(tarea) {
    setError(null);
    setPaso('Empezando');
    try { await tarea(); } catch (e) { setError(e.message); }
    setPaso(null);
  }
  const actualizar = (archivos = []) => correr(async () => {
    setR(null);
    setVolvio(false);
    const res = await actualizarCatalogo({ archivos, filas: products, ajustes: settings, alPaso: setPaso });
    setR(res);
    if (res.deshacer) await alTerminar();
  });
  const deshacer = () => correr(async () => {
    setPaso('Volviendo atrás');
    await deshacerCatalogo(r.deshacer);
    setR(null);
    setVolvio(true);
    await alTerminar();
  });

  return (
    <section className={c.paso} aria-labelledby="actualizar">
      <h3 id="actualizar" className={c.pasoTitulo}>Actualizar catálogo</h3>
      <p className={c.ayuda}>Leo el catálogo vigente, controlo los precios y actualizo la tienda. Lo que no se lea bien queda como está y te lo cuento al final.</p>
      <button type="button" className={`${s.btn} ${s.btnPrimary}`} disabled={Boolean(paso) || !products.length} onClick={() => actualizar()}>
        {paso ? 'Trabajando…' : 'Actualizar desde el catálogo online'}
      </button>
      <label className={c.subir} style={{ minHeight: 64, padding: 12 }}>
        <input type="file" accept="application/pdf,.pdf" multiple disabled={Boolean(paso) || !products.length}
          onChange={(e) => { const lista = [...e.target.files]; e.target.value = ''; if (lista.length) actualizar(lista); }} />
        <strong>Subir PDF y actualizar</strong>
        <small>El de Unlock, el de Bagués o los dos juntos.</small>
      </label>

      <div aria-live="polite" style={{ display: 'contents' }}>
        {paso && <p className={c.ayuda}>{paso}…</p>}
        {volvio && <p className={c.bien}>Listo, la tienda volvió a como estaba.</p>}
        {r && r.frenos.length > 0 && (
          <div className={c.bloqueo}>
            <p><b>No cambié nada.</b> Algo no cierra en el catálogo:</p>
            {r.frenos.map((x) => <p key={x}>{x}</p>)}
          </div>
        )}
        {r && r.alDia && !r.frenos.length && <p className={c.bien}>La tienda ya está al día con el {r.ciclo.nombre}.</p>}
        {r?.deshacer && (
          <>
            <p className={c.bien}>Tienda actualizada al {r.ciclo.nombre}.</p>
            <div className={c.resumen}>
              <div className={c.cifra}><b>{r.resumen.precios}</b><span>{plural(r.resumen.precios, 'precio', 'precios')}</span></div>
              <div className={c.cifra}><b>{r.resumen.salen}</b><span>{plural(r.resumen.salen, 'tamaño salió', 'tamaños salieron')}</span></div>
              <div className={c.cifra}><b>{r.resumen.vuelven}</b><span>{plural(r.resumen.vuelven, 'tamaño volvió', 'tamaños volvieron')}</span></div>
              <div className={c.cifra}><b>{r.resumen.nuevos}</b><span>{plural(r.resumen.nuevos, 'perfume nuevo', 'perfumes nuevos')}</span></div>
            </div>
            {(r.promos || []).map((p) => <p key={p.grupo} className={c.ayuda}>Promo cargada: <b>{p.titulo}</b>, el par a {pesos(p.precio_par)}.</p>)}
          </>
        )}
        {r && r.apartados.length > 0 && !r.frenos.length && (
          <details className={c.grupo}>
            <summary>No los toqué<span className={c.grupoCuenta}>{r.apartados.length}</span></summary>
            <ul className={c.filas}>
              {r.apartados.map((x) => (
                <li key={x.codigo} className={c.fila}>
                  <span className={c.filaNombre}>{x.nombre}</span>
                  <span className={c.filaDato}><span className={c.mono}>{x.codigo}</span> · {x.motivo}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
        {r && !r.frenos.length && r.avisos.map((a) => <p key={a} className={c.aviso}>{a}</p>)}
        {r?.deshacer && <button type="button" className={`${s.btn} ${s.btnGhost}`} disabled={Boolean(paso)} onClick={deshacer}>Deshacer esta actualización</button>}
      </div>
      {error && <p className={c.bloqueo} role="alert">No cambié nada: {error}</p>}
    </section>
  );
}
