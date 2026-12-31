# Laboratorio Web Interactivo · Dinámica p-ádica (`webapp/`)

Aplicación web estática impulsada por **C++20 compilado a WebAssembly (`wasm/qp_engine.js`, ~192 KB en un solo archivo) + WebGL2**, con *fallback* automático a HTML5 Canvas 2D + `BigInt` en JS puro si WebAssembly o WebGL no están disponibles.

## Ejecución

- **Directo en el navegador:** abre [`index.html`](index.html) con doble clic. Al usar `-sSINGLE_FILE=1` y `<script defer>` sobre el espacio global `window.QpLab`, funciona sin servidor ni errores de CORS.
- **En línea (GitHub Pages):** `https://levisefi-dev.github.io/dinamica-p-adica/webapp/`
- **Con servidor HTTP local (opcional):**
  ```bash
  python -m http.server 8000 --directory .
  ```

## Arquitectura de módulos

| Archivo | Responsabilidad |
| --- | --- |
| `wasm/qp_engine.js` | Motor **C++20 compilado a WebAssembly** con Emscripten (`cpp/build_wasm.bat`): aritmética exacta `uint64_t`/`__uint128_t` hasta `mod p³⁹`, **muestreo adaptativo al viewport (`qp_init_viewport`, `qp_get_viewport_depth`, `qp_get_anchor`)**, parser racional, los 3 modos visuales (Lagrangiano, Cuencas de atracción, Tiempos de escape / Julia), extensión incremental `+1`, inspector de órbitas y enteros grandes decimales `mod pⁿ`. |
| `gl_renderer.js` | Renderizador GPU **WebGL2** (con *fallback* a WebGL1) usando los mismos *shaders* que la app nativa: **ancla `double` (`uAnchor`) para zoom `0.002×`–`10,000,000×`**, **LOD automático en GPU** (evita saturación de puntos comprimidos), interpolación polar/Bézier, *point sprites* luminosos, **brillo y separación multi-escala acumulador vs. drenante adaptativos al zoom** y capa 2D superpuesta para etiquetas nítidas y exportación PNG. |
| `padic.js` | Aritmética modular exacta en `BigInt`, `PadicGeometry` (Teichmüller + dígitos balanceados), esquemas de color y respaldo JS para Canvas 2D. |
| `parser.js` | Tokenizador y parser descendente recursivo **sin `eval`** para funciones racionales en `z`, `p`, `a`, `b`, `c`. |
| `presets.js` | Biblioteca de **15 presets** (incluyendo **Newton cúbico `(2z³+a)/(3z²)`** y ciclo de Singer automático para cada primo `p`). |
| `mandelbrot.js` | Clasificador exacto del espacio de parámetros $c \in \mathbb{P}^1(\mathbb{Q}_p)$ para $f_c(z) = z^2 + c$ (ciclos atractores, ciclos indiferentes con $\lambda \not\equiv 1$ y $\lambda \equiv 1 \bmod p$, escape $|c|_p > 1$, levantamiento de Hensel para período 3 y acceso directo **`−1/p²`**) y `MandelbrotCanvasRenderer`. |
| `renderer.js` | Renderizador HiDPI Canvas 2D (*fallback* si WebGL no está disponible). |
| `app.js` | Arranque asíncrono Wasm + WebGL2 (*fallback* transparente), **zoom adaptativo al viewport** (presupuestos `6K / 25K / 100K` puntos visibles, *debounce* de `110 ms` y lectura `niv D`), modos **`1` / `2` / `3`**, deslizador de iteraciones dinámico (`3..32` / `16..512`), botón **`+1`** extensible y reinicio limpio a `n = 0` al cambiar de vista. |
| `style.css` / `index.html` | Interfaz oscura estilo laboratorio astronómico con controles en vivo y vista dividida. |

## Zoom infinito adaptativo al viewport

- **Rango continuo `0.002×`–`10,000,000×`:** al desplazar o acercar la cámara (`110 ms` de *debounce*), el motor Wasm ejecuta una búsqueda BFS guiada por prioridad que descarta círculos no visibles, expande bajo demanda las capas exteriores del bosque en $\infty$ ($1/p, 1/p^2, 1/p^3, 1/p^4, \dots$) sin recorte circular y refina la vista actual con presupuestos de **`6K / 25K / 100K` puntos visibles** (mostrando la profundidad alcanzada `niv D`).
- **Precisión `double` en ancla (`uAnchor`):** las posiciones enviadas al *vertex shader* se restan en doble precisión respecto al centro visible antes de convertirse a `float32`, eliminando la cuantización a grandes aumentos.
- **LOD en GPU:** el *shader* oculta y desvanece suavemente puntos con espaciado sub-píxel para mantener limpia la vista panorámica y desplegar cada subdisco al acercarse.
- **Verificación automática (`verify_wasm.js`):** a **`500×`** de zoom en `p = 5`, el muestreador alcanza **`niv = 10` con `25,000` puntos exactos** anclados en `(1, 0)`.

## Rendimiento de referencia (WebAssembly en 1 hilo, Node.js)

| Primo | Densidad | Puntos | Cálculo |
| :---: | :---: | :---: | :---: |
| `p = 5` | **Alta** *(defecto)* | `31,125` | Tiempos de escape `(z²−z)/5` (64 it.): **`4 ms`** · Cuencas Newton (48 it.): **`201 ms`** |
| `p = 7` | **Alta** *(defecto)* | `33,565` | Mandelbrot `z²+4905475` (**320 it.**): **`389 ms`** *(detecta `ret_depth ≥ 4`)* |
| `p = 5` | **Máx** | `155,625` | Lagrangiano (6 it.): **`853 ms`** · Cuencas Newton (48 it.): **`998 ms`** |

*(Para `p = 3, 5, 7, 11, 13` en **Media**, el conteo es `2,541–5,625` puntos para arrastre instantáneo de parámetros `a, b, c`.)*

## Cómo recompilar WebAssembly y verificar

```bat
:: Desde la raíz del repositorio (requiere Emscripten en C:\Users\USER\emsdk)
cpp\build_wasm.bat
```

```bash
node --check webapp/padic.js
node --check webapp/parser.js
node --check webapp/presets.js
node --check webapp/mandelbrot.js
node --check webapp/renderer.js
node --check webapp/gl_renderer.js
node --check webapp/app.js
```
