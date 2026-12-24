// cruce.js — la segunda fuente: que dice unlock.com.ar de un tamaño nuestro.
//
// Su tienda no publica el codigo y tapa letras con "*" ("CHL*E"): se empareja
// por nombre tapado y ml. Si no empareja con UNO solo, no opina. La usan el
// control de la carga (control.js) y la alarma (scripts/vigilancia).
const plano = (t) => String(t || '').toUpperCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/[^A-Z0-9*]+/g, ' ').trim();
const nombreTapado = (t) => plano(t).replace(/\b(MINI|UNLOCK|\d+ ?ML)\b/g, '').replace(/\s+/g, ' ').trim();
// "*" es cualquier letra; el resto ya son solo A-Z, 0-9 y espacios (nada que escapar).
const patron = (t) => new RegExp(`^${nombreTapado(t).replace(/\*/g, '.')}$`);

/** De products.json de Shopify a [{ titulo, ml, precio, lista }]. */
export function ofertasDeShopify(productos) {
  return (productos || []).flatMap((prod) => (prod.variants || []).map((v) => ({
    titulo: prod.title,
    ml: Number(`${v.title} ${prod.title}`.match(/(\d+)\s?ML/i)?.[1]) || null,
    precio: Math.round(Number(v.price)) || null,
    lista: Math.round(Number(v.compare_at_price)) || null,
  }))).filter((o) => o.ml && o.precio);
}

/** Una funcion que contesta { precio, lista } para (perfume, ml), o null. */
export function cruzador(ofertas) {
  const lista = ofertas.map((o) => ({ ...o, re: patron(o.titulo) }));
  const minis = ofertas.filter((o) => o.ml < 50);
  // Las minis valen todas lo mismo: con cinco o mas y un solo precio, vale para cualquiera.
  const precioMini = minis.length >= 5 && new Set(minis.map((o) => o.precio)).size === 1 ? minis[0].precio : null;
  return (perfume, ml) => {
    const nombres = [plano(perfume.inspirado_en), plano(perfume.nombre)];
    const iguales = lista.filter((o) => o.ml === Number(ml) && nombres.some((n) => o.re.test(n)));
    if (iguales.length === 1) return { precio: iguales[0].precio, lista: iguales[0].lista };
    return precioMini && Number(ml) < 50 ? { precio: precioMini, lista: null, porGrupo: true } : null;
  };
}
