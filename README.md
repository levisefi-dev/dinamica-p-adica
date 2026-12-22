# Dinámica p-ádica en $\mathbb{P}^1(\mathbb{Q}_p)$

![Python](https://img.shields.io/badge/Python-3.10%2B-3776ab?logo=python&logoColor=white)
![Web App](https://img.shields.io/badge/Web%20App-HTML5%20Canvas%20%2B%20BigInt-56cfe1)
![Zero Dependencies](https://img.shields.io/badge/Web%20App-Zero%20Dependencies-4ade80)
![License](https://img.shields.io/badge/License-MIT-ffd166)

Visualización fractal, generación de animaciones GIF y laboratorio web interactivo a 60 FPS para estudiar la **dinámica discreta de funciones racionales** $f : \mathbb{P}^1(\mathbb{Q}_p) \to \mathbb{P}^1(\mathbb{Q}_p)$ sobre la recta proyectiva no arquimediana, usando una inmersión estereográfica inspirada en la proyección de $\mathbb{P}^1(\mathbb{C})$.

---

## Galería visual

<p align="center">
  <img src="padic_wallpaper_p7.png" width="46%" alt="Wallpaper fractal p-ádico para p = 7" />
  <img src="padic_dynamics_loxodromic_p5.gif" width="46%" alt="Flujo dipolar loxodrómico sobre P¹(Q₅)" />
</p>
<p align="center">
  <sub>Izquierda: representación fractal estática de $\mathbb{P}^1(\mathbb{Q}_7)$ generada con <code>Q_p.py</code>. Derecha: flujo dipolar loxodrómico ($+1$ repulsor, $-1$ atractor) sobre $\mathbb{P}^1(\mathbb{Q}_5)$.</sub>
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

## Componentes del proyecto

| Componente | Descripción |
| --- | --- |
| [`Q_p.py`](Q_p.py) | Generador original de *wallpapers* fractales de alta resolución de $\mathbb{P}^1(\mathbb{Q}_p)$ en PNG (`matplotlib` + `numpy`). |
| [`Qp_dynamics.py`](Qp_dynamics.py) | Animador CLI en Python con aritmética proyectiva exacta, **14 dinámicas curadas**, compilador AST seguro para fórmulas libres (`--expr`), exportación a GIF optimizado y suite de verificación matemática (`--verify-only`). |
| [`webapp/`](webapp/) | **Laboratorio web interactivo** en HTML5 Canvas a 60 FPS con aritmética exacta `BigInt`, editor de fórmulas en vivo con parámetros `a, b, c`, zoom/paneo, inspector de órbitas y cambio instantáneo de esquemas de color y densidad. **Sin dependencias ni paso de compilación.** |
| [`docs/MATHEMATICS.md`](docs/MATHEMATICS.md) | Notas matemáticas detalladas: partición ultramétrica, dígitos balanceados, inmersión de Teichmüller, inversión exacta de círculos y análisis de las familias dinámicas. |

---

## Fundamento matemático (resumen)

La recta proyectiva $p$-ádica admite una partición natural en tres regiones disjuntas:

$$\mathbb{P}^1(\mathbb{Q}_p) \;=\; \underbrace{p\mathbb{Z}_p}_{|z|_p < 1 \text{ (centro } 0\text{)}} \;\sqcup\; \underbrace{\mathbb{Z}_p^\times}_{|z|_p = 1 \text{ (anillo unitario)}} \;\sqcup\; \underbrace{\bigl(\tfrac{1}{p\mathbb{Z}_p} \cup \{\infty\}\bigr)}_{|z|_p > 1 \text{ (bosque en }\infty\text{)}}$$

1. **Aritmética proyectiva exacta:** cada punto se representa en coordenadas homogéneas $[X : Y] \pmod{p^M}$ normalizadas para que $\min(v_p(X), v_p(Y)) = 0$. Así se evalúan polos y el punto $\infty$ sin errores de punto flotante ni divisiones por cero.
2. **Dígitos balanceados e inmersión de Teichmüller:** usando la menor raíz primitiva $g \bmod p$, cada residuo no nulo $d \in \mathbb{F}_p^\times$ se mapea a $\tau(d) = \exp\!\bigl(\frac{2\pi i \log_g(d)}{p-1}\bigr)$. Esto garantiza simetría impar exacta $\iota(-x) = -\iota(x)$ y compatibilidad algebraica con la inversión compleja $z \mapsto 1/z$.
3. **Proyección estereográfica fractal:** los discos $p\mathbb{Z}_p$ y $\mathbb{Z}_p^\times$ se empaquetan de forma recursiva y el bosque en $\infty$ se obtiene invirtiendo el disco central por $z \mapsto 1/z$.

Consulta la derivación completa y el análisis de cada familia en [`docs/MATHEMATICS.md`](docs/MATHEMATICS.md).

### Discos de radio $1$ y el caso excepcional $p = 2$

- **¿Por qué se ven "discos de radio $1$" en el Mandelbrot $p$-ádico?** Para $f_c(z) = z^2 + c$, todo parámetro con $|c|_p > 1$ escapa a $\infty$, así que el conjunto de Mandelbrot coincide exactamente con $\overline{D}(0, 1) = \mathbb{Z}_p$. Como la reducción $\bar{f}_{c_0}(z) = z^2 + c_0 \bmod p$ solo depende del primer dígito, la clase dinámica ($\mu$, $k$, $\lambda \bmod p$) es **constante en cada disco abierto de radio $1$** ($D(c_0, 1)^- = c_0 + p\mathbb{Z}_p$), estratificado en subdiscos concéntricos hacia centros superatractores o parámetros estrictamente pre-periódicos.
- **¿Por qué $p = 2$ no admite una visualización análoga?** Esta construcción requiere un primo impar $p \ge 3$ por tres razones:
  1. **Geométrica:** en $p = 2$, $p - 1 = 1$, así que el empaquetado `1 / sin(π / (p − 1))` tiene una singularidad y el fractal degenera en un peine asimétrico.
  2. **Algebraica:** $+1 \equiv -1 \pmod 2$, no existen dígitos balanceados ni simetría impar $\iota(-x) = -\iota(x)$, y $\mathbb{Z}_2^\times \cong \{\pm 1\} \times (1 + 4\mathbb{Z}_2)$ no es cíclico.
  3. **Dinámica:** como $|2|_2 = \frac{1}{2}$, $z^2 + c$ es una **contracción global** sobre $\mathbb{Z}_2$ (dos puntos fijos atractores si $c$ es par; un único ciclo atractor de período $2$ si $c$ es impar), y mapas como Newton, Cayley o Lattès presentan mala reducción en característica $2$.

El análisis completo (incluyendo alternativas como el **árbol de Bruhat–Tits $3$-regular** en el disco hiperbólico) está en las [secciones 7 y 8 de `docs/MATHEMATICS.md`](docs/MATHEMATICS.md).

---

## Estructura del repositorio

```text
Q_p/
├── Q_p.py                                    # Generador de wallpapers fractales PNG
├── Qp_dynamics.py                            # Animador CLI de dinámicas racionales a GIF
├── requirements.txt                          # Dependencias Python mínimas
├── LICENSE                                   # Licencia MIT
├── .gitignore
├── README.md
├── docs/
│   └── MATHEMATICS.md                        # Documentación matemática y de implementación
├── webapp/                                   # Laboratorio web interactivo (60 FPS, BigInt)
│   ├── index.html                            # Interfaz principal (abre directo en navegador)
│   ├── style.css                             # Tema oscuro estilo laboratorio astronómico
│   ├── padic.js                              # Motor BigInt, Teichmüller, paletas y muestreo
│   ├── parser.js                             # Compilador seguro (sin eval) con a, b, c, p, z
│   ├── presets.js                            # 14 dinámicas y familias parametrizadas
│   ├── mandelbrot.js                         # Explorador Mandelbrot z²+c y clasificación
│   ├── renderer.js                           # Renderizador Canvas HiDPI, cámara e inspector
│   ├── app.js                                # Estado reactivo, controles y atajos
│   └── README.md                             # Guía técnica del subproyecto web
├── padic_wallpaper_p3.png                    # Ejemplos PNG generados con Q_p.py
├── padic_wallpaper_p7.png
└── padic_dynamics_*.gif                      # Galería de GIFs de ejemplo (p = 5 y p = 7)
```

---

## Inicio rápido

### 1. Laboratorio web interactivo (`webapp/`)

No requiere instalar nada ni ejecutar comandos:

- **Opción directa:** abre [`webapp/index.html`](webapp/index.html) con doble clic en tu navegador (funciona sobre `file://` sin errores de CORS).
- **Opción con servidor local:**
  ```bash
  python -m http.server 8000 --directory webapp
  ```
  y visita `http://localhost:8000`.

### 2. Scripts en Python (`Q_p.py` y `Qp_dynamics.py`)

```bash
pip install -r requirements.txt

# Generar un wallpaper fractal (ajusta p y depth dentro de Q_p.py)
python Q_p.py

# Generar el GIF por defecto (Newton para p = 5)
python Qp_dynamics.py
```

---

## Referencia CLI de `Qp_dynamics.py`

### Opciones principales

| Flag | Descripción |
| --- | --- |
| `--list` | Muestra la tabla de los 14 presets (evaluando la fórmula para `--p`) y sale. |
| `--map <clave>` | Selecciona un preset único (por defecto: `newton`). |
| `--maps <k1> <k2> ...` | Renderiza varios presets consecutivamente en lote. |
| `--all` | Renderiza los 14 presets. |
| `--expr "<fórmula>"` | Compila y anima cualquier función racional propia en `z` y `p` (soporta `^` y `**`, sin `eval`). |
| `--p <primo>` | Primo impar $p \ge 3$ (por defecto: `5`). |
| `--iters <n>` | Número de iteraciones (por defecto: el valor óptimo de cada preset). |
| `--bg-depth <d>` | Profundidad del fractal de fondo (por defecto: `4` para $p=5$, `3` para $p \ge 7$). |
| `--sample-depth <d>` | Profundidad de muestreo de bolas animadas (por defecto: `3` para $p \le 5$, `2` para $p \ge 7$). |
| `--out <ruta>` | Nombre del GIF de salida (modo de un solo mapa). |
| `--out-dir <carpeta>` | Carpeta destino para los GIFs generados (por defecto: `.`). |
| `--verify-only` | Ejecuta únicamente las aserciones matemáticas sin renderizar GIFs. |

### Los 14 presets incluidos

| Clave | Iters | Fórmula | Fenómeno destacado |
| --- | :---: | --- | --- |
| `newton` | 6 | $\frac{z^2+1}{2z}$ | Atractores superatractivos $\pm 1$, $\pm 2 \to 0 \to \infty$ y ciclo 4 en $\infty$ (para $p=5$). |
| `inv_square` | 6 | $\frac{1}{z^2}$ | Intercambio cíclico $0 \leftrightarrow \infty$ e isometría en $\mathbb{Z}_p^\times$. |
| `mobius_3` | 6 | $\frac{1}{1-z}$ | Biyección global de orden 3 ($0 \to 1 \to \infty \to 0$). |
| `julia_bad` | 4 | $\frac{z^2-z}{p}$ | Mala reducción: expansión de discos $p$-ádicos y escape masivo a $\infty$. |
| `cayley_4cycle` | 8 | $\frac{z-1}{z+1}$ | Biyección de orden 4 ($0 \to -1 \to \infty \to +1 \to 0$); $\pm 2$ giran $90^\circ$/paso. |
| `singer_cycle` | 6 | $\frac{az+c}{z}$ | Único $(p+1)$-ciclo que visita todas las regiones de $\mathbb{P}^1(\mathbb{F}_p)$ ($\frac{z+3}{z}$ en $p=5$). |
| `breathing_4cycle` | 8 | $\frac{1}{z^2+1}$ | Ciclo superatractivo de orden 4 que cruza $0$ e $\infty$ (pulso cósmico). |
| `loxodromic` | 6 | $\frac{(p+1)z+(p-1)}{(p-1)z+(p+1)}$ | Flujo dipolar: fuente repulsora en $+1$ ($\times 1/p$) y sumidero atractor en $-1$ ($\times p$). |
| `teichmuller_newton` | 6 | $\frac{(p-2)z^{p-1}+1}{(p-1)z^{p-2}}$ | Newton para $z^{p-1}-1$: todas las unidades colapsan a las raíces de Teichmüller. |
| `odometer` | 6 | $z + 1$ | Máquina de sumar ergódica: ciclo de orden $p$ en $\mathbb{Z}_p$ y cizalla interna en $\infty$. |
| `implosion_2cycle` | 6 | $\frac{z^2-1}{z^2+1}$ | Todo el bosque $\infty$ implosiona hacia el ciclo superatractivo $0 \leftrightarrow -1$. |
| `lattes` | 6 | $\frac{(z^2+1)^2}{4z(z^2-1)}$ | Mapa de Lattès de la curva elíptica $y^2 = x^3 - x$; refleja $\infty$ a $180^\circ$. |
| `horseshoe` | 5 | $\frac{z^2-1}{pz}$ | Herradura de Smale no arquimediana: mezcla caótica de $\pm 1$ sobre $\mathbb{Z}_p$. |
| `basilica` | 6 | $z^2 - 1$ | Ciclo superatractivo $0 \leftrightarrow -1$, remolino indiferente en $-2$ y escape cuadrático. |

### Ejemplos de uso

```bash
# Listar todos los presets evaluados para p = 5
python Qp_dynamics.py --list --p 5

# Verificar matemáticamente los 14 presets y el compilador --expr
python Qp_dynamics.py --verify-only --all

# Generar varios presets en lote
python Qp_dynamics.py --maps cayley_4cycle singer_cycle loxodromic horseshoe --p 5

# Generar todos los presets en una carpeta dedicada
python Qp_dynamics.py --all --p 5 --out-dir galeria_p5

# Animar una función racional personalizada
python Qp_dynamics.py --expr "(z^3 - 1)/(3*z^2)" --p 7 --iters 6 --out newton_cubico_p7.gif
python Qp_dynamics.py --expr "(z^2 + p)/(z^2 - 1)" --p 5 --iters 6
```

---

## Laboratorio web interactivo (`webapp/`)

- **Editor en vivo `f(z)`:** admite `z`, el primo `p`, parámetros `a, b, c`, multiplicación implícita (`2z`, `(z-1)(z+1)`), potencias (`^` o `**`) y validación instantánea con reporte de grado y errores.
- **Sliders en tiempo real (`a, b, c`):** recalculan las órbitas completas en milisegundos (**5–42 ms** en `p = 5` incluso con 3,125 bolas).
- **Esquemas de color instantáneos** (cambian en 0 ms sin reiniciar la animación):
  - **Regiones + lóbulos en $\infty$ *(por defecto)*:** dorado para $|z|_p < 1$, arcoíris vivo para $|z|_p = 1$, y un tono frío distinto para cada lóbulo de $|z|_p > 1$ (con etiquetas individuales `1/p`, `−1/p`, `1/(2p)`, …).
  - **3 Regiones (`|z|<1, =1, >1`):** contraste máximo dorado / magenta / turquesa.
  - **Arcoíris por clase en $\infty$:** alinea el matiz de cada clase residual en unidades y en $\infty$.
  - **Clásico `Q_p.py`:** `magma`, `hsv` y `ocean`.
- **Densidad unificada `(Zₚ e ∞)` con refinamiento automático de polos:** **Media**, **Alta** *(por defecto)* y **Máx** (añade la segunda capa $v_p(1/z)=2$). Además, cualquier disco pequeño de $\mathbb{Z}_p$ que mapea hacia `|z|ₚ > 1` (como `+1` en `1/(1-z)` o `0` en `1/z`) recibe automáticamente un nivel extra de profundidad fractal para llenar densamente el bosque exterior en $\infty$ (p. ej. `2,401` bolas en el disco polo de `p = 7`).
- **Explorador de Mandelbrot $p$-ádico (`Mandelbrot z²+c`):** vista a pantalla dividida con **resolución adaptativa fractal al hacer zoom** (niveles hasta `mod p⁸`, selector **Media / Alta / Ultra** y doble clic para acercar `3.5×` a cualquier subdisco). Clasifica $c \in \mathbb{P}^1(\mathbb{Q}_p)$ (entero grande `BigInt` mod $p^n$) según su órbita crítica con **4 modos de coloración instantáneos**: **por período $k$ (`mod p`)**, **cascada de períodos (`mod p²`)**, **cascada de períodos (`mod p³`)** y **por tipo de ciclo** (atractores, indiferentes con $\lambda \not\equiv 1$, indiferentes con $\lambda \equiv 1$, escape). Al hacer clic en cualquier parámetro $c$ —o editar sus dígitos base-$p$ / puntos notables como el centro de período 3 levantado por Hensel— el canvas derecho anima al instante $f_c(z) = z^2 + c$ con su órbita crítica trazada en dorado.
- **Atajos:** <kbd>Espacio</kbd> Play/Pausa · <kbd>←</kbd>/<kbd>→</kbd> Paso `−1`/`+1` · <kbd>R</kbd> Reiniciar a `n = 0` · <kbd>0</kbd> Encuadrar todo · **Rueda** zoom · **Arrastrar** mover · **Clic en bola** fijar órbita e inspeccionar dígitos $p$-ádicos.

### Experimentos sugeridos

- En **Newton parametrizado** `(z^2 + a)/(b*z + c)`, desliza `a` entre `1`, `-1`, `4` y `5` para observar cuándo las raíces existen en $\mathbb{Z}_5$ (por el lema de Hensel) o se disuelven hacia $\infty$.
- Prueba `1/z` con el esquema **3 Regiones (`|z|<1, =1, >1`)** para ver el intercambio exacto entre el disco dorado $|z|_p < 1$ y el bosque turquesa $|z|_p > 1$.
- En **Familia cuadrática** `z^2 + a*z + b`, mueve `b` de `-1` (basílica `0 ↔ -1`) a `0`, `1`, `2` y `5`.

---

## Despliegue en GitHub Pages

Para publicar el laboratorio web gratis desde tu repositorio:

1. Sube el repositorio a GitHub.
2. Ve a **Settings → Pages**.
3. En **Source**, elige `Deploy from a branch`, rama `main` y carpeta `/` (la raíz).
4. Tu aplicación quedará accesible en `https://levisefi-dev.github.io/dinamica-p-adica/webapp/`.

---

## Verificación y pruebas

```bash
# Suite matemática de Python (14 presets + compilador AST --expr)
python Qp_dynamics.py --verify-only --all

# Comprobación de sintaxis de los módulos JavaScript
node --check webapp/padic.js
node --check webapp/parser.js
node --check webapp/presets.js
node --check webapp/mandelbrot.js
node --check webapp/renderer.js
node --check webapp/app.js
```

---

## Referencias

- J. H. Silverman, *The Arithmetic of Dynamical Systems*, Graduate Texts in Mathematics 241, Springer, 2007.
- R. L. Benedetto, *Dynamics in One Non-Archimedean Variable*, Graduate Studies in Mathematics 198, AMS, 2019.
- A. M. Robert, *A Course in $p$-adic Analysis*, Graduate Texts in Mathematics 198, Springer, 2000.

## Licencia

Distribuido bajo la licencia [MIT](LICENSE).
