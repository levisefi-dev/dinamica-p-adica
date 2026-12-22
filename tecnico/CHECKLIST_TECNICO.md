# Checklist Técnico de Errores, Riesgos y Refactorización Modular

> **Rama de trabajo:** `luis-version` (prohibido integrar a `main` sin aprobación previa vía PR).  
> **Flujo de trabajo asignado:** Implementación por **Codex** · Auditoría técnica por **Gemini** · Cierre en **Auditoría Tripartita** (**Gemini + Claude Code + Codex**).  
> **Estado:** Fase 1 Matemática ratificada (`docs/MATH_CONTRACT.md`) · Fase 2 Técnica aprobada en Ronda 2 (`fase2_tech_v1`: 21/21 tests Python activos + 25/25 tests JS) · Pendiente Fase 3 (Auditoría Tripartita) y limpieza opcional P3 (`TEC-20`, `TEC-23`).

---

## Leyenda de severidad y estado

- **P0 (Crítico / Bloqueante):** Bug silencioso de precisión/álgebra, corrupción de estado o fallo estructural que invalida resultados.
- **P1 (Alto):** Deuda arquitectónica que impide modularizar o cuello de botella severo de rendimiento.
- **P2 (Medio):** Inconsistencias entre Python/JS, bugs de UX o deuda mantenible.
- **P3 (Publicación):** Calidad de entrega, documentación, pruebas, accesibilidad y limpieza del repositorio.

---

## 1. Integridad aritmética, algebraica y de precisión (`P0`–`P1`)

- [x] **`TEC-01` [P0] — Cancelación incompleta de fracciones racionales (`gcd` polinómico ausente)**
  - **Ubicación:** `webapp/parser.js` (`ratSimplify`), `Qp_dynamics.py` (`_rat_simplify`).
  - **Problema:** Solo se cancelan potencias comunes de `z` y el GCD entero de coeficientes, pero no factores polinómicos comunes $\gcd(P(z), Q(z))$. Al deslizar `a, b, c` o escribir expresiones reducibles (ej. `(z^2 - 1)/(z + 1)`), el grado reportado es falso y en las raíces del factor común la evaluación homogénea produce `(0, 0)`.
  - **Criterio de aceptación:** Implementar GCD polinómico primitivo sobre $\mathbb{Z}[z]$ (subresultante / pseudo-división) y verificar reducción exacta en tests unitarios (JS y Python).

- [x] **`TEC-02` [P0] — Pérdida silenciosa de precisión y teletransporte a `0` en `normalizeHomogeneous`**
  - **Ubicación:** `webapp/padic.js` (`normalizeHomogeneous`), `Qp_dynamics.py` (`normalize_homogeneous`).
  - **Problema:**
    1. Reduce `X, Y mod p^prec` antes de dividir por `p^vmin`, rellenando silenciosamente con ceros los `vmin` dígitos más significativos sin descontar la precisión real restante (`prec - vmin`).
    2. Cuando `(X, Y) ≡ (0, 0) (mod p^prec)`, devuelve silenciosamente `[0n, 1n]` (enviando el punto al origen `0` en lugar de reportar indeterminación o pérdida de precisión).
  - **Criterio de aceptación:** Rastrear explícitamente la precisión válida por punto/órbita (o detectar colapso a `(0, 0)`), marcar el estado como indeterminado/precisión agotada y reflejarlo en el inspector sin inventar coordenadas en `0`.

- [x] **`TEC-03` [P0] — Desbordamiento potencial de `Number` y estado global mutable en `exactCyclePeriodMod`**
  - **Ubicación:** `webapp/mandelbrot.js` (`stampTable`, `stepTable`, `exactCyclePeriodMod`, `classifyQuadParam`).
  - **Problema:** Usa tablas `Int32Array` mutables a nivel de módulo (no reentrante) y aritmética `Number` en `(z * z + cMod) % M`. Si se escala a primos o potencias mayores (`p^4`, `p^5`), `z * z` puede superar `Number.MAX_SAFE_INTEGER` y asignar arrays gigantes en memoria.
  - **Criterio de aceptación:** Encapsular estado en contexto instanciable (o algoritmo de Brent/Floyd sin tabla $O(M)$ para módulos grandes) y usar `BigInt` automáticamente cuando $M^2 > 2^{53}-1$.

- [x] **`TEC-04` [P1] — Falta de validación de primalidad en `PadicGeometry` (JS)**
  - **Ubicación:** `webapp/padic.js` (`PadicGeometry` constructor).
  - **Problema:** Solo valida `Number.isInteger(p) && p >= 3`, permitiendo enteros compuestos (ej. `p = 9`), a diferencia de Python que sí verifica primalidad.
  - **Criterio de aceptación:** Validar primalidad explícita (y contemplar `p = 2` solo si la proyección activa lo soporta tras la Fase Matemática).

- [x] **`TEC-05` [P1] — Divergencias silenciosas entre Python (`Qp_dynamics.py`) y JS (`webapp/`)**
  - **Ubicación:** `Qp_dynamics.py` vs `webapp/padic.js`, `webapp/presets.js`, `webapp/parser.js`.
  - **Problema:** Precisiones distintas (`40` vs `24/20`), constantes `limit` distintas (`p = 3, 7`), `findSingerC` en JS restringido a `a = 1` frente a `(a, c)` en Python, y presets/fórmulas duplicados a mano.
  - **Criterio de aceptación:** Definir un catálogo declarativo compartido (JSON) y una batería de pruebas cruzadas que verifiquen identidad de órbitas y parámetros entre Python y JS.

---

## 2. Arquitectura y modularidad (`P1`)

- [x] **`TEC-06` [P1] — Eliminar acoplamiento global `window.QpLab` y migrar a módulos ES**
  - **Ubicación:** `webapp/index.html`, todos los archivos `webapp/*.js`.
  - **Problema:** Orden implícito de `<script defer>`, contaminación de `window.QpLab`, *cache-busting* manual (`?v=2`) y nula verificación estática.
  - **Criterio de aceptación:** Migrar a ES Modules con contratos claros por capa (`core/`, `projections/`, `workers/`, `render/`, `ui/`). Definir estrategia de build reproducible (y bundle offline si se desea conservar apertura local directa).

- [x] **`TEC-07` [P1] — Desacoplar la proyección/embedding visual del motor matemático**
  - **Ubicación:** `webapp/padic.js`, `webapp/mandelbrot.js`, `webapp/renderer.js`, `Qp_dynamics.py`.
  - **Problema:** `PadicGeometry` acopla el empaquetado fractal de `Q_p.py` y los dígitos balanceados con el cálculo de órbitas, el muestreador de Mandelbrot y umbrales fijos en `renderer.js` (`abs0 > 2.2`, `dist >= 0.8`).
  - **Criterio de aceptación:** Definir una interfaz estándar `Projection` (`embedPoint`, `buildBackdrop`, `sampleDomain`, `interpolate`, `hitTest`, `supportedPrimes`) que permita añadir/alternar modelos visuales definidos en la Fase Matemática sin reescribir la UI ni el renderer.

- [x] **`TEC-08` [P1] — Dividir archivos monolíticos (`app.js`, `padic.js`, `mandelbrot.js`, `Qp_dynamics.py`)** *(resuelto en `padic_lab/` y `webapp/src/`; scripts legados `Q_p.py` y `Qp_dynamics.py` conservados sin cambios)*
  - **Ubicación:** `webapp/app.js` (1,103 líneas), `webapp/mandelbrot.js` (927 líneas), `webapp/padic.js` (873 líneas), `Qp_dynamics.py` (1,709 líneas).
  - **Problema:** Mezclan lógica matemática, muestreo, renderizado, gestión de estado, manipulación imperativa de DOM y CLI.
  - **Criterio de aceptación:** Separar cada responsabilidad en módulos pequeños, testeables y con una única razón de cambio (paquete `padic_lab/` en Python y capas limpias en `webapp/src/`).

- [x] **`TEC-09` [P2] — Eliminar duplicación de código entre módulos JS**
  - **Ubicación:**
    - `hsvToRgb` (`padic.js`) vs `hsvToRgbLocal` (`mandelbrot.js`).
    - `toSubscript` (`padic.js`) vs `toSub` (`app.js`).
    - Cámara 2D (`worldToScreen`, `screenToWorld`, `panByScreenDelta`, `zoomAtScreen`) duplicada entre `renderer.js` y `mandelbrot.js`.
  - **Criterio de aceptación:** Extraer utilidades compartidas (`color.js`, `format.js`, `camera2d.js`) con cobertura unitaria.

---

## 3. Bugs de estado, parser y UX (`P1`–`P2`)

- [x] **`TEC-10` [P1] — Estado residual de parámetro `c` al cambiar `p` fuera del modo Mandelbrot**
  - **Ubicación:** `webapp/app.js` (`rebuildGeometry`, `switchMode`).
  - **Problema:** Si se cambia el primo `p` en modo `dynamics` y luego se pasa a `mandelbrot`, `state.mandelCX`/`mandelCY` conserva el residuo `mod p_anterior^prec` y lo reinterpreta `mod p_nuevo^prec`.
  - **Criterio de aceptación:** Normalizar o reiniciar el estado dependiente de `p` de manera consistente al cambiar de primo, independientemente del modo activo.

- [x] **`TEC-11` [P2] — Preset `singer_cycle` rompe la parametrización del slider `a`**
  - **Ubicación:** `webapp/presets.js` (`findSingerC`, `singer_cycle`).
  - **Problema:** `exprForP` reemplaza `a` por un literal fijo en el string de expresión, dejando inactivo el slider `a`, y `findSingerC` solo prueba `a = 1`.
  - **Criterio de aceptación:** Mantener la expresión parametrizada y asignar los valores por defecto `(a, c)` calculados por primo, alineado con Python.

- [x] **`TEC-12` [P2] — Buffers mutables `xPow`/`yPow` en el closure de `evalHomog`**
  - **Ubicación:** `webapp/parser.js` (`compileRational`).
  - **Problema:** `xPow` y `yPow` son arrays mutables compartidos dentro del closure; cualquier uso reentrante o composición `f(g(z))` corrompe resultados.
  - **Criterio de aceptación:** Evaluar mediante esquema de Horner homogéneo sin buffers compartidos mutables (más rápido y completamente puro/reentrante).

- [x] **`TEC-13` [P2] — Tokenizador multi-letra frágil ante futuras funciones**
  - **Ubicación:** `webapp/parser.js` (`tokenize`).
  - **Problema:** Cualquier cadena formada por letras de `{z, p, a, b, c}` se parte en multiplicación implícita (`cab → c * a * b`), impidiendo añadir funciones o constantes con nombre en el futuro.
  - **Criterio de aceptación:** Definir reglas explícitas de tokenización (separar identificadores conocidos/palabras reservadas antes de aplicar multiplicación implícita controlada).

- [x] **`TEC-14` [P2] — Botón `Azar` en Mandelbrot sesgado para `p^n > 10^9`**
  - **Ubicación:** `webapp/app.js` (`btnCRand`).
  - **Problema:** Clampa `span` a `10^9`, impidiendo muestrear uniformemente todo `mod p^12` para `p = 7, 11`.
  - **Criterio de aceptación:** Generar `BigInt` aleatorio uniforme por bloques de bits (usando `crypto.getRandomValues`) en `[0, p^n - 1]`.

- [x] **`TEC-15` [P2] — Comportamiento impreciso del botón paso anterior (`−1`) y sincronización UI**
  - **Ubicación:** `webapp/app.js` (`btnPrev`, `ArrowLeft`, `mandelSpace` vs `mandelRenderer.params`).
  - **Problema:** `Math.floor(state.t - 0.01)` salta de `1.005` a `0` en lugar de `1`; además `app.js` y `mandelRenderer` mantienen referencias separadas al arreglo de puntos.
  - **Criterio de aceptación:** Unificar fuente única de estado y corregir la navegación discreta paso a paso.

---

## 4. Rendimiento y escalabilidad (`P1`–`P2`)

- [x] **`TEC-16` [P1] — Loop `requestAnimationFrame` incondicional a 60 FPS en pausa**
  - **Ubicación:** `webapp/app.js` (`tick`).
  - **Problema:** Redibuja ambos canvases 60 veces/segundo incluso cuando `playing === false` y no hubo cambios de cámara ni interacción, desperdiciando CPU/GPU/batería.
  - **Criterio de aceptación:** Implementar renderizado bajo demanda (*dirty flag* / invalidación explícita) manteniendo el loop activo solo durante animación o interacción continua.

- [x] **`TEC-17` [P1] — Hot-path de Canvas 2D sin batching y con alta presión de GC**
  - **Ubicación:** `webapp/renderer.js` (`render`, `interpolatePoint`), `webapp/mandelbrot.js` (`rebuildCache`).
  - **Problema:** Miles de `beginPath()`/`arc()`/`fill()`/`stroke()`, generación de strings `"rgba(...)"` y tuplas `[wx, wy]` en cada frame.
  - **Criterio de aceptación:** Eliminar asignaciones temporales en el loop de renderizado, agrupar trazos/sprites (o evaluar backend WebGL2 instanciado para partículas/discos) y medir FPS/frame-time en escenario de estrés (`ultra`).

- [x] **`TEC-18` [P1] — Cómputo pesado síncrono en el hilo principal**
  - **Ubicación:** `webapp/padic.js` (`computeOrbits`), `webapp/mandelbrot.js` (`sampleMandelbrotViewport`).
  - **Problema:** Bloquea el hilo principal durante recálculos de alta densidad, grados altos o zooms profundos en Mandelbrot.
  - **Criterio de aceptación:** Ejecutar cálculo de órbitas y muestreo adaptativo en **Web Workers** con cancelación de solicitudes obsoletas (`jobId`) y caché de clasificaciones repetidas.

- [x] **`TEC-19` [P2] — Hit-testing lineal `O(N)` sin índice espacial ni throttling**
  - **Ubicación:** `webapp/renderer.js` (`pickBall`), `webapp/mandelbrot.js` (`pickParam`), `webapp/app.js` (`mousemove`).
  - **Problema:** Barre todos los puntos (hasta 16,000) en cada evento `mousemove`.
  - **Criterio de aceptación:** Limitar hit-testing a 1 vez por frame (`rAF`) e indexar puntos en grilla espacial / quadtree o búsqueda jerárquica por prefijo $p$-ádico.

- [ ] **`TEC-20` [P2] — Rendimiento en Python (`Q_p.py` y `Qp_dynamics.py`)** *(diferido: scripts legados congelados intactos en Fase 2; nuevo núcleo modular en `padic_lab/`)*
  - **Ubicación:** `Q_p.py` (`plot_layer`), `Qp_dynamics.py` (`ProjectivePoint`, `eval_homog`, `update_scene`).
  - **Problema:** `Q_p.py` crea cientos de miles de artistas `ax.plot()`; `Qp_dynamics.py` recomputa `p**prec` repetidamente, evalúa polinomios con potencias por término en vez de Horner, arma segmentos en bucles Python y hace `fig.canvas.draw()` completo por frame sin *blitting*.
  - **Criterio de aceptación:** Vectorizar segmentos con NumPy, cachear `p**prec`, usar Horner y *blitting* en `Qp_dynamics.py`, y migrar `Q_p.py` a `LineCollection` + CLI o integrarlo como módulo.

---

## 5. Calidad, pruebas y versión publicable (`P2`–`P3`)

- [x] **`TEC-21` [P1] — Suite automatizada de pruebas (JS + Python + consistencia cruzada) y CI** *(CI en `.github/workflows/math-contract.yml` en `push` a `luis-version` y `pull_request` hacia `main`: ejecuta Python, oráculo PARI vía `cypari2` sobre `T1/T2/T4/T7/T12`, Vitest y Playwright; oráculo SageMath opcional en local)*
  - **Problema:** Actualmente solo existe `node --check` para JS y `--verify-only` limitado a `p=5` en Python.
  - **Criterio de aceptación:** Agregar tests unitarios (aritmética, GCD polinómico, parser, clasificación, proyecciones, invariantes), verificación cruzada Python ↔ JS y workflow de CI en GitHub Actions.

- [x] **`TEC-22` [P2] — Soporte táctil (`PointerEvents`) y estado compartible por URL**
  - **Ubicación:** `webapp/app.js`.
  - **Problema:** Solo escucha ratón (`mousedown`/`wheel`); no soporta pantallas táctiles ni permite compartir un experimento mediante enlace.
  - **Criterio de aceptación:** Migrar interacción a `PointerEvents` (incluyendo pinch-zoom) y serializar parámetros/modo/fórmula en query/hash de la URL.

- [ ] **`TEC-23` [P3] — Higiene de repositorio y peso de artefactos binarios (~75 MB)** *(pendiente de decisión con `@levisefi-dev` antes del PR)*
  - **Ubicación:** Raíz del repositorio (`padic_dynamics_*.gif`, `padic_wallpaper_*.png`).
  - **Problema:** ~75 MB de GIFs/PNGs versionados en la raíz mezclan salidas generadas con código fuente.
  - **Criterio de aceptación:** Organizar assets curados/ligeros en `assets/` (o GitHub Releases) y documentar su regeneración reproducible.

- [x] **`TEC-24` [P3] — Exportación reproducible (PNG alta resolución / SVG / datos JSON)**
  - **Ubicación:** `webapp/renderer.js`, `webapp/app.js`.
  - **Problema:** Solo permite descargar un PNG del tamaño actual del canvas.
  - **Criterio de aceptación:** Permitir exportar capturas limpias con metadatos del experimento y datos de órbitas inspeccionadas.

---

## 6. Interfaz con la Fase Matemática (ratificada en `docs/MATH_CONTRACT.md`)

> Contrato oficial ratificado por consenso paritario **Gemini ⇄ Claude Code** (`fase1_math_v1`, 0 bloqueos `P0`, 5 ediciones finales `MAT-C1C-01..05` aplicadas). Ver especificación completa en [`docs/MATH_CONTRACT.md`](../docs/MATH_CONTRACT.md).

- [x] **`MAT-INT-01` [P0]** — `LocalField` con torre canónica Conway + Eisenstein ($E$ exacto en $\mathbb{Q}(\alpha_0)$, $p \ge 2$, $e, f_K \ge 1$, $|x|_K = p^{-v_K/e}$), representantes de Teichmüller y modelo único de precisión certificada (*capped-absolute* en $\mathcal{O}_K$ / cordal en $\mathbb{P}^1$) con cota $0 \le v_K(F(x)) \le v_K(\operatorname{Res}_{d,d}(F))$ y error `PRECISION_EXHAUSTED`.
- [x] **`MAT-INT-02` [P0]** — Resultante homogénea $\operatorname{Res}_{d,d}(F_0, F_1)$ sobre $F$ normalizada, conjugación única $f^\gamma = \gamma \circ f \circ \gamma^{-1}$ ($F^\gamma_{\text{raw}} = A_\gamma \circ F \circ \operatorname{adj}(A_\gamma)$), $\iota$ como cambio de carta $\Phi \circ \iota$, y tricotomía exacta de $f(D)_{\mathbb{C}_p}$ (`DISK` / `COMPLEMENT_OF_DISK` / `ALL_P1`) tras renormalización $\sigma$, con distinción $f(D(K)) \subseteq f(D)_{\mathbb{C}_p}(K)$ y anillos (incluido recentrado $k=0$).
- [x] **`MAT-INT-03` [P1]** — Grafos funcionales sobre $\mathbb{P}^1(\mathcal{O}_K/(\pi_K^n))$ en buena reducción, grafo ponderado de transición de bolas en mala reducción (aristas geométricas $\mathbb{C}_p$ vs $K$-certificadas por Hensel), y series perezosas `ElementSource` con certificación de computabilidad.
- [x] **`MAT-INT-04` [P0]** — Batería canónica **`T1`–`T14`** automatizada contra oráculo SageMath/PARI (incluyendo `pz^2+z`, `pz^3` en $\zeta_{0, p^{1/2}}$, $z^2$ en $1+2\mathbb{Z}_2$, `1/(pz)`, $1+z$ en anillo, y `conjugate(adj(A_γ))` en Sage). *(Batería interna `T1`–`T14` verificada localmente en Python y JS; oráculo PARI/`cypari2` sobre `T1/T2/T4/T7/T12` integrado en CI y omitido en este Mac por ausencia local de `cypari2`; oráculo SageMath `T1/T2` opcional cuando Sage está instalado).*
