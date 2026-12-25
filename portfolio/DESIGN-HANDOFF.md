# DESIGN-HANDOFF: FLOPs and Scaling-Law Calculator

Ruta: `/web-projects/flops-calculator` (prerenderizada). Código en
`src/app/pages/web-projects/projects/flops-calculator/`. La fase visual está hecha (2026-12-24);
este documento describe el estado resultante y lo que un cambio futuro no debe romper.

## Decisiones de la fase visual

- **Raíl** (`aside.rail`): índice con sección activa (`IntersectionObserver`), resultado del plan y «Copy link». Desde 1000 px es una columna fija; por debajo, una barra superior de unos 91 px con Params, Tokens, FLOP y Cost. `scroll-margin-top` en `flops-shared.css` depende de esa altura.
- **`position: sticky`** exige `overflow-x: clip` en `body` (`src/styles.css`): con `hidden`, `body` es contenedor de scroll y nada queda fijo.
- **Verde `CHART_INK.plan`** = lo del usuario (plan, batch, «This run») en todas las gráficas. **Ámbar** = extrapolación o umbral legal; el fuera de rango va rayado, no relleno.
- **Gráficas a tamaño real**: `elementWidth` mide el contenedor y el viewBox usa esos píxeles, así que 12 px son 12 px. `chart/labels.ts` evita choques de etiquetas (`placeLabels`, `flagRows`, con spec). Por debajo de 520 px el tooltip sale bajo la gráfica.
- **Material de referencia plegado** en `details.fold`: coeficientes, hiperparámetros, supuestos, tablas publicadas y Method.
- **Tour**: franja `sticky` al pie del contenido, plegable. Los pasos 2 y 6 apuntan a los `h3` `#laws` y `#demand`.
- Los `<select>` con opciones de un `@for` usan `[selected]` en la opción: con `[value]` en el `<select>` podían mostrar otra opción que la del estado.

## Pendiente (fuera del encargo visual)

- **Paso 6 del tour.** El texto dice que conviene «a smaller model trained longer», pero con 10T tokens servidos el resultado en pantalla es 448B y 13,7T: mayor y con menos datos que el plan (405B, 15,6T), y solo un 0,56 % menos de cómputo. Hay que revisar el ejemplo o el texto.
- El PNG exportado no lleva leyenda.
- La recarga en caliente de `ng serve` puede dejar el índice sin sección activa; recargar la página lo arregla.

## Vistas y componentes

| Archivo                            | Qué es                                                                                                                                                                                                                                                                             |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `flops-calculator.ts/.html/.css`   | Página: cabecera, ejemplos de un clic, botones de tour, copiar enlace y reiniciar, raíl (`aside.rail`), franja del tour (`aside.tour`) y las seis secciones. Provee `FlopsState`.                                                                                                  |
| `sections/budget-section.*`        | Presupuesto: 4 modos (cómputo, N, D, ambos), selector de ley, estadísticas con banda del 95 %, aviso de extrapolación, tabla de todas las leyes, gráfica N óptimo frente a C, paneles de demanda de inferencia (Sardana) y datos únicos limitados (Muennighoff).                   |
| `sections/loss-section.*`          | Curvas de pérdida frente a C, N o D; superponer leyes; coeficientes editables con «Restore published values».                                                                                                                                                                      |
| `sections/architecture-section.*`  | Preset o arquitectura a mano, parámetros totales y activos, FLOPs por componente (tabla con barras), conteo full/causal, inferencia (prefill/decode), memoria de inferencia y KV cache, gráfica roofline de decode, memoria de entrenamiento.                                      |
| `sections/run-section.*`           | Acelerador, dispositivos, MFU, precisión, fuente del cómputo (plan o arquitectura); tiempo, horas-dispositivo, coste, energía con rango, CO₂; `<details>` de supuestos; regla logarítmica (SVG propio) con modelos y umbrales; tablas de umbrales legales y de modelos publicados. |
| `sections/learning-rate-section.*` | Forma del schedule, pico, warm-up, batch, piso, fase de decay (WSD); gráfica LR frente a paso; tabla de reglas (FIT/LAW/HEURISTIC); tabla de schedules publicados.                                                                                                                 |
| `sections/method-section.*`        | Fórmulas, supuestos, tabla de leyes con fuentes y lo que no se modela. Solo texto.                                                                                                                                                                                                 |
| `chart/log-chart.*`                | Gráfica SVG genérica (ejes log o lineales, series, bandas, regiones fuera de rango, líneas verticales, marcadores, cursor por puntero y teclado, tooltip, readout `aria-live`, tabla de datos en `<details>`, PNG).                                                                |
| `chart/palette.ts`                 | Paleta categórica validada (8 slots) y tintas del SVG en hex.                                                                                                                                                                                                                      |
| `chart/scale.ts`                   | Escalas, ticks y paths (con spec).                                                                                                                                                                                                                                                 |
| `components/quantity-input.ts`     | Campo de texto para cantidades grandes (`3.8e25`, `405B`, `15.6T`) con error accesible. Estilos inline en el componente.                                                                                                                                                           |
| `flops-shared.css`                 | Estilos comunes de las secciones (`.section`, `.grid`, `.panel`, `.stats`, `table.data`, `.warn`, `.note`, `.badge`). Lo cargan todas las secciones por `styleUrls`.                                                                                                               |

La tarjeta de `/web-projects` sale de `WEB_PROJECTS` en `shared/data/portfolio.data.ts` (icono `chart`).

## Gráficas: qué muestran y con qué datos

1. **N óptimo frente a cómputo** (budget). Eje X: C de 10¹⁸ a 10²⁸, log. Eje Y: N, log. Hay 8 series, una por ley y en el orden de `LAWS`, calculadas con `allocate(spec, C)` a partir de los coeficientes editados; la ley «20 tokens» va discontinua por ser heurística. Lleva la banda del 95 % de Epoch (`allocationBand`, 200 juegos bootstrap), que se oculta si se editan los coeficientes de Epoch. La región sombreada es el rango de C ajustado de la ley seleccionada. La línea vertical marca el plan, y los marcadores son GPT-3, Chinchilla, Llama 3.1 405B y DeepSeek-V3 (`REFERENCE_RUNS`; para MoE, los parámetros activos).
2. **Pérdida** (loss). Eje X: C (asignación óptima), N (D fijo del plan) o D (N fijo). Eje Y: pérdida en nats/token, lineal, recortada a [mín − 0,2, mín + 4]. Series: la ley seleccionada y, opcionalmente, las demás leyes con pérdida, discontinuas. La banda del 95 % solo aparece con Epoch sin editar. Regiones: el rango de la variable del eje. Marcador: el plan. Si la ley solo asigna (Llama 3, DeepSeek, 20:1), no se dibuja la gráfica y se muestra un `.warn`.
3. **Roofline de decode** (architecture). Eje X: batch de 1 a 4096, log. Eje Y: tokens/s, log. Tres series: la cota superior, el límite por ancho de banda (discontinua) y el límite por cómputo (discontinua). Datos de `decodeBound` con el acelerador, la precisión y el contexto (prompt + generados) elegidos.
4. **Learning rate frente a paso** (learning-rate). Ejes lineales. X de 0 a totalSteps = D/batchTokens; Y de 0 a 1,08 × pico. La curva es `learningRate(schedule, step)` en 160 puntos.
5. **Regla de cómputo** (run, SVG en la plantilla, no `log-chart`). Eje log de C con modelos de referencia, umbrales vigentes (líneas naranjas discontinuas) y una marca verde para «This run». Su información también está en las dos tablas de debajo.

## Estados

- **Vacío.** Si `log-chart` no tiene ningún valor finito, muestra `.chart-empty` con el texto del input `empty`.
- **Error de entrada.** `quantity-input` muestra el mensaje en `.q-error`, pone `aria-invalid` y no emite el valor: el estado anterior sigue vigente. Los `<input type=number>` ignoran valores no positivos o no finitos.
- **Fuera de rango.** El `.warn[role=status]` de budget enumera cada variable fuera del rango ajustado, con el factor. La columna «In fitted range» de la tabla de leyes lo marca por ley. En las gráficas, el fuera de rango son regiones sombreadas en `CHART_INK.region`. Las reglas de LR extrapoladas llevan «(extrapolated)».
- **Ley sin pérdida.** En la gráfica de pérdida, un `.warn`. En las estadísticas, «not defined». Sardana y Muennighoff piden otra ley.
- **Coeficientes editados.** Un `.warn` dice que la banda se ocultó; la serie lleva «(edited)»; el botón de restaurar está activo.
- **Enlace compartido** (`#s=`). Se lee en un inicializador de campo, se aplica en `afterNextRender` y luego se limpia el hash. Si no se puede leer, quedan los valores por defecto y un mensaje en la región `role=status`.
- **Acelerador sin TDP o sin FP8.** La energía y el CO₂ muestran «unknown»; para FP8 hay una nota y se usa BF16.

## Restricciones que el diseño no debe romper

- No tocar `engine/`, `state/` (salvo textos de `examples.ts` y `tour.ts` si hace falta), ni los specs, constantes o fórmulas.
- **Accesibilidad.** Las gráficas son `<figure>` con `<figcaption>`. El SVG lleva `role="img"`, `tabindex="0"` y `aria-label`; las flechas, Inicio, Fin y Escape mueven el cursor, y el readout `.sr-only[aria-live]` lo anuncia. La tabla de datos en `<details>` es la alternativa textual: no quitarla. Los botones y controles miden 44 px como mínimo. Hay que mantener el `role=status` de la página y los de los avisos.
- **Colores de datos.** Los hex de `chart/palette.ts` están validados (CVD y contraste 3:1 sobre #12121a), y cada color va asignado a una ley por su índice en `LAWS`. Se pueden cambiar si se vuelve a validar la paleta entera contra el nuevo fondo. Van en hex y no en variables CSS para que el PNG exportado (SVG serializado) conserve los colores. No reasignar colores por posición en pantalla.
- **Exportar PNG.** Clona el SVG y elimina los `[data-no-export]` (el cursor). Cualquier estilo que deba salir en el PNG tiene que ir como atributo del SVG, no en CSS.
- **Prerender.** No usar APIs del navegador fuera de `afterNextRender`/`isPlatformBrowser`.
- **Presupuesto.** 8 kB de aviso y 10 kB de error por hoja de estilos minificada. `flops-shared.css` se incluye en cada sección y cuenta por separado en cada una.
- **Honestidad numérica.** Mantener 2-3 cifras significativas (`engine/format.ts`), las bandas, los avisos de extrapolación, las etiquetas fit/heuristic y la nota de que las pérdidas de leyes distintas no son comparables.
- Los ids de sección (`budget`, `loss`, `architecture`, `run`, `learning-rate`, `method`) los usan el índice y el tour (`state/tour.ts`).

## Qué se puede tocar sin riesgo

- Todo el CSS (`*.css`, los estilos inline de `quantity-input`), maquetación, tipografía, espaciado, orden visual y `CHART_INK`, mientras el texto siga siendo legible sobre el fondo.
- Las proporciones del SVG (`H`, `TOP`, `RIGHT`, `BOTTOM` en `log-chart.ts`).
- El marcado de presentación de las plantillas (contenedores, clases, iconos de `<app-icon>`), conservando los controles, sus `label` y los roles ARIA.
- El raíl y la franja del tour, con las restricciones de arriba.
- Los textos de la UI que no son cifras ni fuentes.
