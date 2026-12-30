# Formato de los archivos de Comercio360

Las tres piezas del proyecto (el planificador, la app de los choferes y el visor) solo se comunican con archivos JSON. No hay servidor ni cuentas: el archivo se envía por WhatsApp o como se quiera. Con este documento cualquiera puede hacer su propio planificador, app o visor compatible.

| `formato` | `version` | Quién lo escribe | Quién lo lee | Contenido |
|---|---|---|---|---|
| `superzon53-ruta` | 1 | Planificador | App | Una ruta de reparto para un chofer |
| `superzon53-jornada` | 1 | App 2.x | Visor y oficina | Recorridos hechos y combustible |
| `superzon53-recorrido` | 1 | App 1.x (antigua) | Visor y oficina | Una sola ruta hecha. Solo se lee: no crear archivos nuevos así |

Los nombres `superzon53-…` y las claves en español son intencionales. Vienen de la primera versión y no se cambian, porque hay teléfonos y archivos que ya los usan. Hay que escribirlos exactamente igual, sin tildes (`direccion`, `vehiculo`, `odometro_inicio`).

Contenido: [reglas generales](#reglas-generales) · [ruta](#archivo-de-ruta-superzon53-ruta) · [jornada](#archivo-de-jornada-superzon53-jornada) · [formato antiguo](#formato-antiguo-superzon53-recorrido) · [cálculos del visor](#cómo-interpreta-los-datos-el-visor) · [versiones](#versiones-y-campos-desconocidos) · [datos personales](#datos-personales) · [cómo hacer el tuyo](#cómo-hacer-el-tuyo)

## Reglas generales

- **Codificación**: un único objeto JSON en UTF-8, sin BOM. Da igual que esté en una línea o con sangría, y el orden de las claves no importa.
- **Números**: van como números JSON, nunca entre comillas. `45210` y `45210.0` son lo mismo.
- **Textos sin valor**: se escribe `""` o, si el campo es opcional, se omite. No uses `null` en un texto: la app podría mostrar la palabra "null". `null` solo se usa donde esta guía lo dice.
- **Días** (`fecha`): texto `AAAA-MM-DD`, en la hora local de quien escribe el archivo.
- **Momentos** (`inicio`, `fin`, `hora`, `enviado` y el primer valor de cada punto): número entero de **milisegundos** desde el 1 de enero de 1970 UTC, como `Date.now()` en JavaScript o `System.currentTimeMillis()` en Java. No llevan zona horaria. El visor los muestra siempre en la hora de Cuba, y la app en la del teléfono. Ejemplo: `1768485600000` es el 15/01/2026 a las 14:00 UTC, las 09:00 en La Habana (UTC−5).
- **Coordenadas**: grados decimales WGS 84 (los del GPS), en `lat` y `lon` separados. En La Habana `lat` es positiva (cerca de 23) y `lon` negativa (cerca de −82).
- **Distancias**: `km` en kilómetros. La precisión del GPS, en metros.

En las tablas, **Obligatorio** dice lo que exige el programa que lee el archivo. "Sí" significa que sin ese campo el archivo se rechaza o se muestra mal. Aun así, lo más seguro es escribir todos los campos.

### Cómo se codifica `trazo`

`trazo` es el camino por las calles, como lista de puntos comprimida en un texto. Es el formato *Encoded Polyline* de Google con **5 decimales**; hay bibliotecas para casi todos los lenguajes.

Para codificar:

1. Multiplica cada latitud y longitud por 100000 y redondea a entero.
2. Resta el valor del punto anterior (el primero se resta de 0). Siempre va primero la latitud y después la longitud.
3. Desplaza el resultado un bit a la izquierda. Si la diferencia era negativa, invierte todos los bits.
4. Parte el número en grupos de 5 bits, empezando por los más bajos. Suma 32 a todos los grupos menos al último.
5. Suma 63 a cada grupo y escribe el carácter ASCII correspondiente.

Ejemplo: `_v~kCn~ruNsNgE` son dos puntos, (23.10000, −82.35000) y (23.10250, −82.34900).

| Parte | Valor sin el bit de signo | Significa |
|---|---|---|
| `_v~kC` | 2310000 | latitud 23.10000 |
| `n~ruN` | −8235000 | longitud −82.35000 |
| `sN` | +250 | la latitud sube 0.00250, hasta 23.10250 |
| `gE` | +100 | la longitud sube 0.00100, hasta −82.34900 |

Decodificador completo en JavaScript:

```js
function decodificar(texto) {
  const puntos = [];
  let i = 0, lat = 0, lon = 0;
  const siguiente = () => {
    let byte, desplazamiento = 0, valor = 0;
    do {
      byte = texto.charCodeAt(i++) - 63;
      valor |= (byte & 31) << desplazamiento;
      desplazamiento += 5;
    } while (byte >= 32);
    return valor & 1 ? ~(valor >> 1) : valor >> 1;
  };
  while (i < texto.length) {
    lat += siguiente();
    lon += siguiente();
    puntos.push([lat / 1e5, lon / 1e5]);
  }
  return puntos;
}
```

El texto puede contener `\`, que en JSON se escribe `\\`. Cualquier biblioteca de JSON lo hace sola; ten cuidado si armas el archivo a mano.

## Archivo de ruta: `superzon53-ruta`

Un archivo por chofer y salida. La ruta sale del almacén, pasa por las paradas en orden y regresa al almacén.

### Ejemplo de ruta

```json
{
  "formato": "superzon53-ruta",
  "version": 1,
  "id": "2026-01-15-triciclo-1",
  "fecha": "2026-01-15",
  "vehiculo": "Triciclo de ejemplo",
  "km": 2.58,
  "almacen": { "nombre": "Almacén de ejemplo", "lat": 23.1, "lon": -82.35 },
  "paradas": [
    {
      "n": 1,
      "pedido": "1001",
      "plataforma": "Comercio360",
      "nombre": "Cliente Inventado Uno",
      "direccion": "Calle Ejemplo 1 entre A y B",
      "municipio": "Municipio de ejemplo",
      "telefonos": ["50000000"],
      "contacto": "",
      "lat": 23.105,
      "lon": -82.345,
      "precision": "cuadra",
      "aviso": "Lleva helado: entregar pronto",
      "items": [{ "cant": 2, "nombre": "Producto de ejemplo 1 kg" }]
    },
    {
      "n": 2,
      "pedido": "1002",
      "nombre": "Cliente Inventado Dos",
      "direccion": "Calle Ejemplo 2 esquina C",
      "municipio": "Municipio de ejemplo",
      "telefonos": [],
      "lat": 23.108,
      "lon": -82.352,
      "precision": "esquina",
      "items": []
    }
  ],
  "tramos": [
    { "km": 0.79, "trazo": "_v~kCn~ruNsNgEsN_X" },
    { "km": 0.8, "trazo": "gu_lCf_ruNoKvQgE~W" },
    { "km": 0.99, "trazo": "_h`lC~jsuN~WfE~WwQ" }
  ]
}
```

### Campos de la ruta

| Campo | Tipo | Obligatorio | Significado |
|---|---|---|---|
| `formato` | texto | Sí | Siempre `superzon53-ruta` |
| `version` | entero | Sí | Siempre `1` |
| `id` | texto | Sí | Identifica la ruta. De 1 a 60 caracteres: solo letras sin tilde, números y guiones (`[A-Za-z0-9-]{1,60}`) |
| `fecha` | texto | Sí | Día del reparto, `AAAA-MM-DD` |
| `vehiculo` | texto | Sí | Nombre visible del vehículo. La app propone como vehículo lo que haya antes de ` · ` (así, `Triciclo 1 · salida 2` propone `Triciclo 1`) |
| `km` | número | Sí | Kilómetros planificados en total, ida y regreso |
| `almacen` | objeto | Sí | Salida y llegada. `lat` y `lon` son obligatorios; `nombre` (texto) es opcional |
| `paradas` | lista | Sí | Paradas en el orden de visita. Debe haber al menos una |
| `tramos` | lista | Sí | Caminos entre paradas: **siempre uno más que las paradas** |

**Cada elemento de `paradas`:**

| Campo | Tipo | Obligatorio | Significado |
|---|---|---|---|
| `n` | entero | Sí | Número de la parada: 1, 2, 3… |
| `pedido` | texto | Sí | Número de la orden, entre comillas aunque sea un número. **No se puede repetir en la misma ruta**: la app guarda la entrega con este valor. Si empieza por `viaje-` no es una orden (ver abajo) |
| `plataforma` | texto | No | Tienda de donde viene la orden. Si falta o está vacía, la app usa `Comercio360` |
| `nombre` | texto | Sí | Cliente o lugar |
| `direccion` | texto | Sí | Dirección tal como la verá el chofer |
| `municipio` | texto | Sí | Municipio. Puede ser `""` |
| `telefonos` | lista de textos | Sí | Uno o varios, o `[]` si no hay |
| `contacto` | texto | No | Persona a la que se llama, si no es el cliente |
| `lat`, `lon` | número | Sí | Lugar de la entrega |
| `precision` | texto | Sí | Qué tan bien se ubicó la dirección (tabla siguiente) |
| `aviso` | texto | No | Advertencia destacada para el chofer |
| `items` | lista | Sí | Productos, o `[]`. Cada uno lleva `cant` (entero) y `nombre` (texto), los dos obligatorios |

**Valores de `precision` en una parada planificada:**

| Valor | El punto es… | La app avisa |
|---|---|---|
| `confirmada` | un lugar comprobado en una entrega anterior o puesto a mano | nada |
| `cuadra` | el centro de la cuadra, entre dos esquinas | nada |
| `esquina` | la esquina más cercana | que busque el número |
| `calle` | un punto de la calle, sin saber la cuadra | ubicación aproximada: confirmar por teléfono |
| `reparto` | el barrio | igual que `calle` |
| `ninguna` | el centro del municipio | igual que `calle` |

Cualquier otro valor se trata como aproximado.

**Cada elemento de `tramos`:** `km` (número, obligatorio) y `trazo` (texto, obligatorio, [codificado como se explica arriba](#cómo-se-codifica-trazo)).

`tramos[0]` va del almacén a `paradas[0]`; `tramos[1]`, de `paradas[0]` a `paradas[1]`; y el último regresa de la última parada al almacén. Con 2 paradas hay 3 tramos. Si la cantidad no coincide, falta una parada o un trazo está vacío, la app rechaza el archivo. Usa al menos dos puntos en cada trazo. El primero y el último pueden quedar a unos metros del almacén o de la parada, sobre la calle más cercana.

### Viajes directos (`viaje-`)

Una parada cuyo `pedido` empieza por `viaje-`, por ejemplo `viaje-1`, es un viaje a un lugar y no la entrega de una orden. El chofer la marca igual, pero en la jornada aparece con `tipo` `libre`, sin plataforma ni número de orden. Ninguna orden real debe empezar así.

### Cómo recibe la app el archivo

- Desde otra app, como WhatsApp, con **Abrir con** o **Compartir**, o desde la propia app con **Abrir archivo de ruta**. Al abrirlo o compartirlo, el tipo debe ser `application/json`, `application/octet-stream` o `text/plain`, y la dirección, `content://`.
- El nombre del archivo no importa. El planificador escribe `ruta-<id>.json`.
- Tamaño máximo: **10 000 000 bytes**. Una ruta normal ocupa unos pocos KB.
- La app comprueba, en este orden, que sea JSON, `formato`, `version`, `id` y los campos obligatorios. Si algo falla, no guarda nada y explica el motivo.
- **Si llega otra ruta con el mismo `id`, reemplaza a la anterior y conserva las entregas ya marcadas.** Sirve para corregir un dato. Para repetir una ruta ya terminada hace falta un `id` nuevo.

## Archivo de jornada: `superzon53-jornada`

Lleva uno o varios recorridos y las cargas de combustible. Un **recorrido** (`viajes`) es todo lo que el vehículo se mueve entre "Empezar" y "Terminar", con o sin entregas. Las rutas de reparto que se hicieron durante él van dentro, en `planes`.

El archivo puede tener un día, todos los días o un solo recorrido, incluso uno sin terminar.

### Ejemplo de jornada

Es la ruta del ejemplo anterior ya hecha. La orden 1001 se entregó, la 1002 no, y esta última se marcó sin señal GPS, por eso no tiene coordenadas. Un archivo real tiene un punto cada pocos segundos.

```json
{
  "formato": "superzon53-jornada",
  "version": 1,
  "fecha": "2026-01-15",
  "enviado": 1768516200000,
  "viajes": [
    {
      "id": "20260115-090000-a1b2",
      "fecha": "2026-01-15",
      "inicio": 1768485600000,
      "fin": 1768486800000,
      "chofer": "Chofer Inventado",
      "vehiculo": "Triciclo de ejemplo",
      "motivo": "",
      "odometro_inicio": 45210,
      "odometro_fin": 45213,
      "km": 2.71,
      "paradas": [
        {
          "id": "2026-01-15-triciclo-1/1001",
          "hora": 1768486080000,
          "tipo": "orden",
          "plataforma": "Comercio360",
          "orden": "1001",
          "estado": "entregado",
          "nota": "Recibió el vecino",
          "lat": 23.10501,
          "lon": -82.34498,
          "precision": 6,
          "ruta": "2026-01-15-triciclo-1",
          "pedido": "1001"
        },
        {
          "id": "2026-01-15-triciclo-1/1002",
          "hora": 1768486440000,
          "tipo": "orden",
          "plataforma": "Comercio360",
          "orden": "1002",
          "estado": "no entregado",
          "nota": "No había nadie",
          "ruta": "2026-01-15-triciclo-1",
          "pedido": "1002"
        },
        {
          "id": "1768486680000",
          "hora": 1768486680000,
          "tipo": "libre",
          "plataforma": "",
          "orden": "",
          "estado": "",
          "nota": "Dejar envases",
          "lat": 23.1,
          "lon": -82.35,
          "precision": 5
        }
      ],
      "planes": [
        {
          "ruta": "2026-01-15-triciclo-1",
          "fecha": "2026-01-15",
          "vehiculo": "Triciclo de ejemplo",
          "km_plan": 2.58,
          "inicio": 1768485600000,
          "fin": 1768486620000,
          "almacen": { "nombre": "Almacén de ejemplo", "lat": 23.1, "lon": -82.35 },
          "tramos": [
            { "km": 0.79, "trazo": "_v~kCn~ruNsNgEsN_X" },
            { "km": 0.8, "trazo": "gu_lCf_ruNoKvQgE~W" },
            { "km": 0.99, "trazo": "_h`lC~jsuN~WfE~WwQ" }
          ],
          "paradas": [
            {
              "n": 1,
              "pedido": "1001",
              "plataforma": "Comercio360",
              "municipio": "Municipio de ejemplo",
              "lat": 23.105,
              "lon": -82.345,
              "precision": "cuadra",
              "entrega": {
                "id": "2026-01-15-triciclo-1/1001",
                "hora": 1768486080000,
                "tipo": "orden",
                "plataforma": "Comercio360",
                "orden": "1001",
                "estado": "entregado",
                "nota": "Recibió el vecino",
                "lat": 23.10501,
                "lon": -82.34498,
                "precision": 6,
                "ruta": "2026-01-15-triciclo-1",
                "pedido": "1001"
              }
            },
            {
              "n": 2,
              "pedido": "1002",
              "plataforma": "Comercio360",
              "municipio": "Municipio de ejemplo",
              "lat": 23.108,
              "lon": -82.352,
              "precision": "esquina",
              "entrega": {
                "id": "2026-01-15-triciclo-1/1002",
                "hora": 1768486440000,
                "tipo": "orden",
                "plataforma": "Comercio360",
                "orden": "1002",
                "estado": "no entregado",
                "nota": "No había nadie",
                "ruta": "2026-01-15-triciclo-1",
                "pedido": "1002"
              }
            }
          ]
        }
      ],
      "puntos": [
        [1768485605000, 23.1, -82.35, 5],
        [1768485660000, 23.1025, -82.349, 5],
        [1768485720000, 23.105, -82.345, 6],
        [1768486140000, 23.105, -82.3446, 6],
        [1768486200000, 23.107, -82.348, 5],
        [1768486260000, 23.108, -82.352, 8],
        [1768486440000, 23.108, -82.3516, 8],
        [1768486560000, 23.104, -82.353, 5],
        [1768486620000, 23.1, -82.35, 5]
      ]
    }
  ],
  "combustible": [
    {
      "id": "1768484400000-a1b2",
      "fecha": "2026-01-15",
      "hora": 1768484400000,
      "vehiculo": "Triciclo de ejemplo",
      "chofer": "Chofer Inventado",
      "litros": 20.5,
      "odometro": 45210,
      "nota": "Carga de ejemplo"
    }
  ]
}
```

### Campos de la jornada

| Campo | Tipo | Obligatorio | Significado |
|---|---|---|---|
| `formato` | texto | Sí | Siempre `superzon53-jornada` |
| `version` | entero | Sí | Siempre `1` |
| `fecha` | texto | No | Día que se envía, o `""` si van todos los días. Es orientativa: vale la `fecha` de cada recorrido |
| `enviado` | entero (ms) | No | Cuándo se creó el archivo. Conviene ponerlo siempre: decide qué copia de un recorrido es más nueva |
| `viajes` | lista | Sí | Recorridos, del más antiguo al más nuevo. Puede ser `[]` |
| `combustible` | lista | Sí | Cargas de combustible. Puede ser `[]` |

### Cada recorrido (`viajes`)

| Campo | Tipo | Obligatorio | Significado |
|---|---|---|---|
| `id` | texto | No | La app usa `AAAAMMDD-HHMMSS-xxxx`: la hora de inicio y 4 caracteres propios del teléfono |
| `fecha` | texto | Sí | Día en que **empezó**, aunque termine después de medianoche |
| `inicio` | entero (ms) | Sí | Cuándo empezó. **El visor reconoce el recorrido por este valor**: debe ser exacto al milisegundo y no cambiar si se envía otra vez |
| `fin` | entero (ms) | No | Cuándo terminó. `0` (o ausente) si **sigue en curso** |
| `chofer` | texto | No | Nombre del chofer |
| `licencia` | texto | No | Número de licencia del chofer, para la hoja de ruta; `""` si no se sabe |
| `vehiculo` | texto | Sí | Chapa o, si no tiene, qué es (`Triciclo`). Junta los recorridos y el combustible del mismo vehículo, sin distinguir mayúsculas |
| `motivo` | texto | No | Para qué fue el viaje; `""` si no se dijo |
| `odometro_inicio` | número o `null` | No | Lo que marcaba al empezar, en km; `null` si no tiene o no funciona |
| `odometro_fin` | número o `null` | No | Lo mismo al terminar. Falta si el recorrido sigue en curso |
| `km` | número | No | Kilómetros por GPS según la app, con 2 decimales. El visor no lo usa: los vuelve a calcular con `puntos` |
| `paradas` | lista | Sí | Lo que marcó el chofer, por hora. Puede ser `[]` |
| `planes` | lista | Sí | Rutas de reparto hechas durante el recorrido. `[]` si fue libre |
| `puntos` | lista | Sí | Lecturas del GPS, por hora. Puede ser `[]` |

### Cada parada marcada (`viajes[].paradas`)

| Campo | Tipo | Obligatorio | Significado |
|---|---|---|---|
| `id` | texto | No | Único dentro del recorrido. Para una parada de una ruta es `<id de la ruta>/<pedido>`; para las demás, la app usa la hora en milisegundos |
| `hora` | entero (ms) | Sí | Cuándo se marcó |
| `tipo` | texto | Sí | `orden` (entrega de una orden) o `libre` (cualquier otra parada) |
| `plataforma` | texto | No | Tienda de la orden; `""` si es libre |
| `orden` | texto | Si es `orden` | Número de la orden; `""` si es libre |
| `estado` | texto | Si es `orden` | `entregado`, `no entregado` o `""`. Las libres llevan `""`, salvo las de un viaje directo, que sí tienen estado |
| `nota` | texto | No | Lo que escribió el chofer. En una parada libre es el motivo, y su título en el visor |
| `lat`, `lon` | número | No | Dónde estaba al marcarla. **Faltan si no había señal GPS**; el visor usa entonces el punto del recorrido más cercano en hora |
| `precision` | entero | No | Precisión del GPS en **metros**. Falta junto con `lat` y `lon` |
| `ruta`, `pedido` | texto | No | Ruta y pedido planificado a los que corresponde. Faltan si se marcó a mano |

Cuidado: `precision` tiene dos significados. En una parada **planificada** es un texto (`cuadra`, `esquina`…). En una parada **marcada** es un número de metros.

### Cada ruta hecha (`viajes[].planes`)

Es una copia de lo planificado, tomada al empezar la ruta, para compararlo con lo que se hizo.

| Campo | Tipo | Obligatorio | Significado |
|---|---|---|---|
| `ruta` | texto | Sí (`learn.py`) | `id` del archivo de ruta |
| `fecha`, `vehiculo` | texto | No | Los del archivo de ruta. El vehículo real es el del recorrido |
| `km_plan` | número | Sí | `km` del archivo de ruta |
| `almacen` | objeto | Sí | Copiado sin cambios |
| `tramos` | lista | Sí | Copiados sin cambios; el visor dibuja con ellos la ruta planificada |
| `inicio` | entero (ms) | Sí | Cuándo se empezó esta ruta |
| `fin` | entero (ms) | No | Cuándo se terminó. `0` si no consta: cuenta hasta el final del recorrido |
| `paradas` | lista | Sí | Paradas planificadas, sin los datos del cliente |

Cada elemento de `planes[].paradas` lleva, del archivo de ruta, `n`, `pedido`, `plataforma`, `municipio`, `lat`, `lon` y `precision` (el texto). `pedido`, `lat` y `lon` son obligatorios para el visor; `precision`, para `learn.py`; `n` y `municipio` se muestran en la lista de órdenes sin marcar. Además lleva:

- `entrega`: una copia completa de la parada marcada, o `null` si el chofer no la marcó. Las paradas con `entrega` también están en `viajes[].paradas`; al contar entregas, usa solo una de las dos listas.

### Cada punto (`viajes[].puntos`)

Una lista de 4 números, siempre en este orden: `[hora, lat, lon, precision]`, con la hora en milisegundos y la precisión en metros enteros.

La app escribe las lecturas **sin limpiar**. Pide una cada 4 segundos si el vehículo se movió al menos 8 metros, y solo descarta las de precisión peor que 100 m. Por eso, cuando está parado puede haber minutos sin puntos: eso no es un fallo.

### Cada carga (`combustible`)

| Campo | Tipo | Obligatorio | Significado |
|---|---|---|---|
| `id` | texto | Sí | Único para siempre. La app usa `<milisegundos>-<4 caracteres del teléfono>` |
| `fecha` | texto | Sí | Día de la carga |
| `hora` | entero (ms) | No | Cuándo se anotó, o `0` si se anotó otro día y no se sabe la hora |
| `vehiculo` | texto | Sí | Como en el recorrido |
| `chofer` | texto | No | Quién cargó |
| `litros` | número | Sí | Litros |
| `odometro` | número o `null` | No | Lo que marcaba, en km |
| `nota` | texto | No | Observación |

## Formato antiguo: `superzon53-recorrido`

Lo exportaba la app 1.x: una sola ruta por archivo, sin combustible ni odómetro. La app actual no lo escribe. Quien haga un visor puede ignorarlo, salvo que tenga archivos viejos.

| Campo | Tipo | Significado |
|---|---|---|
| `formato` | texto | `superzon53-recorrido`. El visor no comprueba la versión en este formato |
| `enviado` | entero (ms) | Cuándo se envió |
| `ruta`, `vehiculo`, `km_plan`, `almacen`, `tramos` | | Como en `planes` |
| `inicio`, `fin`, `chofer`, `puntos` | | Como en un recorrido. No hay `fecha`: es el día de `inicio` |
| `paradas` | lista | Como `planes[].paradas`: `pedido`, `municipio`, `lat`, `lon`, `precision`… y `entrega` |
| `paradas[].entrega` | objeto o `null` | `estado`, `hora`, `nota` y, si había GPS, `lat`, `lon` y `precision` en metros. Aquí no lleva `id`, `tipo`, `plataforma` ni `orden` |

Para convertirlo al formato actual, el visor crea un recorrido con un solo plan. Cada `entrega` pasa a ser una parada con `id` y `orden` iguales a `pedido`, `plataforma` vacía y `tipo` `orden` (o `libre` si el pedido empieza por `viaje-`).

## Cómo interpreta los datos el visor

Nada de esto es obligatorio, pero con las mismas reglas saldrán las mismas cifras.

**Archivos repetidos.** Un mismo recorrido puede llegar varias veces, por ejemplo primero parcial y después terminado. Se reconoce por `inicio`:

1. El terminado (`fin` distinto de 0) gana al que estaba en curso.
2. Si están iguales, gana el de `enviado` más reciente; si falta `enviado`, se usa la hora final.
3. La copia que gana reemplaza a la otra entera; no se mezclan.

Las cargas de combustible se reconocen por `id`, y vale la del último archivo cargado. Una carga que el chofer borró después de enviarla no desaparece de los archivos anteriores.

**Limpieza del recorrido.** La app y el visor filtran `puntos` igual. Recorriendo la lista en orden, un punto se descarta si:

1. su precisión es peor que 50 m; o
2. está a menos de `max(15, 0.8 × la peor precisión de los dos)` metros del último punto aceptado: es el temblor del GPS con el vehículo parado; o
3. para llegar hasta él habría que ir a más de 35 m/s (126 km/h) desde el último aceptado, contando al menos 1 segundo.

Los kilómetros son la suma de las distancias entre puntos aceptados. La distancia entre dos puntos, en metros, es `hypot(Δlat × 110750, Δlon × 111320 × cos(latitud media))`.

**Recorrido sin terminar.** Se toma como final lo más tarde entre el último punto y `enviado`.

**Paradas sin marcar.** Estar 5 minutos o más en un radio de 60 m cuenta como parada. Se une a una marcada si coinciden en hora (con 2 minutos de margen) y están a menos de 200 m.

**Colores.** Verde: una orden, o una parada sin marcar a menos de 150 m de una orden planificada (sale con `?`). Rojo: otra parada hecha durante una ruta, a más de 150 m del camino y de las paradas planificadas y a 200 m o más del almacén. Amarillo: el resto. Las no entregadas llevan `✕`.

**Aprender direcciones.** `planner/learn.py` guarda el lugar de las entregas con `estado` `entregado`, con coordenadas y con precisión de 30 m o mejor. Si la dirección ya estaba bien ubicada (`confirmada`, `cuadra` o `esquina`) y se marcó a más de 300 m, no la guarda y pide revisarla.

## Versiones y campos desconocidos

- **Al leer, ignora los campos que no conozcas.** La app, el visor y `learn.py` lo hacen así.
- Se puede añadir un campo opcional sin cambiar `version`. Los programas anteriores lo ignorarán, y los nuevos deben funcionar si falta.
- `version` solo sube si un programa anterior entendería mal el archivo: por ejemplo, si se quita un campo obligatorio o cambia una unidad.
- **Rechaza las versiones que no conozcas** con un mensaje claro. La app y el visor solo aceptan `1`.
- Si añades campos propios, ponles un prefijo (`mitienda_turno`) para que no choquen con otros futuros.
- La app no pasa a la jornada los campos que no conoce, salvo los que estén dentro de `almacen` y `tramos`, que se copian enteros.

## Datos personales

| Archivo | Contiene | Cuidado |
|---|---|---|
| Ruta | Nombre, dirección, teléfonos y ubicación de cada cliente, y lo que compró | Enviar solo al chofer que hará la ruta |
| Jornada | Nombre del chofer, vehículo o chapa, notas escritas a mano y todo su recorrido con horas | Enviar solo a la oficina |

La jornada **no** lleva nombres, direcciones escritas ni teléfonos de clientes, a menos que el chofer los escriba en una nota. Sí lleva los números de orden, el municipio y las **coordenadas** de cada entrega, que permiten saber dónde vive alguien. No es un archivo anónimo.

No pongas datos personales en `almacen` ni en `tramos`, porque se copian a la jornada. No subas archivos reales a un repositorio, un foro ni un informe de errores: usa los ejemplos de esta guía.

## Cómo hacer el tuyo

**Un planificador** (escribe rutas)

- [ ] `id` único para cada ruta y salida, solo con letras sin tilde, números y guiones, de 60 caracteres como máximo.
- [ ] `pedido` como texto y sin repetir dentro de la ruta.
- [ ] Un tramo más que paradas, y el último regresa al almacén.
- [ ] `trazo` con 5 decimales y la latitud primero. Decodifica uno y compruébalo.
- [ ] Todos los campos obligatorios, con `""` o `[]` cuando no haya dato.
- [ ] Nada que el chofer no necesite, como carnés de identidad o precios.

**Una app** (lee rutas y escribe jornadas)

- [ ] Comprueba `formato`, `version`, los campos obligatorios y la cantidad de tramos antes de guardar la ruta.
- [ ] Si llega otra vez el mismo `id`, conserva las entregas ya marcadas.
- [ ] Guarda `inicio` en milisegundos, sin redondear, y no lo cambies nunca.
- [ ] Escribe `fin: 0` si el recorrido sigue en curso.
- [ ] Si no hay GPS al marcar una parada, omite `lat`, `lon` y `precision`; no pongas 0.
- [ ] Escribe siempre `viajes`, `combustible`, `paradas`, `planes` y `puntos`, aunque estén vacíos.
- [ ] Exporta los `puntos` sin limpiar y por orden de hora.
- [ ] No copies a la jornada el nombre, la dirección ni el teléfono del cliente.

**Un visor** (lee jornadas)

- [ ] Rechaza otros formatos y versiones con un mensaje claro.
- [ ] Une los archivos repetidos por `inicio`, y el combustible por `id`.
- [ ] Limpia `puntos` antes de dibujar o sumar kilómetros.
- [ ] Acepta paradas sin coordenadas, odómetros `null`, recorridos con `fin` 0 y listas vacías.
- [ ] Muestra las notas y los nombres como texto, nunca como HTML: los escribe otra persona.
- [ ] Lee los archivos en el propio dispositivo, sin enviarlos a un servidor.

Para probar, guarda los dos ejemplos de esta guía. El de jornada se puede cargar en el [visor](https://vestefano.github.io/comercio360-visor/) y debe mostrar un recorrido de unos 2,7 km con 3 paradas.
