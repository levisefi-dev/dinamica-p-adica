# Laboratorio Web Interactivo · Dinámica p-ádica (`webapp/`)

Aplicación web estática de **cero dependencias** que renderiza la dinámica exacta de funciones racionales sobre $\mathbb{P}^1(\mathbb{Q}_p)$ a 60 FPS en HTML5 Canvas.

## Ejecución

- **Directo en el navegador:** abre [`index.html`](index.html) con doble clic. Todos los scripts comparten el espacio global `window.QpLab` con `<script defer>` en lugar de ES modules, por lo que funciona correctamente bajo el protocolo `file://` sin errores de CORS.
- **Con servidor HTTP local (opcional):**
  ```bash
  python -m http.server 8000 --directory .
  ```

## Arquitectura de módulos

| Archivo | Responsabilidad |
| --- | --- |
| `padic.js` | Aritmética modular exacta en `BigInt` (`modInv`, `normalizeHomogeneous`), `PadicGeometry` (Teichmüller + dígitos balanceados), 4 esquemas de color (`sectors`, `regions`, `rainbow_inf`, `classic`), inversión exacta de círculos para el fondo, muestreo de densidad variable (`medium`/`high`/`ultra`) y cálculo de órbitas. Exporta también a `module.exports` para pruebas con Node.js. |
| `parser.js` | Tokenizador y parser descendente recursivo **sin `eval`** para funciones racionales en `z`, `p`, `a`, `b`, `c`. Soporta multiplicación implícita (`2z`, `(z-1)(z+1)`), potencias (`^` o `**`) con exponentes constantes (como `z^(p-1)`) y simplificación exacta sobre polinomios `BigInt`. |
| `presets.js` | Biblioteca de 14 presets (5 familias parametrizadas con sliders `a, b, c` y 9 dinámicas clásicas), incluyendo cálculo automático del ciclo de Singer para cada primo `p`. |
| `mandelbrot.js` | Clasificador exacto del espacio de parámetros $c \in \mathbb{P}^1(\mathbb{Q}_p)$ para $f_c(z) = z^2 + c$ (ciclos atractores $k=1,2,3,\ge 4$, ciclos indiferentes con $\lambda \not\equiv 1$ y $\lambda \equiv 1 \bmod p$, y escape $|c|_p > 1$), levantamiento de Hensel para período 3 y renderizador `MandelbrotCanvasRenderer` para la vista a pantalla dividida. |
| `renderer.js` | Renderizador HiDPI Canvas 2D con caché del fondo fractal (`bgCanvas`), interpolación continua con pausa suave en enteros, estelas polares/Bézier, anillos fractales escalados, órbita crítica superpuesta, zoom/paneo, hit-testing para hover/clic de órbitas y exportación a PNG. |
| `app.js` | Estado reactivo de la aplicación, enlace con todos los controles DOM, bucle `requestAnimationFrame` y atajos de teclado. |
| `style.css` | Interfaz oscura estilo laboratorio astronómico con diseño adaptable. |
| `index.html` | Estructura de dos paneles (canvas principal + barra lateral de controles). |

## Rendimiento de referencia (Node.js)

Tiempos de cómputo exacto en `BigInt` para los 14 presets con densidad **Alta** (8 iteraciones / 9 posiciones por bola):

| Primo | Bolas totales | Bolas en `\|z\|ₚ > 1` | Precisión | Peor caso (9 pasos) |
| :---: | :---: | :---: | :---: | :---: |
| `p = 3` | 729 | 486 | `mod p²⁴` | — |
| `p = 5` | 3,125 | 2,500 | `mod p²⁴` | **~42 ms** |
| `p = 7` | 2,401 | 2,058 | `mod p²⁰` | **~23 ms** |
| `p = 11` | 1,331 | 1,210 | `mod p²⁰` | — |

El cambio de esquema de color (`recolorBalls`) tarda **0 ms** y no requiere recalcular órbitas.

## Cómo extender

- **Añadir un preset:** agrega un objeto a `PRESETS` en `presets.js` con `id`, `name`, `expr`, `a`, `b`, `c`, `iters`, `desc` y `legend` (opcionalmente `featured: true` y `chip: "Corto"` para aparecer como acceso rápido).
- **Añadir un esquema de color:** agrega una entrada a `COLOR_SCHEMES` y una rama en `colorForBall` dentro de `padic.js`, más su `<option>` en `index.html`.
- **Verificación de sintaxis:**
  ```bash
  node --check padic.js
  node --check parser.js
  node --check presets.js
  node --check mandelbrot.js
  node --check renderer.js
  node --check app.js
  ```
