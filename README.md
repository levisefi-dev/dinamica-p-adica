# Dinámica $p$-ádica en $\mathbb{P}^1(K)$

![Python](https://img.shields.io/badge/Python-3.14-3776ab?logo=python&logoColor=white)
![Web App](https://img.shields.io/badge/Web%20App-ES%20Modules%20%2B%20BigInt-56cfe1)
![Zero Build](https://img.shields.io/badge/Web%20App-Zero%20Build-4ade80)
![License](https://img.shields.io/badge/License-MIT-ffd166)

**Laboratorio $p$-ádico** es una herramienta modular en **Python** ([`padic_lab/`](padic_lab/)) y **Web ES Modules** ([`webapp/`](webapp/)) para explorar con rigor algebraico y analítico la dinámica discreta de funciones racionales $f \colon \mathbb{P}^1(K) \to \mathbb{P}^1(K)$ sobre extensiones finitas $K / \mathbb{Q}_p$ ($p \ge 2$, ramificación $e \ge 1$, grado residual $f_K \ge 1$).

El sistema combina:
- Aritmética exacta sobre torres canónicas de cuerpos locales (Conway + Eisenstein) y precisión certificada con cotas explícitas de pérdida por paso.
- Diagnóstico exacto de **buena y mala reducción** mediante la resultante homogénea $\operatorname{Res}_{d,d}(F_0, F_1)$ y cambios de carta proyectivos en $\operatorname{PGL}_2(K)$ (zoom estereográfico, inversión y matrices generales).
- Dos vistas enlazadas en paralelo: encaje fractal de Hölder sobre el plano y **grafo funcional** sobre cocientes finitos $\mathbb{P}^1(\mathcal{O}_K/(\pi_K^n))$ (o **grafo ponderado de transición de bolas** en mala reducción).

---

## Galería visual (scripts clásicos)

<p align="center">
  <img src="padic_wallpaper_p7.png" width="46%" alt="Wallpaper fractal p-ádico para p = 7" />
  <img src="padic_dynamics_loxodromic_p5.gif" width="46%" alt="Flujo dipolar loxodrómico sobre P¹(Q₅)" />
</p>
<p align="center">
  <sub>Izquierda: encaje fractal estático de $\mathbb{P}^1(\mathbb{Q}_7)$ generado con <code>Q_p.py</code>. Derecha: flujo dipolar loxodrómico sobre $\mathbb{P}^1(\mathbb{Q}_5)$ generado con <code>Qp_dynamics.py</code>.</sub>
</p>

<p align="center">
  <img src="padic_dynamics_breathing_4cycle_p5.gif" width="32%" alt="Pulso cósmico (ciclo superatractivo de orden 4)" />
  <img src="padic_dynamics_cayley_4cycle_p5.gif" width="32%" alt="Ciclo de Cayley de orden 4" />
  <img src="padic_dynamics_singer_cycle_p5.gif" width="32%" alt="Ciclo de Singer de longitud p+1" />
</p>
<p align="center">
  <sub>De izquierda a derecha: <b>Pulso cósmico</b> $f(z)=\frac{1}{z^2+1}$, <b>Ciclo de Cayley</b> $f(z)=\frac{z-1}{z+1}$ y <b>Ciclo de Singer</b> $f(z)=\frac{z+3}{z}$ para $p=5$.</sub>
</p>

---

## Qué visualiza (y qué **no** visualiza todavía) este laboratorio

### Alcance verificado
- **Cuerpos locales finitos $K / \mathbb{Q}_p$** con $p \ge 2$ (incluyendo $p = 2$), torre canónica $\mathbb{Q}_p \subseteq K_0 \subseteq K$ (polinomio de Conway $g \in \mathbb{Z}[t]$ y polinomio de Eisenstein $E$ con coeficientes exactos en $\mathbb{Q}(\alpha_0)$), normalización $|x|_K = p^{-v_K(x)/e}$ y representantes de Teichmüller, naïf o balanceados (cuando $p > 2$ y $f_K = 1$).
- **Evaluación proyectiva con precisión certificada:** toda cancelación $\gcd(P, Q)$ exacta se elimina al construir $f$; toda pérdida de dígitos en un paso satisface $0 \le v_K(F(x)) \le v_K(\operatorname{Res}_{d,d}(F))$. Cuando la precisión se agota se emite explícitamente `PRECISION_EXHAUSTED` (nunca se rellenan dígitos ficticios ni se teletransporta al origen).
- **Buena y mala reducción y cartas en $\operatorname{PGL}_2(K)$:** conjugación canónica $f^\gamma = \gamma \circ f \circ \gamma^{-1}$ con fórmula homogénea cruda $F^\gamma_{\text{raw}} = A_\gamma \circ F \circ \operatorname{adj}(A_\gamma)$. La inversión $\iota(z) = 1/z$ se calcula como cambio de carta proyectivo $\Phi \circ \iota$ (isometría de la métrica cordal $\rho$), no como una transformación euclidiana sobre el dibujo.
- **Imagen de discos y anillos sobre $\mathbb{C}_p$ frente a $K$:**
  - Para **discos cerrados**, tricotomía exacta tras renormalización de imagen: `DISK`, `COMPLEMENT_OF_DISK` o `ALL_P1`.
  - Para **discos abiertos**, `OPEN_DISK`, `COMPLEMENT_OF_CLOSED_DISK` o `ALL_P1`.
  - Para **anillos** (sin quiebre interior del polígono de Newton), `ANNULUS` (con recentrado $k = 0$ incluido); para mapas constantes, `POINT`.
  - Se distingue explícitamente la imagen geométrica sobre $\mathbb{C}_p$ de los puntos $K$-racionales alcanzados ($f(D(K)) \subseteq f(D)_{\mathbb{C}_p}(K)$ puede ser estricta, p. ej. $z^2$ en $1 + 2\mathbb{Z}_2$), con testigos $K$-racionales certificados por el lema general de Hensel.
- **Grafos en paralelo:** en buena reducción, grafo funcional determinista sobre $\mathbb{P}^1(\mathcal{O}_K/(\pi_K^n))$ con descomposición en ciclos y árboles de preimágenes; en mala reducción, grafo ponderado de transición de bolas diferenciando aristas con testigo en $K$ (`K_CERTIFIED`) y aristas geométricas sobre $\mathbb{C}_p$ (`GEOMETRIC_CP`).
- **Puntos perezosos en una bola (`ElementSource`):** selección de series eventualmente periódicas desde la interfaz (`periodic:v:prefijo:período`, p. ej. `periodic:0::1 = -1/2` en $\mathbb{Q}_3$) con presupuesto explícito de precisión (`PRECISION_BUDGET_EXCEEDED`). `ElementSource.exact()` admite valor exacto para dígitos `naive`, `balanced` y los levantamientos de Teichmüller reconocidos como exactos ($0$, $1$, $-1$ con $p > 2$, y residuos cuyo representante naïf cumple $x^{q-1} = 1$); para otros dígitos de Teichmüller (p. ej. $\omega(2) \notin \mathbb{Q}$ en $\mathbb{Q}_5$, con $\omega(2)^2 = -1$) o fuentes con callback `digit(j)`, `exact()` lanza una excepción y el motor trabaja mediante aproximaciones certificadas `approximate(N)` a demanda.
- **Ciclos cuadráticos modulares (`z² + c mod pᵏ`):** explorador de la órbita de $0$ para $z \mapsto z^2 + c \pmod{p^k}$ (algoritmo de Brent con `BigInt`) y verificación de levantamiento periódico sobre el parámetro exacto $c$ introducido, devolviendo explícitamente uno de tres estados de Hensel evaluados módulo $p^{2k+1}$: `HENSEL_CERTIFIED` (levantamiento certificado en la clase), `HENSEL_NEARBY` (punto periódico cercano certificado) o `HENSEL_NOT_CERTIFIED` (la desigualdad estricta no queda certificada con la precisión disponible; nótese que incluso con $\lambda \equiv 1 \pmod p$ puede existir certificación si $v_p(f^d(a)-a) > 2v_p(\lambda-1)$, como en $p=3, k=1, c=-2$).

### Límites efectivos del motor web (`BigIntEngine`)
Para proteger la fluidez interactiva en navegador, la interfaz impone presupuestos explícitos y deterministas:
- Primo $p \le 97$, ramificación $e \le 8$, grado residual $f_K \le 6$, tamaño del cuerpo residual $q = p^{f_K} \le 1024$.
- Grado formal del mapa racional $d \le 24$, precisión certificada $N \le 24$, iteraciones por órbita $\le 80$, nivel del grafo $n \le 8$ con tope de $250$ vértices y $20\,000$ aristas.
- Nivel del parámetro cuadrático $k \le 12$ y presupuesto temporal del Worker de $12\text{ s}$ (`COMPUTATION_TIME_BUDGET_EXCEEDED`).

### Límites explícitos y hoja de ruta
- **Encaje euclidiano:** el dibujo fractal en $\mathbb{R}^2$ es un **encaje homeomórfico de Hölder** para visualizar la estructura ultramétrica por dígitos; las distancias euclidianas del plano no son isométricas a la métrica cordal $\rho$ ni representan linealmente las bolas de $K$.
- **$\mathbb{C}_p$ y recta proyectiva de Berkovich $\mathsf{P}^1_{\mathrm{Berk}}$:** las interfaces del motor (`MathEngine` y `ProjectiveChart`) y la semántica geométrica de discos/anillos preparan la extensión hacia $\mathbb{C}_p$ y $\mathsf{P}^1_{\mathrm{Berk}}$, pero la visualización completa de puntos de tipo II/III/IV del árbol de Berkovich pertenece a una etapa posterior.
- **Motores nativos C/WASM (PARI/FLINT):** el protocolo versionado del Worker desacopla el motor `BigIntEngine` para enchufar un backend PARI/WASM futuro; actualmente el motor activo en navegador es JavaScript `BigInt` puro.
- **Scripts legados y activos binarios:** [`Q_p.py`](Q_p.py) y [`Qp_dynamics.py`](Qp_dynamics.py) se conservan intactos por compatibilidad; la reorganización de los GIFs/PNGs históricos de la raíz (~75 MB) queda sujeta a decisión con `@levisefi-dev`.

---

## Fundamento matemático

El diseño matemático completo está congelado y auditado en dos documentos:
- [`docs/MATH_CONTRACT.md`](docs/MATH_CONTRACT.md): especificación normativa ratificada (torre Conway–Eisenstein, resultante homogénea, cotas de precisión, conjugación $\operatorname{PGL}_2(K)$, tricotomía de discos cerrados, discos abiertos y anillos, grafos funcionales y de transición, lema general de Hensel y batería de 14 invariantes `T1`–`T14`).
- [`docs/FUNDAMENTOS_SISTEMA.md`](docs/FUNDAMENTOS_SISTEMA.md): motivación geométrica, encaje fractal vs inversión proyectiva, teoría de grafos funcionales (Fan–Liao, Anashin) y puente hacia $\mathbb{C}_p$ y $\mathsf{P}^1_{\mathrm{Berk}}$.
- [`docs/MATHEMATICS.md`](docs/MATHEMATICS.md): notas matemáticas históricas del proyecto original.

---

## Arquitectura modular

```text
dinamica-p-adica/
├── padic_lab/                          # Núcleo Python modular (sin dependencias externas obligatorias)
│   ├── field.py                        # LocalField (Conway + Eisenstein), Approximate, ProjectivePoint
│   ├── algebra.py                      # PGL2, RationalMap, GCD polinómico, Res_{d,d}, parser ASCII/LaTeX
│   ├── dynamics.py                     # Órbitas certificadas, discos/anillos, Hensel, grafos, ElementSource
│   └── presets.py                      # Carga del catálogo compartido shared/presets.json
├── shared/
│   └── presets.json                    # Catálogo declarativo único (53 ejemplos cubriendo T1–T14)
├── webapp/                             # Laboratorio web estático (ES Modules nativos, sin build obligatorio)
│   ├── index.html                      # Vistas: Dinámica, Buena reducción, Ciclos z²+c mod pᵏ
│   ├── style.css                       # Interfaz responsiva y accesible
│   ├── presets.json                    # Copia sincronizada byte a byte para --directory webapp
│   ├── README.md                       # Guía de uso, entrada ASCII/LaTeX y módulos web
│   ├── src/
│   │   ├── core/                       # 100% libre de DOM (field, algebra, latex-parser, dynamics, engines/)
│   │   ├── workers/                    # Web Worker versionado + fallback automático al hilo principal
│   │   ├── projections/                # Carta algebraica PGL2 (chart.js) y encaje de Hölder (fractal-model.js)
│   │   ├── render/                     # Camera2D, DynamicsRenderer (0 rAF en pausa), FunctionalGraphSVG, PNG/JSON
│   │   └── ui/                         # Store + URL compartible, KaTeX seguro (trust:false), validadores exactos
│   └── tests/                          # Contrato JS compartido (Vitest / Node / JSC) + E2E Playwright
├── tests/
│   ├── fixtures/math_contract_cases.json
│   ├── test_math_contract.py           # Suite T1–T14, regresiones y oráculos PARI (cypari2) / SageMath
│   └── run_web_contract.py             # Ejecutor JS autónomo vía JavaScriptCore (macOS)
├── Q_p.py / Qp_dynamics.py             # Scripts clásicos de wallpapers PNG y animaciones GIF
├── docs/                               # MATH_CONTRACT.md, FUNDAMENTOS_SISTEMA.md, MATHEMATICS.md
├── tecnico/                            # CHECKLIST_TECNICO.md y ANALISIS_HERRAMIENTAS.md
├── orquestador/                        # Flujo multiagente (Gemini, Claude Code, Codex)
└── .github/workflows/math-contract.yml # CI (ubuntu-24.04): Python + PARI (cypari2) + Vitest + Playwright
```

---

## Inicio rápido

### Laboratorio Web

Desde la raíz del repositorio (recomendado, idéntico a GitHub Pages):

```bash
python3 -m http.server 8000
# Abrir http://localhost:8000/webapp/
```

También funciona sirviendo directamente `webapp/` gracias al fallback automático hacia `webapp/presets.json`:

```bash
python3 -m http.server 8000 --directory webapp
# Abrir http://localhost:8000/
```

En GitHub Pages (rama `main`, carpeta `/`), el laboratorio se sirve en `https://levisefi-dev.github.io/dinamica-p-adica/webapp/`.

**Entradas y exportación soportadas en la UI:**
- Fórmulas en **ASCII** o **LaTeX** seguro (p. ej. `(z^p-z)/p` o `\frac{z^p-z}{p}`, `\pi_K`, `\alpha_0`), con vista previa KaTeX (`trust: false`, SRI y degradación limpia sin red).
- Coeficientes de polinomios `g` y `E` validados como literales enteros o cadenas racionales exactas (se rechazan decimales de punto flotante antes de llegar al motor).
- Puntos iniciales exactos, `∞` / `inf`, o series periódicas `periodic:v:prefijo:período` (ej. `periodic:0::1`).
- Exportación reproducible en **PNG** (2× del encaje fractal), **SVG** vectorial (grafo funcional/transición) y **JSON** exacto (experimento completo con parámetros y resultados).
- Enlaces compartibles por parámetro `?lab=...` en la URL con validación estricta al cargar.

### Núcleo Python (`padic_lab`)

Requiere únicamente Python 3 estándar (probado en Python 3.14):

```python
from padic_lab import LocalField, parse_rational, functional_graph, orbit

K = LocalField(3)
f = parse_rational("z^2 + 1", K)
G = functional_graph(f, level=2)
res = orbit(f, start=0, steps=6, output_precision=8)
print(f.good_reduction, len(G.cycles), res.losses)
```

### Scripts clásicos (`Q_p.py` y `Qp_dynamics.py`)

```bash
pip install -r requirements.txt
python3 Q_p.py
python3 Qp_dynamics.py --list --p 5
```

---

## Experimentos guiados reproducibles

Todos están disponibles directamente en el selector **Ejemplo** del laboratorio ([`shared/presets.json`](shared/presets.json), 53 configuraciones):

1. **Mala reducción por cancelación en $\infty$ (`T2`, `p = 5`, $f(z) = 5z^2 + z$):** el determinante afín de $(5z^2+z, 1)$ vale $1$, pero la resultante homogénea $\operatorname{Res}_{2,2}(5X^2+XY, Y^2) = 25$ tiene valuación $2$: la reducción $\bar{f}(z) = z$ cae a grado $1 < d = 2$ (mala reducción por cancelación en $\infty$), activando el grafo ponderado de transición de bolas.
2. **Buena reducción potencial en extensión ramificada (`T4`, `p = 3`, $f(z) = pz^3$):** para los escalados $\gamma(z) = z/3^s$, el conjugado es $f^\gamma(w) = 3^{1+2s}w^3$ con $v_3(\operatorname{Res}_{3,3}) = 3|1+2s| \ge 3$ (o equivalentemente $3|1-2s|$ sobre $\zeta_{0,3^s}$ con $\gamma(z) = 3^s z$); más en general, el mínimo único de $\operatorname{ordRes}$ en el espacio de Berkovich está en $\zeta_{0,\sqrt{3}}$ (no $\mathbb{Q}_3$-racional), y por convexidad de $\operatorname{ordRes}$ (Rumely) todo punto de tipo II $\mathbb{Q}_3$-racional tiene valuación $\ge 3$. Al pasar a $K = \mathbb{Q}_3(\sqrt{3})$ ($e = 2$, $E = t^2 - 3$) y aplicar el zoom $m = -1$, el mapa conjugado alcanza buena reducción ($v_K(\operatorname{Res}) = 0$).
3. **Imagen geométrica $\mathbb{C}_p$ frente a puntos $K$-racionales (`T5`, `p = 2`, $f(z) = z^2$ sobre $1 + 2\mathbb{Z}_2$):** la imagen geométrica es el disco cerrado $\overline{D}(1, 2^{-2})$ de grado de Weierstrass $2$, pero sobre $\mathbb{Q}_2$ solo se alcanzan cuadrados impares ($1 \pmod 8$), verificable mediante testigos de Hensel (`9` tiene testigo, `5` no).
4. **Ciclo de Singer parametrizado (`singer_cycle`, $f(z) = (az + c)/z$):** mantiene el deslizador `a` activo con valores por defecto verificados por primo produciendo un único ciclo de longitud $p + 1$ en $\mathbb{P}^1(\mathbb{F}_p)$.
5. **Inversión como cambio de carta (`T14`, `p = 5`, $\iota(z) = 1/z$):** el preset carga el mapa $1/z$ en la carta identidad; al pulsar **Invertir carta** en la pestaña *Buena reducción*, se aplica el cambio de carta $\Phi \circ \iota$ (isometría de la métrica cordal $\rho$) recalculando las coordenadas proyectivas, el grafo y la conjugada $\iota \circ f \circ \iota^{-1}$.

---

## Verificación, pruebas y garantías

### Comandos reproducibles

```bash
# 1. Suite Python (T1–T14, regresiones y sincronía de presets)
python3 -m unittest discover -s tests -v

# 2. Suite JS en macOS sin Node (JavaScriptCore)
python3 tests/run_web_contract.py

# 3. Suite JS y E2E en navegador desde un clon limpio (requiere Node 24+)
cd webapp
npm install
npx playwright install --with-deps chromium
npm test
npm run test:e2e
```

### Cobertura y CI ([`.github/workflows/math-contract.yml`](.github/workflows/math-contract.yml))
- **Disparadores de CI:** se ejecuta en `push` a `luis-version` y en `pull_request` con destino `main` sobre runners `ubuntu-24.04`.
- **Suite interna Python (`unittest`):** cubre `T1`–`T14`, aritmética certificada, `cycle_hensel` en mala reducción, constante `[1:0]`, Teichmüller modular y paridad byte a byte de `shared/presets.json` y `webapp/presets.json`.
- **Oráculos externos (`OptionalOracles`):**
  - **PARI (`cypari2`):** cubre `T1` (ley del determinante y multiplicador en $\infty$), `T2`, `T4` (escalados en $\mathbb{Q}_3$ y buena reducción en $\mathbb{Q}_3(\sqrt{3})$), `T7` y `T12` (caso positivo con un dígito extra en $p=2$ por la pérdida de precisión de $\sqrt{\cdot}$ en $\mathbb{Q}_2$, y caso negativo $x^2-5$) contrastando directamente contra `padic_lab`; es el único oráculo externo de ejecución obligatoria en CI (`pari-oracle`) y se omite localmente cuando `cypari2` no está instalado.
  - **SageMath:** prueba opcional `T1`/`T2` (verificando `DynamicalSystem.conjugate(gamma.adjugate())` y resultante homogénea), ejecutada cuando SageMath está disponible en el entorno.
- **Suite JS y navegador:** contrato compartido `webapp/tests/contract.mjs` (ejecutado localmente vía JavaScriptCore y en CI vía Vitest) más pruebas E2E en Chromium con Playwright.

---

## Referencias

- R. L. Benedetto, *Dynamics in One Non-Archimedean Variable*, GSM 198, AMS, 2019.
- J. H. Silverman, *The Arithmetic of Dynamical Systems*, GTM 241, Springer, 2007.
- A. M. Robert, *A Course in $p$-adic Analysis*, GTM 198, Springer, 2000.
- A.-H. Fan & L. Liao, *On minimal decomposition of $p$-adic polynomial dynamical systems*, Adv. Math. 228 (2011), 2116–2158.
- V. Anashin & A. Khrennikov, *Applied Algebraic Dynamics*, de Gruyter, 2009.

## Licencia

Distribuido bajo licencia [MIT](LICENSE).
