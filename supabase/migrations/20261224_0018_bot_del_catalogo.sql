-- El bot que actualiza el catalogo solo (pedido de Sebas, 24/12/2026).
--
-- aplicar_ciclo() solo aceptaba a la cuenta de la tienda (es_admin). Ahora acepta
-- tambien al rol service_role, que es con el que corre la funcion "bot-catalogo".
-- No le da al bot nada que ese rol no tuviera (ya puede escribir las tablas): al
-- reves, lo obliga a pasar por las mismas validaciones, el respaldo previo y el
-- todo o nada que usa el panel. es_admin() y las politicas RLS no cambian.
--
-- Se cambia solo la linea del permiso, sobre la definicion que esta en la base.
do $$
declare
  v_def text := pg_get_functiondef('public.aplicar_ciclo(uuid,jsonb,jsonb,jsonb,jsonb,jsonb)'::regprocedure);
  v_antes text := 'if not public.es_admin() then';
  v_ahora text := 'if not public.es_admin() and coalesce(auth.role(), '''') <> ''service_role'' then';
begin
  if position(v_ahora in v_def) > 0 then return; end if;
  if (length(v_def) - length(replace(v_def, v_antes, ''))) / length(v_antes) <> 1 then
    raise exception 'aplicar_ciclo cambio de forma: no encontre su control de permiso';
  end if;
  execute replace(v_def, v_antes, v_ahora);
end $$;
