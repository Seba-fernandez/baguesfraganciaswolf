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
