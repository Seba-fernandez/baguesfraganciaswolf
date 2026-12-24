import { useEffect, useState } from 'react';
import { traerPendientes } from '../../../lib/ciclo/aplicar/servidor.js';
import { actualizarCatalogo, deshacerCatalogo, guardarDecisiones } from '../../../lib/ciclo/aplicar/automatico.js';
import { pesos } from '../../../lib/format';
import s from '../panel.module.css';
import Dudas from './Dudas';
import c from './Ciclo.module.css';
import d from './Dudas.module.css';

const plural = (n, uno, varios) => (n === 1 ? uno : varios);

const GRUPOS = [['bajan', 'Bajaron'], ['suben', 'Subieron'], ['nuevos', 'Nuevos'], ['vuelven', 'Volvieron al ciclo'], ['salen', 'Salieron del ciclo']];

/** Un toque: lee el catalogo, sube lo seguro y trae las dudas para decidir. */
export default function ActualizarSolo({ products, settings, alTerminar }) {
  const [paso, setPaso] = useState(null); // texto mientras trabaja
  const [r, setR] = useState(null);
  const [error, setError] = useState(null);
  const [volvio, setVolvio] = useState(false);

  // Al abrir: lo que el bot dejo para decidir, sin tener que tocar nada.
  useEffect(() => {
    let vigente = true;
    traerPendientes().then((guardadas) => {
      if (vigente && guardadas.length) setR((a) => a || { guardadas: true, frenos: [], alDia: true, pendientes: guardadas, avisos: [], promos: null });
    }).catch(() => { /* sin esto la pantalla anda igual: el boton las vuelve a encontrar */ });
    return () => { vigente = false; };
  }, []);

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

  const decidir = (listas, valores) => correr(async () => {
    setPaso('Guardando');
    await guardarDecisiones(listas, Object.fromEntries(listas.map((x) => [x.id, valores[x.id]])), products);
    const hechas = new Set(listas.map((x) => x.id));
    // Con decisiones guardadas encima, "deshacer" ya no volveria a un estado que haya existido.
    setR((a) => ({ ...a, deshacer: null, decididas: (a.decididas || 0) + listas.length, actualizado: Boolean(a.actualizado || a.deshacer), pendientes: a.pendientes.filter((x) => !hechas.has(x.id)) }));
    await alTerminar();
  });
  const bien = r && !r.frenos.length;

  return (
    <section className={c.paso} aria-labelledby="actualizar">
      <h3 id="actualizar" className={c.pasoTitulo}>Actualizar catálogo</h3>
      <p className={c.ayuda}>Un bot lo revisa todos los días a la mañana. Si no querés esperar, tocá el botón. Lo que tenga dudas te lo muestro acá para que decidas.</p>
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
        {r && r.alDia && !r.guardadas && !r.frenos.length && <p className={c.bien}>La tienda ya está al día con el {r.ciclo.nombre}.</p>}
        {bien && !r.alDia && (
          <>
            {(r.deshacer || r.actualizado) && <p className={c.bien}>Tienda actualizada al {r.ciclo.nombre}.</p>}
            <div className={c.resumen}>
              <div className={c.cifra}><b>{r.resumen.precios}</b><span>{plural(r.resumen.precios, 'precio cambió', 'precios cambiaron')}</span></div>
              <div className={c.cifra}><b>{r.resumen.nuevos}</b><span>{plural(r.resumen.nuevos, 'nuevo', 'nuevos')}</span></div>
              <div className={c.cifra}><b>{r.resumen.vuelven}</b><span>{plural(r.resumen.vuelven, 'volvió', 'volvieron')}</span></div>
              <div className={c.cifra}><b>{r.resumen.salen}</b><span>{plural(r.resumen.salen, 'salió', 'salieron')}</span></div>
            </div>
          </>
        )}
        {r?.decididas > 0 && !r.pendientes.length && <p className={c.bien}>Listo, no queda nada por decidir.</p>}
      </div>

      {bien && r.pendientes.length > 0 && <Dudas pendientes={r.pendientes} productos={products} guardando={Boolean(paso)} alGuardar={decidir} />}

      {bien && !r.alDia && GRUPOS.map(([id, titulo]) => r.detalle[id].length > 0 && (
        <details key={id} className={c.grupo}>
          <summary>{titulo}<span className={c.grupoCuenta}>{r.detalle[id].length}</span></summary>
          <ul className={d.cambios}>
            {r.detalle[id].map((x) => (
              <li key={x.codigo}>
                <span>{x.nombre} <small>{x.ml} ml</small></span>
                {x.despues && <b>{x.antes ? <s>{pesos(x.antes)}</s> : null}{pesos(x.despues)}</b>}
              </li>
            ))}
          </ul>
        </details>
      ))}
      {bien && (r.avisos.length > 0 || (r.promos || []).length > 0) && (
        <details className={c.grupo} open>
          <summary>Para saber</summary>
          <ul className={d.saber} style={{ padding: '0 14px 14px 32px' }}>
            {(r.promos || []).map((p) => <li key={p.grupo}>Promo cargada: {p.titulo}, el par a {pesos(p.precio_par)}.</li>)}
            {r.avisos.map((a) => <li key={a}>{a}</li>)}
          </ul>
        </details>
      )}
      {r?.deshacer && <button type="button" className={`${s.btn} ${s.btnGhost}`} disabled={Boolean(paso)} onClick={deshacer}>Deshacer esta actualización</button>}
      {error && <p className={c.bloqueo} role="alert">No se guardó nada: {error}</p>}
    </section>
  );
}
