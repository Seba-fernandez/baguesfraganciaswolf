import { useState } from 'react';
import { pesos } from '../../../lib/format';
import { GENEROS } from '../../../lib/ciclo/decidir/panel.js';
import s from '../panel.module.css';
import d from './Dudas.module.css';

const LINEA = { unlock: 'Unlock', bagues: 'Bagués' };
const GRUPOS = [
  ['precio', 'Precios', 'Mientras no elijas, siguen con el precio de hoy.'],
  ['nuevo', 'Perfumes nuevos', 'Todavía no están en la tienda.'],
  ['tachado', 'Precios tachados', 'El precio de venta ya está bien. Solo falta el de antes.'],
];
const PARA = { femenino: 'Ella', masculino: 'Él', unisex: 'Unisex' };
const cifras = (t) => t.replace(/\D/g, '');

function Opcion({ nombre, marcada, alElegir, precio, lista, children }) {
  return (
    <label className={`${d.opcion} ${marcada ? d.elegida : ''}`}>
      <input type="radio" name={nombre} checked={marcada} onChange={alElegir} />
      <span className={d.precio}>{precio}{lista ? <s>{lista}</s> : null}</span>
      <span className={d.fuente}>{children}</span>
    </label>
  );
}

function Precio({ x, valor, cambiar }) {
  const elegido = valor?.precio;
  const dejar = valor?.dejar;
  return (
    <div className={d.opciones} role="radiogroup" aria-label={`Precio de ${x.nombre}`}>
      {x.opciones.map((o) => (
        <Opcion key={o.precio} nombre={x.id} marcada={!valor?.otro && !dejar && elegido === o.precio}
          alElegir={() => cambiar({ precio: o.precio, lista: o.lista })} precio={pesos(o.precio)} lista={o.lista > o.precio ? pesos(o.lista) : null}>
          Según {o.de}{x.actual?.precio === o.precio && <b> (el de hoy)</b>}
        </Opcion>
      ))}
      {x.actual && !x.opciones.some((o) => o.precio === x.actual.precio) && (
        <Opcion nombre={x.id} marcada={Boolean(dejar)} alElegir={() => cambiar({ dejar: true })} precio={pesos(x.actual.precio)}>
          {x.actual.activo ? 'Dejar el de hoy' : 'Dejarlo pausado'}
        </Opcion>
      )}
      <label className={`${d.opcion} ${valor?.otro ? d.elegida : ''}`}>
        <input type="radio" name={x.id} checked={Boolean(valor?.otro)} onChange={() => cambiar({ otro: true, precio: null })} aria-label="Otro precio" />
        <input className={`${s.input} ${d.otro}`} inputMode="numeric" placeholder="Otro precio" aria-label={`Otro precio para ${x.nombre}`}
          value={valor?.otro ? valor.precio ?? '' : ''} onChange={(e) => cambiar({ otro: true, precio: cifras(e.target.value) ? Number(cifras(e.target.value)) : null })} />
      </label>
    </div>
  );
}

function Nuevo({ x, valor, cambiar, productos }) {
  const modo = valor?.crear ? 'crear' : valor && 'sumarA' in valor ? 'sumar' : valor?.dejar ? 'dejar' : null;
  const crear = (parche) => cambiar({ ...valor, crear: { nombre: '', genero: 'unisex', ...valor?.crear, ...parche } });
  return (
    <>
      <div className={d.modos} role="group" aria-label={`Qué hacer con ${x.nombre}`}>
        {[['sumar', 'Ya lo tengo en otro tamaño', { sumarA: '' }], ['crear', 'Es un perfume nuevo', { crear: { nombre: '', genero: 'unisex' } }], ['dejar', 'No lo vendo', { dejar: true }]].map(([id, texto, v]) => (
          <button key={id} type="button" className={`${d.modo} ${modo === id ? d.modoOn : ''}`} aria-pressed={modo === id} onClick={() => cambiar(v)}>{texto}</button>
        ))}
      </div>
      {modo === 'sumar' && (
        <label className={d.campo}>¿Cuál es?
          <select className={s.input} value={valor.sumarA} onChange={(e) => cambiar({ ...valor, sumarA: e.target.value })}>
            <option value="">Elegí el perfume</option>
            {productos.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
          </select>
        </label>
      )}
      {modo === 'crear' && (
        <div className={d.dos}>
          <label className={d.campo}>Nombre completo<input className={s.input} value={valor.crear.nombre} maxLength={80} placeholder="Ej: Tom Ford Black Orchid" onChange={(e) => crear({ nombre: e.target.value })} /></label>
          <label className={d.campo}>Para
            <select className={s.input} value={valor.crear.genero} onChange={(e) => crear({ genero: e.target.value })}>{GENEROS.map((g) => <option key={g} value={g}>{PARA[g]}</option>)}</select>
          </label>
        </div>
      )}
      {(modo === 'sumar' || modo === 'crear') && !x.leido?.precio && (
        <label className={d.campo}>Precio<input className={s.input} inputMode="numeric" value={valor.precio ?? ''} onChange={(e) => cambiar({ ...valor, precio: Number(cifras(e.target.value)) || null })} /></label>
      )}
    </>
  );
}

function Tachado({ x, valor, cambiar }) {
  return (
    <label className={d.campo}>Precio tachado en el catálogo
      <input className={s.input} inputMode="numeric" placeholder={x.sugerida ? `Hoy ${pesos(x.sugerida)}` : 'Sin tachado'} value={valor?.lista ?? ''}
        onChange={(e) => cambiar(cifras(e.target.value) ? { lista: Number(cifras(e.target.value)) } : null)} />
    </label>
  );
}

/** true si la decision esta completa como para guardarla. */
const lista = (v) => Boolean(v && (v.dejar || v.precio || v.lista || v.sumarA || v.crear?.nombre?.trim()));

/**
 * La bandeja: lo que el catalogo no deja seguro. Un renglon por perfume, con las
 * opciones y de donde sale cada una. Se puede guardar de a una o todas juntas.
 */
export default function Dudas({ pendientes, productos, guardando, alGuardar }) {
  const [valores, setValores] = useState({});
  const ordenados = [...productos].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  const listas = pendientes.filter((x) => lista(valores[x.id]));

  return (
    <section className={d.bandeja} aria-labelledby="dudas">
      <h4 id="dudas" className={d.titulo}>Para que decidas <span className={d.cuenta}>{pendientes.length}</span></h4>
      {GRUPOS.map(([tipo, titulo, ayuda]) => {
        const items = pendientes.filter((x) => x.tipo === tipo);
        if (!items.length) return null;
        return (
          <div key={tipo} className={d.grupo}>
            <h5 className={d.grupoTitulo}>{titulo}</h5>
            <p className={d.ayuda}>{ayuda}</p>
            {items.map((x) => {
              const Campo = tipo === 'precio' ? Precio : tipo === 'nuevo' ? Nuevo : Tachado;
              return (
                <article key={x.id} className={d.duda} aria-label={x.nombre}>
                  <header className={d.cabeza}>
                    <h6 className={d.nombre}>{x.nombre}</h6>
                    {tipo === 'nuevo' && x.leido?.precio && <span className={d.precio}>{pesos(x.leido.precio)}</span>}
                  </header>
                  <p className={d.datos}>
                    {[LINEA[x.linea], x.ml && `${x.ml} ml`, x.codigo && `código ${x.codigo}`].filter(Boolean).join(' · ')}
                  </p>
                  <p className={d.motivo}>{x.motivo} {x.link && <a href={x.link} target="_blank" rel="noreferrer">Ver la página</a>}</p>
                  <Campo x={x} valor={valores[x.id]} productos={ordenados}
                    cambiar={(v) => setValores((t) => { const { [x.id]: _antes, ...resto } = t; return v ? { ...resto, [x.id]: v } : resto; })} />
                </article>
              );
            })}
          </div>
        );
      })}
      <button type="button" className={`${s.btn} ${s.btnPrimary}`} disabled={guardando || !listas.length} onClick={() => alGuardar(listas, valores)}>
        {guardando ? 'Guardando…' : listas.length > 1 ? `Guardar ${listas.length} decisiones` : 'Guardar decisión'}
      </button>
    </section>
  );
}
