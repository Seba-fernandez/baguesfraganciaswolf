-- Ciclo 13/26 (14 dic 2026 a 8 ene 2027): lo que la carga del ciclo desde una
-- TABLA no toca. Se corre recien con el "dale" de Sebas: es la base de produccion.
--
-- 1. Sacar el 2x1 Navidad del ciclo 12. El catalogo 13 de Bagués no trae 2x1
--    en perfumes: trae precio rebajado ($ 31.499 -> $ 22.999 c/u). Con la
--    regla vieja cargada, dos perfumes de diseñador se cobran $ 30.999 en vez
--    de $ 45.998 (el carrito y el mensaje de WhatsApp usan calcularCarrito con promos_ciclo).
--    No borra filas ni toca grupo_promo: si vuelve un 2x1, se carga como siempre.
update public.settings
   set promos_ciclo = '[]'::jsonb
 where id = 1;

-- Comprobacion (tiene que devolver 0):
-- select jsonb_array_length(promos_ciclo) from public.settings where id = 1;
