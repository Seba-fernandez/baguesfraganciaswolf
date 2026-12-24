# Ciclos cargados desde tabla

Cuando el catálogo de Bagués llega solo como visor online (sin PDF), el ciclo se
carga con una tabla: Panel > Catálogo > "Cargar ciclo nuevo" > subir el CSV.
El panel la lee con `src/lib/ciclo/leerTabla.js`, muestra la propuesta y aplica
con `aplicar_ciclo()` (respaldo, todo o nada, nunca borra).

## Ciclo 13/26 (14 dic 2026 a 8 ene 2027)

- `scripts/qa/fixtures/ciclo-13-26.csv`: 155 códigos. Unlock, del PDF del catálogo (69). Bagués, del
  visor `catalogo.bagues.net/C1326` (86 de 50 ml): diseñador $ 31.499 -> $ 22.999,
  árabes $ 34.199 -> $ 24.999, lanzamientos Davos y Cambridge $ 15.999.
- Seis precios de Unlock no los leyó `leerUnlock` y se tomaron mirando la página:
  20281043, 20281031 (sin tachado leído), 20281070, 20282027, 20282016 y
  20282010 (precio único, sin tachado).
- `estado` es `leido` en todas: un precio sin tachado en el catálogo deja
  `precio_anterior` vacío en vez de conservar el tachado viejo (si no, Scandal
  Intense mostraría $ 56.499 tachado sobre $ 57.399).
- `ciclo-13-26.sql`: lo que la tabla no toca (el 2x1 de Navidad del ciclo 12).

### Corrección del 23/12/2026: las minis estaban a precio de lista

La primera versión de la tabla traía las 29 minis a $ 24.399 sin tachado. Ese es el
precio de LISTA: unlock.com.ar las vende a $ 19.999 con $ 24.399 tachado, y sus tamaños
grandes coinciden con el catálogo. Quedaron en 19.999 / 24.399 con `estado` `inferido`:
el panel pide confirmarlas contra la página 9 del PDF antes de aplicar. La causa (el
cartel "FRAGANCIAS MINI" partido en dos y con dos precios) está arreglada en `leerUnlock.js`.

Bagués se cruzó con el buscador del visor: 86 de 86 códigos y precios iguales.
Dos precios no coinciden con unlock.com.ar y Sebas los confirmó en el catálogo (24/12/2026):
212 VIP Party 80 ml (20281031) a $ 29.199 y Black XS 75 ml (20282016) a $ 42.999.
