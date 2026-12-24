import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import useProducts from '../../../hooks/useProducts';
import useSettings from '../../../hooks/useSettings';
import { compararCiclo } from '../../../lib/ciclo/decidir/comparar.js';
import { nuevosParaAplicar } from '../../../lib/ciclo/decidir/panel.js';
import { propuestaDePromos, promosCicloResultantes } from '../../../lib/ciclo/leer/leerPromos.js';
import { leerVisor, bloquesDePrecio, codigoDeCiclo, ciclosSiguientes } from '../../../lib/ciclo/leer/leerVisor.js';
import { armarPlantilla } from '../../../lib/ciclo/leer/plantilla.js';
import { leerArchivo, aplicarCiclo, traerVisor } from '../../../lib/ciclo/aplicar/servidor.js';
import { guardarCache } from '../../../lib/cachePanel';
import { pesos } from '../../../lib/format';
import Propuesta from './Propuesta';
import FotosFaltantes from './FotosFaltantes';
import PromosActuales from './PromosActuales';
import ActualizarSolo from './ActualizarSolo';
import s from '../panel.module.css';
import c from './Ciclo.module.css';

const NOMBRE = { unlock: 'Unlock', bagues: 'Bagués' };

function fecha(iso) {
  if (!iso) return '';
  const [a, m, d] = iso.split('-').map(Number);
  return new Date(a, m - 1, d).toLocaleDateString('es-AR', { day: 'numeric', month: 'long' });
}

export default function CicloScreen() {
  const { products, loading, reload } = useProducts();
  const { settings, reload: recargarAjustes } = useSettings();
  const [archivos, setArchivos] = useState({ unlock: null, bagues: null });
  const [leyendo, setLeyendo] = useState(null); // { nombre, n, total }
  const [error, setError] = useState(null);
  const [decisiones, setDecisiones] = useState({});
  const [forzar, setForzar] = useState(false);
  const [reviseListas, setReviseListas] = useState(false);
  const [decisionesPrecio, setDecisionesPrecio] = useState({}); // precios que no se pudieron leer
  const [promosAceptadas, setPromosAceptadas] = useState({}); // { [clave]: true }
  const [tocarCiclo, setTocarCiclo] = useState(true);
  const [etapa, setEtapa] = useState('revisar'); // revisar | confirmar | aplicando | hecho
  const [resultado, setResultado] = useState(null);

  const [cicloVisor, setCicloVisor] = useState(null); // null = el que sigue al cargado
  const [visor, setVisor] = useState(null); // { ciclo, productos }
  const [listas, setListas] = useState({}); // tachado por bloque de precio del visor
  const [hastaManual, setHastaManual] = useState('');

  function empezarRevision() {
    setEtapa('revisar');
    setResultado(null);
    setForzar(false);
    setReviseListas(false);
    setDecisionesPrecio({});
    setPromosAceptadas({});
  }

  const ciclosVisor = ciclosSiguientes(codigoDeCiclo(settings.ciclo_nombre));
  const pedido = (cicloVisor ?? ciclosVisor[0] ?? '').toUpperCase().trim();

  function ponerVisor(v, nuevasListas) {
    setVisor(v);
    setListas(nuevasListas);
    setArchivos((a) => ({
      ...a,
      bagues: {
        nombre: `Catálogo online ${v.ciclo}`, tamano: 0, paginas: null, linea: 'bagues', origen: 'visor',
        leidos: leerVisor(v.productos, nuevasListas),
        ciclo: { nombre: `Ciclo ${Number(v.ciclo.slice(1, 3))}/${v.ciclo.slice(3)}`, hasta: null },
      },
    }));
  }

  async function alTraerVisor() {
    setError(null);
    setLeyendo({ nombre: `Catálogo online ${pedido}`, n: 0, total: 1 });
    try {
      const productos = await traerVisor(pedido);
      if (!productos.length) throw new Error('no trajo ningún perfume');
      ponerVisor({ ciclo: pedido, productos }, {});
      empezarRevision();
    } catch (err) {
      setError(`Catálogo online ${pedido}: ${err.message}`);
    }
    setLeyendo(null);
  }

  function bajarPlantilla() {
    const url = URL.createObjectURL(new Blob([armarPlantilla(products, settings)], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `catalogo-${codigoDeCiclo(settings.ciclo_nombre) || 'hoy'}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function alElegir(e) {
    const lista = [...(e.target.files || [])];
    e.target.value = '';
    setError(null);
    for (const archivo of lista) {
      setLeyendo({ nombre: archivo.name, n: 0, total: 1 });
      try {
        const leidoLista = [].concat(await leerArchivo(archivo, (n, total) => setLeyendo({ nombre: archivo.name, n, total })));
        setArchivos((a) => Object.assign({}, a, ...leidoLista.map((l) => ({ [l.linea]: l }))));
        empezarRevision();
      } catch (err) {
        setError(`${archivo.name}: ${err.message}`);
      }
    }
    setLeyendo(null);
  }

  const leidos = { unlock: archivos.unlock?.leidos ?? null, bagues: archivos.bagues?.leidos ?? null };
  const hayArchivo = Boolean(archivos.unlock || archivos.bagues);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const propuesta = useMemo(() => (hayArchivo && products.length ? compararCiclo(products, leidos, { decisionesPrecio }) : null), [products, archivos, decisionesPrecio]);
  // Las promos 2x1 del catalogo: se proponen, y solo se cargan las que Sebas marca.
  const propuestaPromos = useMemo(
    () => (archivos.bagues?.promos ? propuestaDePromos(archivos.bagues.promos, products, settings.promos_ciclo, archivos.bagues.leidos) : null),
    [products, archivos, settings.promos_ciclo],
  );
  const promosConfirmadas = (propuestaPromos?.reglas || []).filter((r) => promosAceptadas[r.clave] && !r.bloqueos.length && !r.sinCambios);
  const cicloLeido = archivos.unlock?.ciclo || archivos.bagues?.ciclo || null;
  // El visor no dice hasta cuando va el ciclo: se escribe. Sin eso quedaria la fecha del anterior.
  const ciclo = cicloLeido && !cicloLeido.hasta && hastaManual ? { ...cicloLeido, hasta: hastaManual } : cicloLeido;
  const cicloNuevo = ciclo && (ciclo.nombre !== settings.ciclo_nombre || (ciclo.hasta && ciclo.hasta !== settings.ciclo_hasta));
  const nuevos = useMemo(() => (propuesta ? nuevosParaAplicar(propuesta.grupos.nuevos, decisiones) : { lista: [], faltan: [] }), [propuesta, decisiones]);

  const faltaFecha = Boolean(cicloNuevo && tocarCiclo && !ciclo.hasta);

  const bloqueosFirmes = propuesta ? propuesta.bloqueos.filter((b) => !propuesta.forzables.includes(b)) : [];
  const necesitaForzar = propuesta ? propuesta.forzables.length > 0 : false;
  // El Type de cada caja se guarda para comparar el ciclo que viene, pero no
  // cambia nada en la tienda: no se cuenta como cambio.
  const types = propuesta ? propuesta.operaciones.filter((o) => o.tipo === 'type').length : 0;
  const visibles = propuesta ? propuesta.operaciones.length - types + nuevos.lista.length + (cicloNuevo && tocarCiclo ? 1 : 0) : 0;
  const cambios = visibles + types + promosConfirmadas.length;
  // Los precios de lista que no se leyeron de la imagen no se aplican sin que Sebas los mire.
  const porConfirmar = propuesta ? propuesta.grupos.revisar.length : 0;
  const puedeAplicar = propuesta && !bloqueosFirmes.length && (!necesitaForzar || forzar) && (!porConfirmar || reviseListas) && !nuevos.faltan.length && !faltaFecha && cambios > 0;

  async function aplicar() {
    if (etapa === 'revisar') { setEtapa('confirmar'); return; }
    setEtapa('aplicando');
    setError(null);
    try {
      const promosCiclo = promosConfirmadas.length ? promosCicloResultantes(settings.promos_ciclo, promosConfirmadas) : null;
      const hayCiclo = propuesta.operaciones.length + nuevos.lista.length > 0 || (cicloNuevo && tocarCiclo) || promosConfirmadas.length > 0;
      // Una sola llamada: precios, ciclo y promos entran juntos (todo o nada, con respaldo).
      const r = hayCiclo ? await aplicarCiclo({
        archivos: Object.values(archivos).filter(Boolean).map((a) => ({ nombre: a.nombre, linea: a.linea, paginas: a.paginas, tamano: a.tamano })),
        lectura: leidos,
        propuesta: { resumen: propuesta.resumen, alertas: propuesta.alertas, bloqueos: propuesta.bloqueos, forzado: forzar },
        operaciones: propuesta.operaciones,
        nuevos: nuevos.lista,
        ciclo: cicloNuevo && tocarCiclo ? ciclo : null,
        promosCiclo,
        cambiosGrupo: promosConfirmadas.flatMap((x) => x.cambiosGrupo),
      }) : { precios: 0, desactivados: 0, activados: 0, nuevos: 0 };
      if (promosCiclo || r?.ciclo) {
        guardarCache('settings', { ...settings, ...(promosCiclo ? { promos_ciclo: promosCiclo } : {}), ...(r?.ciclo ? { ciclo_nombre: r.ciclo.nombre, ciclo_hasta: r.ciclo.hasta ?? settings.ciclo_hasta } : {}) });
      }
      setResultado({ ...r, promos: promosConfirmadas.length });
      setEtapa('hecho');
      setArchivos({ unlock: null, bagues: null });
      setDecisiones({});
      setDecisionesPrecio({});
      setPromosAceptadas({});
      await reload();
    } catch (err) {
      setError(err.message);
      setEtapa('revisar');
    }
  }

  if (loading) return <div className={s.loading}>Cargando catálogo…</div>;

  return (
    <div className={`${s.screen} ${c.pantalla}`}>
      <Link to="/panel/productos" className={c.volver}>← Catálogo</Link>
      <div className={s.head}>
        <h2 className={s.title}>Cargar ciclo nuevo</h2>
        <span className={s.subtitle}>{settings.ciclo_nombre || 'Sin ciclo'}{settings.ciclo_hasta ? ` · hasta el ${fecha(settings.ciclo_hasta)}` : ''}</span>
      </div>

      <ActualizarSolo products={products} settings={settings} alTerminar={() => Promise.all([reload(), recargarAjustes()])} />

      <details className={c.grupo}>
      <summary>Revisar a mano, renglón por renglón</summary>
      <section className={c.paso} aria-labelledby="paso-pdf">
        <h3 id="paso-pdf" className={c.pasoTitulo}>1. Traé el ciclo</h3>
        <p className={c.ayuda}>
          Bagués se lee directo del catálogo online. Unlock, del PDF. <b>Solo se toca la línea que cargues</b>, y nada se
          guarda hasta que confirmes. Lo que no está en el ciclo se desactiva, no se borra.
        </p>
        <div className={c.campos}>
          <label>
            Bagués: ciclo del catálogo online
            <input className={s.input} value={cicloVisor ?? ciclosVisor[0] ?? ''} placeholder="C1326" maxLength={5} autoCapitalize="characters"
              onChange={(e) => setCicloVisor(e.target.value)} />
          </label>
          <button type="button" className={`${s.btn} ${s.btnPrimary}`} style={{ alignSelf: 'end' }} onClick={alTraerVisor}
            disabled={!/^C\d{4}$/.test(pedido) || Boolean(leyendo) || etapa === 'aplicando'}>
            Traer Bagués
          </button>
        </div>
        {visor && archivos.bagues?.origen === 'visor' && (
          <div className={c.campos}>
            <p className={`${c.ayuda} ${c.ancho}`}>El catálogo online no dice el precio tachado. Miralo una vez por grupo; vacío es sin tachado.</p>
            {bloquesDePrecio(visor.productos).map(({ precio, cantidad }) => (
              <label key={precio}>
                Tachado de los {cantidad} a {pesos(precio)}
                <input className={s.input} inputMode="numeric" value={listas[precio] ?? ''} placeholder="sin tachado"
                  onChange={(e) => ponerVisor(visor, { ...listas, [precio]: e.target.value.replace(/\D/g, '') })} />
                {listas[precio] && Number(listas[precio]) <= precio && <span className={c.sospechoso}>Tiene que ser mayor que {pesos(precio)}</span>}
              </label>
            ))}
          </div>
        )}
        <label className={c.subir}>
          <input type="file" accept="application/pdf,.pdf,text/csv,.csv,.tsv" multiple onChange={alElegir} disabled={Boolean(leyendo) || etapa === 'aplicando'} />
          <strong>{leyendo ? 'Leyendo…' : 'Elegir PDF o planilla'}</strong>
          <small>El PDF de Unlock (o el de Bagués), o la planilla que bajaste de acá. Se reconoce solo cuál es cuál.</small>
        </label>
        <button type="button" className={`${s.btn} ${s.btnGhost}`} onClick={bajarPlantilla} disabled={!products.length}>
          Bajar la planilla del catálogo
        </button>
        <p className={c.ayuda}>
          Para cambiar a mano: abrila en Excel o Google Sheets, tocá precios, poné “no” en activo para sacar un tamaño o
          agregá una fila con el código nuevo. Guardala como .csv y subila acá arriba. No borres filas que quieras conservar.
        </p>
        {leyendo && (
          <div aria-live="polite">
            <p className={c.ayuda}>{leyendo.nombre}: página {leyendo.n} de {leyendo.total}</p>
            <div className={c.barra}><span style={{ width: `${Math.round((leyendo.n / Math.max(1, leyendo.total)) * 100)}%` }} /></div>
          </div>
        )}
        {['unlock', 'bagues'].map((linea) => archivos[linea] && (
          <div key={linea} className={c.archivo}>
            <span className={c.archivoNombre}>{NOMBRE[linea]} · {archivos[linea].nombre}</span>
            <span className={c.archivoDato}>
              {archivos[linea].paginas ? `${archivos[linea].paginas} páginas` : archivos[linea].origen === 'visor' ? 'online' : 'planilla'} · {archivos[linea].leidos.length} perfumes leídos
              {archivos[linea].ciclo ? ` · ${archivos[linea].ciclo.nombre}` : ''}
              {archivos[linea].ignoradas?.length ? ` · ${archivos[linea].ignoradas.length} filas ignoradas (${archivos[linea].ignoradas.slice(0, 2).map((x) => `${x.donde}: ${x.motivo}`).join('; ')})` : ''}
            </span>
            <button type="button" className={c.quitar} onClick={() => setArchivos((a) => ({ ...a, [linea]: null }))}>Quitar</button>
          </div>
        ))}
        {error && <p className={c.bloqueo} role="alert">{error}</p>}
      </section>
      </details>

      {etapa === 'hecho' && resultado && (
        <section className={c.paso} aria-live="polite">
          <h3 className={c.pasoTitulo}>Listo, el catálogo quedó actualizado</h3>
          <div className={c.resumen}>
            <div className={c.cifra}><b>{resultado.precios}</b><span>precios</span></div>
            <div className={c.cifra}><b>{resultado.desactivados}</b><span>tamaños fuera</span></div>
            <div className={c.cifra}><b>{resultado.activados}</b><span>tamaños que vuelven</span></div>
            <div className={c.cifra}><b>{resultado.nuevos}</b><span>códigos nuevos</span></div>
          </div>
          <p className={c.ayuda}>
            {resultado.aromas_nuevos ? `${resultado.aromas_nuevos} perfumes nuevos. ` : ''}
            {resultado.aromas_apagados ? `${resultado.aromas_apagados} perfumes quedaron pausados (no les queda ningún tamaño). ` : ''}
            {resultado.ciclo ? `La tira de la tienda ahora dice ${resultado.ciclo.nombre}. ` : ''}
            {resultado.promos ? `Se cargaron ${resultado.promos} ${resultado.promos === 1 ? 'promo' : 'promos'} (ajustes de la tienda). ` : ''}
            Antes de aplicar se guardó una copia del catálogo entero.
          </p>
          <p className={c.aviso}>
            La tienda ya muestra los precios nuevos. El precio “Desde” del inicio se escribe al publicar: va a
            quedar fijo en la próxima publicación.
          </p>
        </section>
      )}

      {propuesta && etapa !== 'hecho' && (
        <Propuesta
          propuesta={propuesta}
          productos={products}
          decisiones={decisiones}
          setDecisiones={setDecisiones}
          faltan={nuevos.faltan}
          decisionesPrecio={decisionesPrecio}
          setDecisionesPrecio={setDecisionesPrecio}
          promos={propuestaPromos}
          promosAceptadas={promosAceptadas}
          setPromosAceptadas={setPromosAceptadas}
        >
          {bloqueosFirmes.map((b) => <p key={b} className={c.bloqueo}>{b}</p>)}
          {necesitaForzar && (
            <div className={c.bloqueo}>
              {propuesta.forzables.map((b) => <p key={b}>{b}</p>)}
              <label className={c.check} style={{ marginTop: 10 }}>
                <input type="checkbox" checked={forzar} onChange={(e) => setForzar(e.target.checked)} />
                Revisé el catálogo: es el del ciclo nuevo, está completo y de verdad salen tantos perfumes.
              </label>
            </div>
          )}
          {porConfirmar > 0 && (
            <div className={c.bloqueo}>
              <p>Hay {porConfirmar} {porConfirmar === 1 ? 'precio' : 'precios'} para mirar contra el catálogo (están arriba, en “Precios para confirmar”).</p>
              <label className={c.check} style={{ marginTop: 10 }}>
                <input type="checkbox" checked={reviseListas} onChange={(e) => setReviseListas(e.target.checked)} />
                Los miré contra el catálogo y están bien.
              </label>
            </div>
          )}
          {ciclo && cicloNuevo && (
            <label className={c.check}>
              <input type="checkbox" checked={tocarCiclo} onChange={(e) => setTocarCiclo(e.target.checked)} />
              <span>Cambiar la tira de la tienda a{' '}<b>{ciclo.nombre}{ciclo.hasta ? `, pedidos hasta el ${fecha(ciclo.hasta)}` : ''}</b></span>
            </label>
          )}
          {cicloNuevo && tocarCiclo && !cicloLeido.hasta && (
            <div className={c.campos}>
              <label>¿Hasta qué día se toman pedidos?<input type="date" className={s.input} value={hastaManual} onChange={(e) => setHastaManual(e.target.value)} /></label>
            </div>
          )}
          {visibles === 0 && !propuesta.bloqueos.length && (
            <p className={c.bien}>
              El catálogo ya está igual que el PDF: no hay nada que cambiar en la tienda.
              {types > 0 && ` Si aplicás, se guarda el Type de ${types} cajas de Bagués para avisarte si alguna cambia de perfume el próximo ciclo.`}
            </p>
          )}
          <div className={c.acciones}>
            {etapa === 'confirmar' && (
              <button type="button" className={`${s.btn} ${s.btnGhost}`} onClick={() => setEtapa('revisar')}>Volver a revisar</button>
            )}
            <button type="button" className={`${s.btn} ${s.btnPrimary}`} disabled={!puedeAplicar || etapa === 'aplicando'} onClick={aplicar}>
              {etapa === 'aplicando' ? 'Aplicando…' : etapa === 'confirmar' ? (visibles ? `Confirmar ${visibles} ${visibles === 1 ? 'cambio' : 'cambios'}` : 'Confirmar') : 'Aplicar cambios'}
            </button>
          </div>
          {etapa === 'confirmar' && (
            <p className={c.ayuda}>Se guarda una copia del catálogo antes de tocar nada. Si algo no pasa las validaciones de la base, no se aplica ningún cambio.</p>
          )}
        </Propuesta>
      )}

      <PromosActuales promos={settings.promos_ciclo} alCambiar={recargarAjustes} />

      <FotosFaltantes productos={products} alCambiar={reload} />
    </div>
  );
}
