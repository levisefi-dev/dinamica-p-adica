# Análisis de Viabilidad de Herramientas Computacionales y Entrada LaTeX

> **Propósito:** Evaluar la viabilidad técnica, potencia computacional, compatibilidad web/local y modularidad de:
> 1. Motores matemáticos en C (**PARI/GP**, **FLINT**), **SageMath**, **Python** y **WebAssembly (WASM)**.
> 2. Entrada y renderizado matemático en **LaTeX** (**KaTeX**, **MathLive** y compilador LaTeX → AST racional).

---

## 1. Motores computacionales: C (PARI/GP, FLINT), SageMath, Python y WebAssembly

### 1.1 El dilema central de arquitectura
El proyecto busca ser **a la vez**:
- Una **app web interactiva** accesible en 1 clic (GitHub Pages, sin obligar a estudiantes a instalar 5 GB de software).
- Una **herramienta rigurosa para investigadores** capaz de trabajar con extensiones $K/\mathbb{Q}_p$, polígonos de Newton, resultantes, Hensel, factorización en $\mathbb{F}_q[z]$ y precisión $p$-ádica alta sin perder velocidad ni exactitud.

### 1.2 Análisis por tecnología

| Herramienta | Potencia matemática ($K/\mathbb{Q}_p$, $\mathbb{F}_q[z]$, Hensel, Resultante) | Rendimiento | Compatibilidad Web (GitHub Pages) | Compatibilidad Local / Investigación | Veredicto |
| --- | --- | --- | --- | --- | --- |
| **PARI/GP (C)** | **Sobresaliente.** Nativo para $p$-ádicos (`O(p^N)`), extensiones locales (`padicfields`), factorización `factorpadic`, polígonos de Newton, resultantes, aritmética en $\mathbb{F}_q$. | **Muy alto (C nativo)** | **Viable vía Emscripten/WASM** (el equipo oficial de PARI mantiene compilación a WebAssembly, ~2–4 MB gzip). | **Excelente** (`cypari2` en Python o CLI `gp`, ligero ~10 MB). | **Candidato #1** para núcleo C/WASM y backend ligero en Python (`cypari2`). |
| **FLINT (C)** | **Sobresaliente.** `padic`, `qadic` (extensiones no ramificadas $\mathbb{Q}_{p^f}$), polinomios `fmpz_poly` / `fq_poly`, resultantes y GCD polinómico ultrarrápidos. | **Máximo (C optimizado)** | **Viable vía WASM**, pero requiere empaquetar GMP + MPFR + FLINT (build más complejo que PARI). | **Excelente** (`python-flint`, ligero). | **Alternativa sólida** si se prefiere API C pura; más trabajo de build WASM que PARI. |
| **SageMath** | **La más completa** (incluye PARI, FLINT, Berkovich, `Qp`, `Zq`, `ProjectiveSpace`, `DynamicalSystem` con métodos directos de Benedetto/Silverman). | Alto (delega a C/Cython: PARI/FLINT) | **Incompatible con navegador estático.** No corre en WASM ni en GitHub Pages; exige servidor backend dedicado (CoCalc/Docker) con costo de hosting y seguridad. | **Excelente como oráculo de verificación y backend opcional para investigadores.** | **No usar como dependencia obligatoria del cliente web**, pero **SÍ como backend opcional / oráculo de pruebas matemáticas**. |
| **JS/TS (`BigInt`) + Rust/C → WASM propio** | Requiere implementar algoritmos (`gcd` polinómico, Newton polygon, Hensel, $\mathbb{F}_q$); control total sobre precisión certificada y tipos `DomainObject`. | Bueno en `BigInt` para grados bajos; **muy alto** en C/Rust→WASM. | **100% nativo** en GitHub Pages y offline, sin servidor, arranca en milisegundos. | **Portable** (Node/Bun/Browser) y fácil de depurar. | **Excelente como motor base ligero** y capa de abstracción común (`MathEngine` interface). |

### 1.3 Arquitectura recomendada (híbrida y modular por adaptadores de motor)

En lugar de casarse con un único backend rígido, diseñar una **interfaz única `MathEngine`** con backends intercambiables:

```text
                ┌────────────────────────────────────────────┐
                │   Interfaz única: MathEngine (contrato)    │
                │  LocalField · RationalMap · DiskImage ·    │
                │  Resultant · NewtonPolygon · Hensel · PGL2 │
                └─────────────────────┬──────────────────────┘
                                      │
          ┌───────────────────────────┼───────────────────────────┐
          ▼                           ▼                           ▼
┌───────────────────┐     ┌───────────────────────┐     ┌──────────────────────┐
│ Engine A (Default │     │ Engine B (Alto poder  │     │ Engine C (Investig.) │
│   Web inmediato)  │     │  en navegador: WASM)  │     │  Local Python/Bridge │
│ TS/JS BigInt en   │     │  PARI/GP compilado a  │     │  Python + cypari2 /  │
│ Web Worker        │     │  WebAssembly en Worker│     │  SageMath (HTTP/WS)  │
└───────────────────┘     └───────────────────────┘     └──────────────────────┘
```

- **Por qué funciona para ambos públicos:**
  1. **Estudiantes / GitHub Pages (cero instalación):** arranca al instante con `Engine A` (TS/JS `BigInt` en Web Worker, 100% modular, para $\mathbb{Q}_p$ y $K/\mathbb{Q}_p$ básico) y carga progresivamente `Engine B` (**PARI/GP en WASM**) cuando se necesite aritmética pesada en $K/\mathbb{Q}_p$, factorización $p$-ádica o alta precisión.
  2. **Investigadores / trabajo pesado / pruebas de oro:** pueden conectar `Engine C` (servidor local Python con `cypari2` o **SageMath**) usando exactamente la misma interfaz web y usar SageMath/PARI como **oráculo matemático en CI/tests** para certificar que `Engine A` y `Engine B` producen resultados idénticos bit a bit.

---

## 2. Entrada y renderizado matemático en LaTeX (KaTeX vs. MathJax + Editor)

En la tradición matemática, escribir `(z^2 + 1)/(2*z)` en un `<input>` plano se queda corto en cuanto aparecen potencias en $K/\mathbb{Q}_p$, uniformizadores $\pi_K$, coeficientes en $\mathbb{F}_q$ o transformaciones de Möbius.

### 2.1 Comparativa de librerías web para LaTeX

| Componente | Opción recomendada | Alternativa | Motivo técnico |
| --- | --- | --- | --- |
| **Renderizado de fórmulas (HUD, inspector, docs)** | **KaTeX** | MathJax v3 | **KaTeX** es síncrono, ~5–10× más rápido, ligero, ideal para actualizar etiquetas/fórmulas en tiempo real al mover sliders o hacer zoom proyectivo sin parpadeo ni reflujo asíncrono. |
| **Entrada interactiva en LaTeX** | **MathLive** (`<math-field>`) *con modo dual texto LaTeX puro* | `<input>` plano + preview KaTeX | **MathLive** permite teclear LaTeX directo (`\frac{z^2+1}{2z}`, `z^{p-1}`, `\pi`), muestra renderizado visual inmediato (tipo Overleaf/Desmos), ofrece teclado matemático opcional para estudiantes y **permite alternar a edición de código LaTeX crudo** para investigadores. |
| **Compilación LaTeX → AST racional exacto** | **Parser dedicado (LaTeX + ASCII → AST → Polinomios exactos sobre $K$)** | Compute Engine / `eval` | Nunca usar `eval` ni aritmética flotante. Nuestro parser propio (módulo `core/algebra/latex-parser`) acepta **tanto** sintaxis LaTeX (`\frac{...}{...}`, `z^{p-1}`, `\cdot`, `\left( ... \right)`, `\pi`) **como** sintaxis ASCII (`(z^2+1)/(2z)`), produciendo el mismo AST exacto con `BigInt` / elementos de $K$. |

### 2.2 Flujo limpio de entrada matemática
```text
Entrada del usuario (MathLive WYSIWYG o texto LaTeX/ASCII)
        │
        ▼
  latex-normalizer   (\frac{A}{B} -> (A)/(B), \left/\right, \cdot, \pi, ^{...})
        │
        ▼
  AST racional exacto (sin eval, validación de variables/parámetros)
        │
        ├──► Renderizado instantáneo en KaTeX (HUD, conjugación f^γ, reducción f̄)
        └──► Compilación al MathEngine activo (Engine A / PARI-WASM / Sage bridge)
```

---

## 3. Visualización computacional del Grafo Funcional y de Transición de Bolas

Para mostrar en paralelo la dinámica fractal de $\mathbb{P}^1(K)$ y el grafo sobre $\mathbb{P}^1(k_K)$ / $\mathbb{P}^1(\mathcal{O}_K/(\pi_K^n))$ sin degradar rendimiento ni legibilidad:

1. **Descomposición exacta en tiempo lineal (en el `MathEngine` / Worker):**
   - En **buena reducción** (*out-degree* $= 1$): algoritmo $O(V)$ de detección de ciclos + árboles entrantes (calcula longitud de cada ciclo, altura máxima de árbol, multiplicador $\lambda \bmod \pi_K$ y conteo de preimágenes).
   - En **mala reducción** (*out-degree* variable): algoritmo de Tarjan SCC en $O(V + E)$ sobre el multigrafo ponderado de transición de bolas $D_i \to f(D_i)$, destacando vértices de indeterminación.
2. **Layout determinista "Cycle-Backbone + Radial Trees" (no *force-directed* caótico):**
   - Cada ciclo dirigido se dibuja como un polígono regular orientado; los árboles preperiódicos entrantes se despliegan hacia afuera con un **layout radial tipo Reingold–Tilford** en $O(V)$.
   - Ventajas: 100% determinista (no "tiembla" al cambiar parámetros), lee de inmediato ciclos vs. ramas preperiódicas y resalta cambios de topología al conjugar por $\gamma \in \operatorname{PGL}_2(K)$.
3. **Tecnología de renderizado y escalabilidad:**
   - **Hasta ~250 nodos ($n=1$ y levantamientos locales):** módulo propio ligero en **SVG interactivo** (soporte nativo de *hover*, *click*, etiquetas **KaTeX/Math**, y exportación directa a **SVG vectorial publicable** para artículos y clases).
   - **Más de ~250 nodos ($q^n$ grande):** modo **colapsado por componente/ciclo** (resumen estructural + expansión bajo demanda de una componente o sub-bola seleccionada) o fallback a **Canvas 2D** con índice espacial.
4. **Sincronización en paralelo (*Linked Brushing*):**
   - Un único `SelectionStore` compartido entre Panel A (fractal $\mathbb{P}^1(K)$) y Panel B (grafo funcional/transición) sincroniza el resaltado de bolas, ciclos, árboles y el zoom estereográfico $\gamma \in \operatorname{PGL}_2(K)$ sin recalcular el motor completo al hacer *hover*.

---

## 4. Stack modular propuesto para mayor control

1. **Lenguaje y empaquetado web:** **TypeScript** (o JS con JSDoc estricto) + **Vite** (ES Modules nativos, Web Workers sin dolor, carga limpia de WASM y KaTeX, build estático directo a GitHub Pages).
2. **Pruebas y verificación:** **Vitest** (tests unitarios y *property-based testing* en JS/TS) + **pytest** (oráculo Python / `cypari2` / SageMath opcional) con fixtures compartidos JSON.
3. **Renderizado:** **Canvas 2D optimizado con dirty-flag** (para HUD/overlays/árboles y vistas ligeras) + backend opcional **WebGL2** instanciado cuando la densidad de discos/bolas crezca.
4. **Entrada/Salida matemática:** **KaTeX** (display) + **MathLive** o input LaTeX con preview KaTeX + parser LaTeX/ASCII exacto propio.
5. **Política de dependencias:** cero frameworks pesados de aplicación (sin React/Next.js innecesarios salvo que la UI crezca mucho; componentes Web estándar o capa UI mínima desacoplada), priorizando que `core/` sea **100% agnóstico del navegador y del DOM**.
