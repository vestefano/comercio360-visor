# Visor de recorridos Comercio360

Muestra en un mapa de La Habana los recorridos de reparto que graba la app Comercio360: por dónde fue cada vehículo, qué órdenes entregó, dónde se detuvo y cuánto combustible cargó.

**Abrir el visor: <https://vestefano.github.io/comercio360-visor/>**

## Cómo se usa

1. Toca **Cargar archivos** y elige los que enviaron los choferes, o arrástralos a la página. Pueden ser varios a la vez.
2. Filtra por fecha y vehículo. Con **Todas** se ven juntos todos los días cargados.
3. Toca un recorrido para ver solo ese, con sus kilómetros, odómetro y paradas.
4. Usa los controles de abajo para reproducirlo. La barra espaciadora también lo inicia y lo pausa.

5. Para crear la **hoja de ruta**, marca uno o varios recorridos terminados y toca el botón. En la ventana de imprimir, elige **Guardar como PDF**.

Las fechas y horas son siempre las de Cuba, aunque tu computadora esté en otro país.

Si cargas dos veces el mismo recorrido, queda la copia más completa. Al recargar la página se borra todo.

| Marca | Significa |
|---|---|
| Verde | Una orden. `✕`: no se entregó. `?`: el vehículo paró junto a ella y el chofer no la marcó |
| Amarillo | Otra parada |
| Rojo | Parada a más de 150 m de la ruta planificada |

Sin marcar, cuenta como parada estar 5 minutos o más en el mismo sitio.

## Hoja de ruta

Sale una por cada vehículo, con las fechas en el título y en el nombre del archivo. Los avisos en amarillo señalan kilómetros del odómetro que no pertenecen a ningún recorrido de la hoja, o una lectura equivocada.

Las direcciones se calculan en tu navegador con el mapa de la página. Son aproximadas: calle, entrecalles, municipio y provincia.

## Informes

Abre **Informe en PDF**, elige un día, una semana o un mes y, si quieres, un vehículo o un chofer. Lleva kilómetros, órdenes, combustible, una lista de cosas para revisar y, si lo marcas, el mapa.

**Solo cuenta lo que esté cargado en la página:** para el informe de un mes, carga juntos los archivos de todo el mes. Guárdalos en una carpeta a medida que lleguen.

- **Para revisar:** órdenes no entregadas o sin marcar, paradas fuera de la ruta y diferencias entre el odómetro al terminar un recorrido y al empezar el siguiente.
- **Km por litro:** se calcula entre la primera y la última carga del período con odómetro anotado, sin contar los litros de la primera. Es exacto si el tanque quedó igual de lleno las dos veces. Hacen falta al menos dos cargas.
- **Recorridos sin terminar:** cuentan hasta donde llegaron, y el informe dice cuántos son.

## App para los choferes

**Descargar la app para choferes** baja la última versión de Comercio360 para Android (6 o posterior). Al abrir el archivo, el teléfono pide permiso para instalar desde el navegador.

La app mira en esta página si hay una versión más nueva y avisa en su pantalla principal. La actualización se instala encima y conserva los recorridos.

## Privacidad

Los archivos se leen en tu navegador. No se envían a ningún sitio ni quedan guardados, y la página solo puede conectarse con su propia dirección.

**Este repositorio es público.** No subas recorridos, rutas ni facturas, tampoco en un *issue*. Para probar o informar de un error, usa el ejemplo inventado de [FORMATO.md](FORMATO.md).

## Usarlo en tu computadora

No hay nada que instalar ni compilar, pero no funciona con doble clic en `index.html`: el navegador exige que la página venga de un servidor. Desde la carpeta que contiene `index.html`:

```sh
python3 -m http.server
```

Abre <http://localhost:8000>. Para detenerlo, pulsa Ctrl+C.

## Cómo está hecho

HTML, CSS y JavaScript sin dependencias.

| Archivo | Qué hace |
|---|---|
| `index.html`, `css/` | Página y estilos, con colores claros y oscuros |
| `js/main.js` | Une todas las partes |
| `js/trips.js` | Lee los archivos y calcula kilómetros y paradas |
| `js/state.js` | Guarda lo cargado, los filtros y une los archivos repetidos |
| `js/map.js`, `js/map-painter.js` | Mapa de la pantalla; cómo se dibuja, también en los informes |
| `js/panel.js` | Panel lateral |
| `js/addresses.js` | Escribe la dirección de un punto a partir de las calles |
| `js/sheet.js`, `js/sheet-view.js` | Contenido de la hoja de ruta; cómo se imprime (`css/sheet.css`) |
| `js/report.js`, `js/report-view.js` | Lo mismo para los informes (`css/report.css`) |
| `js/report-form.js`, `js/periods.js` | Opciones del informe; días, semanas y meses |
| `js/print.js` | Abre la ventana de imprimir (`css/print.css`) |
| `js/download.js` | Botón de descarga de la app |
| `js/replay.js` | Reproducción |
| `js/geo.js`, `js/format.js`, `js/theme.js` | Distancias y coordenadas; fechas y números; colores |
| `favicon.svg` | Logo: el de la app, con un botón de reproducir |
| `data/streets.json`, `data/districts.json` | Calles y municipios de La Habana y sus alrededores, ya preparados |
| `app/` | Última versión de la app y sus datos (`version.json`). Solo está en el repositorio público |

[FORMATO.md](FORMATO.md) describe los archivos campo por campo. Con él puedes hacer tu propia app, planificador o visor compatible.

## Mapa

Datos de las calles © colaboradores de [OpenStreetMap](https://www.openstreetmap.org/copyright), con licencia ODbL.
