# Fundamento matemático y detalles de implementación

Este documento recoge las decisiones matemáticas y geométricas compartidas por [`Q_p.py`](../Q_p.py), [`Qp_dynamics.py`](../Qp_dynamics.py) y el laboratorio interactivo [`webapp/`](../webapp/).

---

## 1. Partición ultramétrica de $\mathbb{P}^1(\mathbb{Q}_p)$

Sea $p$ un primo impar. Todo elemento no nulo $x \in \mathbb{Q}_p^\times$ se escribe de forma única como $x = p^{v_p(x)} u$ con $v_p(x) \in \mathbb{Z}$ y $u \in \mathbb{Z}_p^\times$. Su valor absoluto $p$-ádico es $|x|_p = p^{-v_p(x)}$ (con $|0|_p = 0$), que satisface la desigualdad ultramétrica:

$$|x + y|_p \le \max(|x|_p, |y|_p).$$

La recta proyectiva $\mathbb{P}^1(\mathbb{Q}_p) = \mathbb{Q}_p \cup \{\infty\}$ se divide de manera natural en tres regiones abiertas y cerradas (*clopen*):

1. **Disco central** $p\mathbb{Z}_p = \{z \in \mathbb{Q}_p : |z|_p < 1\}$ (puntos con $v_p(z) \ge 1$, entorno de $0$).
2. **Anillo unitario** $\mathbb{Z}_p^\times = \{z \in \mathbb{Q}_p : |z|_p = 1\}$ (se descompone en $p - 1$ discos $a_0 + p\mathbb{Z}_p$ con $a_0 \in \mathbb{F}_p^\times$).
3. **Bosque en el infinito** $\{z \in \mathbb{Q}_p : |z|_p > 1\} \cup \{\infty\}$ (imagen de $p\mathbb{Z}_p$ bajo la inversión $w \mapsto 1/w$).

### Coordenadas homogéneas módulo $p^M$

Para evitar divisiones por cero en polos y evaluar $f(\infty)$ de manera exacta, cada punto se representa mediante un par de enteros $(X, Y)$ módulo $p^M$ ($M = 40$ en Python, $M = 24$ para $p \le 5$ y $M = 20$ para $p \ge 7$ en JavaScript `BigInt`), normalizado para que:

$$\min\bigl(v_p(X), v_p(Y)\bigr) = 0.$$

La clasificación de regiones se lee directamente módulo $p$:

- $p \mid X,\; p \nmid Y \implies$ **centro** ($u = X Y^{-1} \bmod p^M \in p\mathbb{Z}_p$).
- $p \nmid X,\; p \nmid Y \implies$ **unidad** ($u = X Y^{-1} \bmod p^M \in \mathbb{Z}_p^\times$).
- $p \nmid X,\; p \mid Y \implies$ **bosque $\infty$** ($w = Y X^{-1} \bmod p^M \in p\mathbb{Z}_p$; si $w = 0$ es exactamente $\infty$).

Un mapa racional $f(z) = P(z)/Q(z)$ de grado $D = \max(\deg P, \deg Q)$ se homogeneiza como:

$$F(X, Y) = \left(\sum_{k=0}^{D} P_k X^k Y^{D-k},\; \sum_{k=0}^{D} Q_k X^k Y^{D-k}\right),$$

y cada iteración aplica $F$ seguida de normalización.

---

## 2. Dígitos balanceados e inmersión de Teichmüller

En lugar de dígitos estándar $\{0, 1, \dots, p-1\}$, se usan **dígitos balanceados** $d_j \in \bigl\{-\lfloor p/2 \rfloor, \dots, 0, \dots, \lfloor p/2 \rfloor\bigr\}$:

$$x = \sum_{j=v}^{\infty} d_j p^j.$$

Sea $g$ la menor raíz primitiva módulo $p$. Para cada residuo no nulo $d \in \mathbb{F}_p^\times$ se asigna una raíz $(p-1)$-ésima de la unidad en $\mathbb{C}$:

$$\tau(d) = \exp\!\left(\frac{2\pi i \, \log_g(d \bmod p)}{p - 1}\right).$$

Para $p = 5$ ($g = 2$) se obtiene:

$$\tau(1) = +1, \quad \tau(2) = +i, \quad \tau(-1) = -1, \quad \tau(-2) = -i.$$

Esta elección satisface dos propiedades fundamentales para todo primo impar $p$:

1. **Simetría impar exacta:** como $-1 \equiv g^{(p-1)/2} \pmod p$, resulta $\tau(-d) = -\tau(d)$, por lo que $\iota(-x) = -\iota(x)$ en las tres regiones de $\mathbb{P}^1(\mathbb{Q}_p)$.
2. **Compatibilidad con la inversión:** como $\log_g(d^{-1}) \equiv -\log_g(d) \pmod{p-1}$, resulta $\tau(d^{-1}) = \overline{\tau(d)} = 1/\tau(d)$. Por ello, las etiquetas del bosque en $\infty$ para $w = a_1 p + O(p^2)$ se ubican exactamente en la dirección $\overline{\tau(a_1)}$.

---

## 3. Empaquetado fractal e inversión exacta de círculos

Cada disco $p$-ádico contiene un subdisco central ($d = 0$) rodeado por $p - 1$ subdiscos orbitales ($d \ne 0$). Para evitar solapamientos en $\mathbb{C}$, el código replica las constantes de empaquetado de `Q_p.py`:

$$\text{factor} = \begin{cases} 1 / \sin\!\bigl(\frac{\pi}{p-1}\bigr) & \text{si } \sin\!\bigl(\frac{\pi}{p-1}\bigr) < 0.5, \\ 2 & \text{en otro caso,} \end{cases}$$

$$\text{scale} = \frac{1}{\text{factor} + 1.05}, \qquad r_{\text{sub}} = r \cdot \text{scale}, \qquad \rho = r_{\text{sub}} \cdot \text{factor}.$$

Para un punto $u \in \mathbb{Z}_p$ con dígitos balanceados $(d_0, d_1, \dots, d_L)$, su centro en $\mathbb{C}$ se obtiene iterando $c_{j} = c_{j-1} + \rho_j \tau(d_j)$ (con $\tau(0) = 0$) partiendo de $c_0 = \tau(d_0)$ (o $c_0 = 0$ si $u \in p\mathbb{Z}_p$) y radio inicial $r_0$ (`0.38` para $p=5$, `0.25` para $p=3, 7, 11$).

### Inversión en el bosque $\infty$

- Para **puntos** $w \in p\mathbb{Z}_p \setminus \{0\}$ con embedding $(z_w, r_w)$:
  $$z_{\infty} = \frac{1}{z_w}, \qquad r_{\infty} = \frac{r_w}{|z_w|^2}$$
  (escala jacobiana exacta $|d(1/z)/dz| = 1/|z|^2$).
- Para **círculos del fondo** en `webapp/padic.js`, la imagen de un círculo $|z - c| = r$ bajo $z \mapsto 1/z$ (cuando $|c| \ne r$) es exactamente otro círculo:
  $$c_{\text{inv}} = \frac{\bar{c}}{|c|^2 - r^2}, \qquad r_{\text{inv}} = \frac{r}{\bigl||c|^2 - r^2\bigr|}.$$
- Los puntos con $w = 0$ ($\infty$ exacto) o $|z_\infty| > 1.25 \cdot \text{limit}$ se anclan sobre un horizonte circular exterior ($1.15 \cdot \text{limit}$) y se desvanecen suavemente durante las transiciones.

---

## 4. Análisis de familias dinámicas destacadas ($p = 5$)

| Familia | Fórmula | Comportamiento en $\mathbb{P}^1(\mathbb{Q}_5)$ |
| --- | --- | --- |
| **Newton** | $\frac{z^2 + 1}{2z}$ | Puntos fijos superatractivos en $\pm 1$ ($v_5(f(z) \mp 1) = 2 v_5(z \mp 1)$); los discos $\pm 2 + 5\mathbb{Z}_5$ caen a $5\mathbb{Z}_5$ en un paso y saltan a $\infty$ en dos pasos; el bosque $v_5(w)=1$ rota por multiplicación $\times 2 \bmod 5$ (ciclo de orden 4). |
| **Newton de Teichmüller** | $\frac{(p-2)z^{p-1} + 1}{(p-1)z^{p-2}}$ | Convergencia cuadrática simultánea en las $p-1$ unidades hacia los representantes de Teichmüller $\omega(1), \dots, \omega(p-1)$. |
| **Ciclo de Cayley** | $\frac{z - 1}{z + 1}$ | Automorfismo de Möbius de orden 4: $0 \to -1 \to \infty \to +1 \to 0$. Las clases $\pm 2$ quedan fijas y giran $90^\circ$ en cada iteración. |
| **Ciclo de Singer** | $\frac{az + c}{z}$ | Se busca $(a, c)$ tal que $f$ sea un único $(p+1)$-ciclo sobre $\mathbb{P}^1(\mathbb{F}_p)$. Para $p = 5$: $f(z) = \frac{z+3}{z}$ recorre $\infty \to 1 \to -1 \to -2 \to 2 \to 0 \to \infty$. |
| **Pulso cósmico** | $\frac{1}{z^2 + 1}$ | Ciclo superatractivo de orden 4 que atraviesa $0$ e $\infty$: $0 \to 1 \to -2 \to \infty \to 0$. |
| **Flujo dipolar loxodrómico** | $\frac{(p+1)z + (p-1)}{(p-1)z + (p+1)}$ | Conjugado a $w \mapsto pw$ mediante la transformación de Cayley: $+1$ es fuente repulsora (multiplicador $1/p$) y $-1$ es sumidero atractor (multiplicador $p$). |
| **Mapa de Lattès** | $\frac{(z^2+1)^2}{4z(z^2-1)}$ | Inducido por la duplicación $[2]$ en la curva elíptica $E : y^2 = x^3 - x$. Envía $\{0, \pm 1\} \to \infty$ y refleja el bosque $\infty$ $180^\circ$ en un ciclo de orden 2. |
| **Herradura de Smale** | $\frac{z^2 - 1}{pz}$ | Mala reducción con expansión uniforme: el disco $1 + 5\mathbb{Z}_5$ se despliega y cubre las 5 clases residuales de $\mathbb{Z}_5$ en un solo paso, generando mezcla caótica. |

---

## 5. Interpolación visual de las trayectorias

Entre iteraciones discretas $n$ y $n+1$ con progreso suavizado $u(s) = 3s^2 - 2s^3$:

- **Saltos $\infty \to \infty$** ($|z_0| > 2.2$ y $|z_1| > 2.2$): interpolación **polar** (radio logarítmico + ángulo más corto), produciendo arcos concéntricos naturales alrededor del origen.
- **Saltos entre regiones** ($|z_1 - z_0| \ge 0.8$): curva de **Bézier cuadrática** con ligera curvatura ortogonal (`±0.14 * (z1 - z0) * i`) para distinguir flujos entrantes y salientes.
- **Contracciones locales** ($|z_1 - z_0| < 0.8$): interpolación lineal directa.

---

## 6. Compilación segura de expresiones racionales

Tanto `Qp_dynamics.py` (usando el módulo estándar `ast` de Python) como `webapp/parser.js` (mediante un parser descendente recursivo propio en JavaScript) **evitan por completo `eval()`**:

1. Tokenizan/parsean enteros, variables permitidas (`z`, `p`, y `a, b, c` en la webapp) y operadores `+ - * / ^ **`.
2. Evalúan el AST sobre pares de polinomios exactos $(P(z), Q(z))$ con coeficientes enteros arbitrarios (`int` en Python, `BigInt` en JS).
3. Cancelan potencias comunes de $z$, dividen por el $\gcd$ global de coeficientes y rechazan denominadores idénticamente nulos o exponentes no constantes / excesivos.
4. Homogeneizan al grado $D = \max(\deg P, \deg Q)$.

---

## 7. Clasificación del Mandelbrot $p$-ádico y discos de radio $1$

En `webapp/mandelbrot.js`, cada parámetro $c \in \mathbb{P}^1(\mathbb{Q}_p)$ se evalúa mediante la órbita crítica $z_0 = 0,\; z_{j+1} = z_j^2 + c$.

### 7.1 ¿Por qué el conjunto de Mandelbrot $p$-ádico es el disco cerrado $\overline{D}(0, 1) = \mathbb{Z}_p$?

Sea $\mathcal{M}_p = \{c \in \mathbb{P}^1(\mathbb{Q}_p) : \{f_c^n(0)\}_{n \ge 0} \text{ es acotada}\}$. Por la desigualdad ultramétrica:

- **Si $|c|_p > 1$ (exterior):** se tiene $|f_c(0)|_p = |c|_p > 1$, y por inducción, puesto que $|z_n^2|_p = |z_n|_p^2 > |c|_p$:
  $$|f_c^{n+1}(0)|_p = |z_n^2 + c|_p = \max(|z_n|_p^2, |c|_p) = |c|_p^{2^n} \xrightarrow[n \to \infty]{} \infty.$$
  Así, **todo** parámetro fuera de $\mathbb{Z}_p$ escapa a $\infty$ desde el primer paso.
- **Si $|c|_p \le 1$ (interior, $c \in \mathbb{Z}_p$):** como $0 \in \mathbb{Z}_p$ y $|z^2 + c|_p \le \max(|z|_p^2, |c|_p) \le 1$ para todo $z \in \mathbb{Z}_p$, la órbita crítica permanece acotada para todo $n$.

En consecuencia, a diferencia del fractal de Mandelbrot complejo, en $\mathbb{Q}_p$ se cumple la igualdad exacta:

$$\mathcal{M}_p = \overline{D}(0, 1) = \mathbb{Z}_p.$$

### 7.2 ¿Por qué las regiones dinámicas son discos abiertos de radio $1$?

Para cualquier $c \in \mathbb{Z}_p$, el polinomio $f_c(z) = z^2 + c$ tiene **buena reducción** sobre $\mathbb{Z}_p$ y su reducción módulo $p$,

$$\bar{f}_{c_0}(z) = z^2 + c_0 \pmod p, \qquad \bar{f}_{c_0} : \mathbb{F}_p \to \mathbb{F}_p,$$

depende **únicamente** de la clase residual $c_0 \equiv c \pmod p$. En la métrica $p$-ádica, fijar el primer dígito $c_0$ define precisamente el **disco abierto de radio $1$**:

$$D(c_0, 1)^- = \{c \in \mathbb{Q}_p : |c - c_0|_p < 1\} = c_0 + p\mathbb{Z}_p = \overline{D}(c_0, p^{-1}).$$

Como consecuencia, la **clasificación cualitativa** —pre-período reducido $\mu$, período $k$ y multiplicador módulo $p$, $\lambda = \prod_{j=0}^{k-1} 2 z_{\mu+j} \bmod p$— es **constante en todo el disco abierto $D(c_0, 1)^-$**:

- **$\mu = 0$ ($\lambda \equiv 0 \pmod p$):** todo el disco de radio $1$ alberga un ciclo atractor de período $k$. Dentro de ese disco, la valoración $v_p(f_c^k(0))$ estratifica una familia de **subdiscos concéntricos anidados** de radios $p^{-1}, p^{-2}, p^{-3}, \dots$ alrededor del **centro superatractor** exacto ($f_c^k(0) = 0$). Para período $3$, dicho centro resuelve $c^3 + 2c^2 + c + 1 = 0$ y (cuando existe raíz simple módulo $p$, p. ej. $p = 5, 7, 11$) se calcula exactamente mediante **levantamiento cuadrático de Newton-Hensel**.
- **$\mu > 0$ ($\lambda \not\equiv 0 \pmod p$):** todo el disco de radio $1$ exhibe **ciclos indiferentes** (con orden multiplicativo $\operatorname{ord}_p(\lambda) > 1$ cuando $\lambda \not\equiv 1 \pmod p$, o tangentes a la identidad módulo $p$ cuando $\lambda \equiv 1 \pmod p$). La valoración $v_p(z_{\mu+k} - z_\mu)$ ilumina de forma análoga subdiscos concéntricos alrededor de los **parámetros estrictamente pre-periódicos** (como $c = -2$: $0 \to -2 \to 2 \to 2$).

Es decir, la visualización de Mandelbrot del laboratorio hace *visible* la naturaleza ultramétrica de $\mathbb{Z}_p$: **cada gran disco coloreado es un disco abierto de radio $1$** con una estructura concéntrica interna gobernada por $v_p$. Además, el explorador calcula los **períodos exactos del ciclo** $(P_1, P_2, P_3)$ módulo $(p, p^2, p^3)$: en los discos atractores el período permanece constante ($k \to k \to k$), mientras que en los discos indiferentes se observa la **multiplicación de período** al refinar la precisión (por ejemplo, en $p = 5$ el disco $c = 2$ salta de $k = 2$ a $P_2 = 2 \cdot \operatorname{ord}_5(2) = 8$, y en $p = 11$ el punto $c = 3$ salta de $k = 3$ a $P_2 = 3 \cdot \operatorname{ord}_{11}(3) = 15$), en marcado contraste analógico con los bulbos satélite del Mandelbrot complejo.

---

## 8. ¿Por qué el caso $2$-ádico ($p = 2$) no admite una visualización análoga?

Aunque el cuerpo $\mathbb{Q}_2$ es matemáticamente tan válido como $\mathbb{Q}_p$ para $p$ impar, la construcción de este proyecto —basada en un subdisco central rodeado de $p - 1$ subdiscos orbitales, dígitos balanceados, raíz primitiva de Teichmüller e inversión $z \mapsto 1/z$— **no puede extenderse de forma análoga a $p = 2$** por tres obstrucciones simultáneas: geométrica, algebraica y dinámica.

### 8.1 Obstrucción geométrica: singularidad del empaquetado en $p - 1 = 1$

La fórmula de empaquetado de `Q_p.py` coloca $p - 1$ círculos orbitales alrededor de $1$ círculo central:

$$\text{factor} = \frac{1}{\sin\!\bigl(\frac{\pi}{p - 1}\bigr)}.$$

Para $p = 2$ se tiene $p - 1 = 1$, por lo que $\sin(\pi / 1) = \sin(\pi) = 0$ y la fórmula presenta una **singularidad**. Incluso si se forzara el caso de respaldo `factor = 2`, habría:

- un único disco unitario $\mathbb{Z}_2^\times = 1 + 2\mathbb{Z}_2$ (sin ningún disco opuesto), y
- un único subdisco orbital junto al central en cada nivel recursivo, colapsando la simetría rotacional en un **peine binario unidimensional completamente asimétrico** (ya en $p = 3$ la geometría se aplana a un segmento horizontal; en $p = 2$ se vuelve una semirrecta).

### 8.2 Obstrucción algebraica: dígitos balanceados, Teichmüller y $\mathbb{Z}_2^\times$

Para todo primo impar $p$, $\mathbb{F}_p^\times$ es cíclico de **orden par** $p - 1$, lo que habilita dos propiedades esenciales del código:

1. **Dígitos balanceados simétricos** $\bigl\{-\frac{p-1}{2}, \dots, 0, \dots, \frac{p-1}{2}\bigr\}$, con $+1 \not\equiv -1 \pmod p$.
2. **Simetría impar exacta** $\tau(-d) = -\tau(d) \implies \iota(-x) = -\iota(x)$.

En $p = 2$ ambas propiedades desaparecen:

- $\mathbb{F}_2^\times = \{1\}$ tiene orden **impar** ($1$), y se cumple $+1 \equiv -1 \pmod 2$.
- No existe conjunto de dígitos balanceados no trivial: $-1$ no es un residuo opuesto a $+1$, sino la cola infinita $-1 = \sum_{j=0}^{\infty} 2^j = \dots 1111_2$.
- Estructuralmente, el grupo de unidades $2$-ádicas es $\mathbb{Z}_2^\times \cong \{\pm 1\} \times (1 + 4\mathbb{Z}_2)$ y **no es topológicamente cíclico**, a diferencia de $\mathbb{Z}_p^\times \cong \mathbb{F}_p^\times \times (1 + p\mathbb{Z}_p)$ para $p$ impar.

### 8.3 Obstrucción dinámica: contracción global de $z^2 + c$ y mala reducción

Incluso si existiera un dibujo análogo, la dinámica de $f_c(z) = z^2 + c$ sobre $\mathbb{Z}_2$ colapsa por completo porque el factor $2$ de la derivada ahora tiene norma $2$-ádica $|2|_2 = \tfrac{1}{2} < 1$:

$$\forall x, y \in \mathbb{Z}_2, \qquad |f_c(x) - f_c(y)|_2 = |x + y|_2 \cdot |x - y|_2.$$

- **Si $c \in 2\mathbb{Z}_2$ (par):** $f_c$ preserva por separado los dos discos $2\mathbb{Z}_2$ y $1 + 2\mathbb{Z}_2$. En cada uno, $|x + y|_2 \le \frac{1}{2}$, así que $f_c$ es una **$\frac{1}{2}$-contracción** en ambos discos. Por el teorema del punto fijo de Banach ultramétrico, $f_c$ tiene exactamente **dos puntos fijos atractores** (uno en $2\mathbb{Z}_2$ y otro en $1 + 2\mathbb{Z}_2$) y **ningún otro ciclo** en $\mathbb{Z}_2$.
- **Si $c \in 1 + 2\mathbb{Z}_2$ (impar):** $f_c$ intercambia $2\mathbb{Z}_2 \leftrightarrow 1 + 2\mathbb{Z}_2$. Para todo $x, y \in 2\mathbb{Z}_2$, la segunda iterada cumple:
  $$|f_c^2(x) - f_c^2(y)|_2 = |f_c(x) + f_c(y)|_2 \cdot |x + y|_2 \cdot |x - y|_2 \le \tfrac{1}{2} \cdot \tfrac{1}{2} \, |x - y|_2 = \tfrac{1}{4} |x - y|_2,$$
  de modo que $f_c^2$ es una **$\frac{1}{4}$-contracción**. Por tanto, $f_c$ posee un **único ciclo atractor de período $2$** en $\mathbb{Z}_2$: no hay puntos fijos, ni ciclos de período $k \ge 3$, ni ciclos indiferentes en $\mathbb{Z}_2$.

Además, varios mapas centrales del repositorio sufren **mala reducción en característica $2$**:

- **Newton** $f(z) = \frac{z^2 + 1}{2z}$ tiene $2$ en el denominador ($|2|_2 = \tfrac{1}{2}$), alterando radicalmente su dinámica.
- **Cayley** $f(z) = \frac{z - 1}{z + 1}$ colapsa a $\frac{z + 1}{z + 1} \equiv 1 \pmod 2$.
- **Lattès** $f(z) = \frac{(z^2 + 1)^2}{4z(z^2 - 1)}$ corresponde a la curva elíptica $y^2 = x^3 - x$, cuyo discriminante es $\Delta = 64 = 2^6$ (mala reducción en $p = 2$).

### 8.4 Alternativas fieles para visualizar $\mathbb{P}^1(\mathbb{Q}_2)$

Para representar $\mathbb{P}^1(\mathbb{Q}_2)$ sin caer en las singularidades anteriores se suelen emplear dos enfoques distintos:

1. **Árbol de Bruhat–Tits $3$-regular ($\mathcal{T}_2$):** cada vértice del árbol tiene grado $p + 1 = 3$ y puede embeberse simétricamente en el **disco hiperbólico de Poincaré**; el conjunto de Cantor $\mathbb{P}^1(\mathbb{Q}_2) = \partial\mathcal{T}_2$ aparece entonces como su frontera ideal con simetría diedral perfecta.
2. **Partición ternaria de primer nivel + subdiscos gemelos:** separar $\{0, 1, \infty\}$ a $120^\circ$ en la raíz y subdividir cada disco recursivamente en **dos subdiscos hermanos lado a lado** (correspondientes a los dígitos $\{0, 1\}$), abandonando la estructura de "núcleo + anillo orbital".

