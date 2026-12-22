# Fundamentos Matemáticos para el Nuevo Visualizador de Dinámica No Arquimediana

> **Propósito:** Documento fundacional que sintetiza la formulación matemática discutida para reconstruir `dinamica-p-adica` como una herramienta modular apta tanto para **investigadores** como para **estudiantes**, sirviendo además como **brief oficial de entrada para la Fase 1 (`Gemini ⇄ Claude Code`)** del orquestador multiagentes.
>
> **Referencia teórica principal:** Robert L. Benedetto, *Dynamics in One Non-Archimedean Variable*, Graduate Studies in Mathematics **198**, AMS, 2019 (complementado por J. H. Silverman, *The Arithmetic of Dynamical Systems*, GTM 241, Springer, 2007).

---

## 1. Objeto de estudio y jerarquía modular de modelos

El sistema estudia la dinámica discreta de funciones racionales

$$f : \mathbb{P}^1(K) \longrightarrow \mathbb{P}^1(K), \qquad f^n = \underbrace{f \circ f \circ \dots \circ f}_{n \text{ veces}},$$

diseñada sobre una **jerarquía modular de cuerpos y espacios** que permita construir y validar primero sobre $K/\mathbb{Q}_p$ y extender limpiamente después hacia $\mathbb{C}_p$ y $\mathsf{P}^1_{\mathrm{Berk}}$:

1. **$\mathbb{Q}_p$ (caso base):** cuerpo de números $p$-ádicos ($p \ge 2$ primo, incluido $p = 2$), con anillo de enteros $\mathcal{O}_{\mathbb{Q}_p} = \mathbb{Z}_p$, ideal maximal $\mathfrak{m} = p\mathbb{Z}_p$, uniformizador $\pi = p$ y campo residual finito $\mathbb{Z}_p/p\mathbb{Z}_p \cong \mathbb{F}_p$.
2. **Extensiones finitas $K/\mathbb{Q}_p$ (objetivo de primera implementación):**
   - Grado $[K : \mathbb{Q}_p] = e \cdot f$, donde $e$ es el índice de ramificación y $f$ el grado de inercia.
   - Anillo de valoración discreta $\mathcal{O}_K$, uniformizador $\pi_K$ con $|\pi_K|_K = p^{-1/e}$, y **campo residual finito** $k_K = \mathcal{O}_K / (\pi_K) \cong \mathbb{F}_q$ con $q = p^f$.
   - Cada bola cerrada $D(a, |\pi_K|^m) = a + \pi_K^m \mathcal{O}_K$ se particiona de forma **finita y exacta** en $q = p^f$ sub-bolas disjuntas $a + c\,\pi_K^m + \pi_K^{m+1}\mathcal{O}_K$ ($c \in \mathcal{R}$, conjunto fijo de representantes de $k_K$).
3. **$\mathbb{C}_p$ (fase posterior — contrato modular listo desde el inicio):** completación de una clausura algebraica $\overline{\mathbb{Q}}_p$. Computacionalmente se aproxima operativamente mediante **torres dinámicas de extensiones finitas** $K_0 \subset K_1 \subset \dots \subset \overline{\mathbb{Q}}_p$ adjuntando las raíces algebraicas necesarias (puntos fijos, periódicos, críticos, polos). Su modelo visual óptimo se definirá en la Fase 1 y fases posteriores.
4. **Recta proyectiva de Berkovich $\mathsf{P}^1_{\mathrm{Berk}}$ (fase posterior — ontología preparada desde el inicio):** espacio analítico compacto y conexo por arcos que completa $\mathbb{P}^1(K)$ / $\mathbb{P}^1(\mathbb{C}_p)$ añadiendo:
   - **Puntos de tipo I:** puntos clásicos $a \in \mathbb{P}^1(\mathbb{C}_p)$.
   - **Puntos de tipo II:** asociados a discos cerrados $D(a, r)$ con $r \in |\mathbb{C}_p^\times|$ (en particular el **punto de Gauss** $\zeta_{0,1}$ correspondiente a $\mathcal{O}_K$), formando el esqueleto del árbol de Bruhat–Tits / espacio hiperbólico $\mathbb{H}_{\mathrm{Berk}}$.
   - **Puntos de tipo III y IV:** discos cerrados de radio $r \notin |\mathbb{C}_p^\times|$ y familias encajadas de intersección vacía.

---

## 2. Topología de $\mathbb{P}^1(K)$, encaje fractal e inversión geométrica

### 2.1 Obstrucción topológica y legitimidad del encaje con inversión
- Al ser $K$ totalmente disconexo y ultramétrico ($\mathcal{O}_K$ homeomorfo al conjunto de Cantor), **no existe un encaje isométrico** de $K$ ni de $\mathbb{P}^1(K)$ en $\mathbb{R}^n$. Cualquier representación topológica en $\mathbb{R}^2$ es necesariamente fractal.
- La recta proyectiva admite la partición ultramétrica tripartita:
  $$\mathbb{P}^1(K) \;=\; \underbrace{\mathfrak{m}_K}_{|z|_K < 1} \;\sqcup\; \underbrace{\mathcal{O}_K^\times}_{|z|_K = 1} \;\sqcup\; \underbrace{\bigl(\mathfrak{m}_K^{-1} \cup \{\infty\}\bigr)}_{|z|_K > 1}.$$
- Usar la **inversión geométrica respecto a la circunferencia unitaria** para mapear el fractal de $\mathfrak{m}_K$ hacia el exterior $\{|z| > 1\}$ dejando $\mathcal{O}_K^\times$ sobre el anillo unitario es una adaptación geométricamente coherente con esta partición (análoga a la proyección estereográfica $\mathbb{P}^1(\mathbb{C}) \to \mathbb{C}$). La asimetría métrica visible entre $0$ e $\infty$ proviene de la carta plana en $\mathbb{R}^2$ (del espacio ambiente), no de una incoherencia de la idea de inversión.
- **Requisito de honestidad visual:** el visualizador debe distinguir explícitamente lo que pertenece a la topología/álgebra intrínseca de $\mathbb{P}^1(K)$ (partición en clopens, valoración, inclusión de discos) frente a las convenciones propias del encaje en $\mathbb{R}^2$ (empaquetado de círculos, curvas de interpolación entre iteraciones discretas).

### 2.2 Dos herramientas de zoom con significado matemático distinto

1. **Zoom Euclidiano (cámara en $\mathbb{R}^2$):**
   - Escala y traslada únicamente la ventana de observación sobre el plano de dibujo.
   - **No modifica** la carta proyectiva, ni las bolas unitarias, ni el exterior. Sirve para inspeccionar detalle visual fijo.

2. **Zoom Estereográfico / Proyectivo (cambio de carta por $\operatorname{PGL}_2(K)$):**
   - Corresponde matemáticamente a un **autohomeomorfismo global** de $\mathbb{P}^1(K)$ dado por una transformación de Möbius $\gamma \in \operatorname{PGL}_2(K)$:
     $$\gamma(z) = \frac{az + b}{cz + d}, \qquad ad - bc \neq 0.$$
   - **Generadores principales:**
     - **Re-normalización sobre una bola cerrada $D(a, |\pi_K|^m)$:**
       $$\gamma_{a, m}(z) = \frac{z - a}{\pi_K^m}.$$
       Lleva biyectivamente $D(a, |\pi_K|^m) \xrightarrow{\sim} \mathcal{O}_K$ (convirtiéndola en el nuevo disco unitario completo) y manda su complemento $\mathbb{P}^1(K) \setminus D(a, |\pi_K|^m)$ al exterior $\{|w|_K > 1\} \cup \{\infty\}$. Es una semejanza afín de razón $|\pi_K|^{-m}$ y en $\mathsf{P}^1_{\mathrm{Berk}}$ traslada el punto de tipo II $\zeta_{a, |\pi_K|^m}$ al punto de Gauss $\zeta_{0,1}$.
     - **Intercambio interior $\leftrightarrow$ exterior:**
       $$\iota(z) = \frac{1}{z} \in \operatorname{PGL}_2(\mathcal{O}_K).$$
       Es una **isometría global** de la métrica esférica cordal $\rho$ en $\mathbb{P}^1(K)$ (el grupo de isometrías de $\rho$ es $\operatorname{PGL}_2(\mathcal{O}_K)$) que intercambia $\mathfrak{m}_K \leftrightarrow \{|z|_K > 1\} \cup \{\infty\}$ preservando $\mathcal{O}_K^\times$.
   - **Acción inducida sobre el visualizador y la dinámica:** si $\Phi : \mathbb{P}^1(K) \hookrightarrow \widehat{\mathbb{C}}$ es el encaje fractal, el zoom estereográfico cambia la carta a $\Phi_\gamma = \Phi \circ \gamma$ (homeomorfismo $\Phi \circ \gamma \circ \Phi^{-1}$ entre imágenes fractales) y **conjuga exactamente** el sistema dinámico a:
     $$f^\gamma = \gamma \circ f \circ \gamma^{-1}.$$
     Esto preserva todos los invariantes dinámicos (períodos, multiplicadores, buena reducción potencial, Fatou/Julia) y permite navegar indefinidamente en profundidad sin colapso numérico del canvas.

---

## 3. Estrategia computacional: de lo analítico a lo algebraico exacto

A diferencia de la dinámica real/compleja, en el mundo no arquimediano muchas propiedades analíticas se reducen a **cálculos algebraicos exactos** (evitando depender de heurísticas flotantes o muestreo ciego). El motor del proyecto debe incorporar estas herramientas de **Benedetto (2019)**:

1. **Simplificación racional exacta:** cancelación mediante $\gcd(P, Q)$ polinómico primitivo sobre $\mathcal{O}_K[z]$ antes de homogeneizar a $F(X, Y)$ de grado $d = \max(\deg P, \deg Q)$.
2. **Buena reducción, mala reducción y buena reducción potencial:**
   - Normalizando $f = P/Q$ con coeficientes en $\mathcal{O}_K$ y $\min v_K(\text{coef}) = 0$:
     - **Buena reducción** (en el punto de Gauss $\zeta_{0,1}$) $\iff$ $v_K(\operatorname{Res}(P, Q)) = 0$ $\iff$ $\deg(\bar{f}) = \deg(f)$, donde $\bar{f} : \mathbb{P}^1(k_K) \to \mathbb{P}^1(k_K)$ es la reducción módulo $\pi_K$.
     - **Buena reducción potencial:** existe $\gamma \in \operatorname{PGL}_2(\overline{K})$ tal que $f^\gamma$ tiene buena reducción (explorable directamente mediante el zoom proyectivo $\gamma$).
   - **Dos interfaces dedicadas:**
     - **Interfaz 1 (Dinámica):** exploración de órbitas de puntos y subconjuntos, zoom euclidiano y proyectivo, inspector simbólico.
     - **Interfaz 2 (Buena Reducción y Estructura Algebraica):** visualización explícita de la reducción $\bar{f}$ sobre $\mathbb{P}^1(k_K)$, valoración de la resultante $v_K(\operatorname{Res}(P, Q))$, lugares de cancelación/mala reducción y efecto de conjugaciones $\gamma \in \operatorname{PGL}_2(K)$.
3. **Órbita exacta de un punto $x_0 \in \mathbb{P}^1(K)$ (incluyendo series convergentes):**
   - Gracias a la finitud de $k_K \cong \mathbb{F}_q$, un punto dentro de cualquier bola $D(a, |\pi_K|^m)$ debe poder seleccionarse:
     - por prefijo finito de dígitos en $\mathcal{R}$,
     - como elemento racional o algebraico exacto (ej. levantado por **Hensel** bajo demanda), o
     - como **serie convergente $\pi_K$-ádica perezosa (*lazy*)** $x = \sum_{j=v}^{\infty} c_j \pi_K^j$ definida por una regla/periodicidad de dígitos $c_j \in \mathcal{R}$.
   - La aritmética debe usar **precisión certificada** (*capped-relative* $O(\pi_K^N)$): si una cancelación (mala reducción o cercanía a un polo) consume dígitos, el motor solicita más precisión al generador o **informa explícitamente la pérdida de precisión** en lugar de rellenar ceros falsos o enviar el punto a $0$.
4. **Órbita exacta de un subconjunto (discos y anillos — Benedetto, Caps. 2–4):**
   - Los discos cerrados $D(a, r)$ y abiertos $D(a, r)^-$ (y anillos $A(a; r_1, r_2)$) son objetos de primera clase (`DomainObject`).
   - Para calcular $f(D(a, |\pi_K|^m))$ se reescribe $f(a + \pi_K^m t)$ en la variable local $t \in \mathcal{O}_K$ y, mediante **valuaciones de coeficientes, polígonos de Newton y preparación de Weierstrass**, se determina algebraicamente:
     - si hay polos de $f$ dentro de $D$,
     - si $f(D)$ es un disco exacto $D(f(a), R)$ (con su radio real $R$ y su **grado de Weierstrass** $d_{\mathrm{W}}$), o un complemento de discos / todo $\mathbb{P}^1(K)$.
   - **Nota de compatibilidad futura:** esta representación de `ClosedDisk` como objeto de primera clase coincide exactamente con los **puntos de tipo II** de $\mathsf{P}^1_{\mathrm{Berk}}$, dejando el puente directo hacia Berkovich.
5. **Análisis dinámico de ciclos, multiplicadores y conjuntos de Fatou/Julia (Benedetto, Caps. 4–10):**
   - Búsqueda y levantamiento de puntos fijos/periódicos en $K$ (y detección de raíces en extensiones de $K$ vía polígonos de Newton / factorización en $k_K[z]$).
   - Clasificación rigurosa por multiplicador $\lambda = (f^k)'(z_0)$: **atractor** ($|\lambda|_K < 1$), **indiferente** ($|\lambda|_K = 1$), **repulsor** ($|\lambda|_K > 1$).
   - Distinguir explícitamente entre dinámica en los cocientes finitos $\mathbb{Z}/p^k\mathbb{Z}$ (o $\mathcal{O}_K / (\pi_K^k)$) y la dinámica verdadera en $\mathbb{P}^1(K)$ / $\mathbb{P}^1(\mathbb{C}_p)$.

---

## 4. Modelos de Teoría de Gráficas sobre $k_K \cong \mathbb{F}_q$ y levantamiento $\bmod\,\pi_K^n$

Dado que el campo residual $k_K = \mathcal{O}_K / (\pi_K) \cong \mathbb{F}_q$ ($q = p^f$) es finito, la dinámica reducida y su levantamiento a los cocientes $\mathcal{O}_K/(\pi_K^n)$ admiten representaciones exactas mediante **teoría de gráficas** que complementan en paralelo la vista fractal de $\mathbb{P}^1(K)$:

### 4.1 Tres grafos complementarios (respaldados en la literatura)
1. **Grafo funcional $G(\bar{f})$ sobre $\mathbb{P}^1(\mathbb{F}_q)$ y torre de levantamiento $G(\bar{f}_n)$ (buena reducción):**
   - Cada vértice representa un punto de $\mathbb{P}^1(k_K)$ (una bola maximal de $\mathbb{P}^1(K)$) con una única arista dirigida $u \to \bar{f}(u)$ (*out-degree* $= 1$).
   - Toda componente conexa es exactamente **un ciclo dirigido** (puntos periódicos) con **árboles enraizados entrantes** (puntos preperiódicos / cuencas).
   - Al levantar de nivel $n$ a $n+1$ ($\mathcal{O}_K/(\pi_K^n) \leftarrow \mathcal{O}_K/(\pi_K^{n+1})$), la teoría de **Fan–Liao (2011)** y **Anashin** describe la **descomposición minimal** en $\mathcal{O}_K$ mediante cómo cada ciclo se *preserva*, *crece* (*growing*) o se *divide* (*splitting*), determinado por el multiplicador $\lambda$.
2. **Grafo dirigido de transición de bolas (mala reducción):**
   - Cuando $v_K(\operatorname{Res}(P, Q)) > 0$, existen puntos de indeterminación donde la reducción $\bar{f}$ no está bien definida: el grado de salida en el grafo de bolas deja de ser $1$.
   - Cada bola $D_i$ se conecta mediante aristas ponderadas por **grado local / multiplicidad** a todas las bolas $D_j$ que intersectan la imagen exacta $f(D_i)$ (calculada algebraicamente con `DomainObject` + polígonos de Newton / Weierstrass). Esto vuelve visualmente inmediata la diferencia entre buena reducción (*out-degree* $= 1$) y mala reducción (*explosión* / cobertura múltiple).
3. **Árbol de inclusión de discos / Bruhat–Tits $\mathcal{T}_K$:**
   - La jerarquía de proyecciones $\mathbb{P}^1(\mathcal{O}_K/(\pi_K^{n+1})) \to \mathbb{P}^1(\mathcal{O}_K/(\pi_K^n))$ forma el esqueleto $(q+1)$-regular alrededor de $\zeta_{0,1}$, sirviendo de puente directo hacia el futuro modelo de $\mathsf{P}^1_{\mathrm{Berk}}$.

### 4.2 Referencias clave de teoría de gráficas en dinámica finita y $p$-ádica
- A.-H. Fan & L. Liao, *On minimal decomposition of $p$-adic polynomial dynamical systems*, Advances in Mathematics **228** (2011), 2116–2144 (`arXiv:1010.5583`).
- V. Anashin & A. Khrennikov, *Applied Algebraic Dynamics*, De Gruyter, 2009 (caracterización de ergodicidad y medida de Haar por ciclos únicos $\bmod\,p^n$).
- S. Konyagin, F. Luca, B. Mans, L. Mathieson & I. Shparlinski, *Functional graphs of polynomials over finite fields*, J. Combin. Theory Ser. B **116** (2016), 87–122.
- S. Ugolini, *Functional graphs of rational maps induced by endomorphisms of ordinary elliptic curves over finite fields*, `arXiv:1509.05365` (2015).
- C. Qureshi & L. Reis, *Dynamics of the $a$-map over residually finite Dedekind domains and applications*, `arXiv:1901.01088` (2019).
- A. Ostafe & M. Sha, *Counting dynamical systems over finite fields*, `arXiv:1505.03618` (2015).
- J. Alves Oliveira & F. E. Brochero Martínez, *Dynamics of polynomial maps over finite fields*, `arXiv:2201.00954` (2022).

### 4.3 Sincronización bidireccional en paralelo con el visualizador fractal
- **Panel A (Vista Fractal $\mathbb{P}^1(K)$) ⇄ Panel B (Grafo Funcional / Transición de Bolas):**
  - Seleccionar o hacer *hover* sobre un vértice, ciclo o árbol en el grafo resalta la bola (o unión de bolas) exacta en el plano fractal, y viceversa (*linked brushing*).
  - Al aplicar **zoom estereográfico** $\gamma_{a,m} \in \operatorname{PGL}_2(K)$ en el Panel A, el Panel B actualiza al instante el grafo de la conjugada $\overline{f^\gamma}$ sobre $\mathbb{P}^1(k_K)$ y su valoración de resultante $v_K(\operatorname{Res})$.
  - Un selector de nivel $n = 1, 2, 3\dots$ (o expansión local sobre una componente) permite observar en vivo el **levantamiento de ciclos** (Fan–Liao) sin saturar la pantalla.

---

## 5. Contratos modulares mínimos exigidos a la arquitectura

Para garantizar que las primeras pruebas sobre $\mathbb{Q}_p$ y $K/\mathbb{Q}_p$ escalen sin reescritura a $\mathbb{C}_p$ y $\mathsf{P}^1_{\mathrm{Berk}}$, el diseño debe respetar cinco interfaces desacopladas:

1. `LocalField`: encapsula $(p, e, f, q, \pi_K, k_K)$, aritmética con precisión certificada y puerta `extend(poly)` para torres de extensiones.
2. `ElementSource`: abstrae puntos finitos, racionales, algebraicos (Hensel) y series convergentes *lazy*.
3. `DomainObject`: `Point` (tipo I), `ClosedDisk` (tipo II), `OpenDisk`, `Annulus`.
4. `RationalMapAnalyzer`: GCD polinómico, conjugación $\operatorname{PGL}_2(K)$, resultante, buena reducción, polígono de Newton, imagen exacta de discos $f(D)$ y multiplicadores.
5. `ProjectionAndView`: separa `ProjectiveChart` ($\gamma \in \operatorname{PGL}_2(K)$) del `VisualModel` (encaje fractal + inversión para $K/\mathbb{Q}_p$, y futuras vistas para $\mathbb{C}_p$ y $\mathsf{P}^1_{\mathrm{Berk}}$) y de la cámara euclidiana 2D.

---

## 6. Preguntas abiertas para auditar en Fase 1 (`Gemini ⇄ Claude Code`)

1. ¿Qué criterio computacional exacto adoptar para la detección de polos y cálculo de $f(D)$ cuando $f$ tiene mala reducción sobre un disco $D$ que contiene simultáneamente ceros y polos cercanos?
2. ¿Cómo parametrizar de forma más limpia y ergonómica las extensiones finitas $K/\mathbb{Q}_p$ (inercial, totalmente ramificada por Eisenstein, y composición general $K/\mathbb{Q}_p$) y sus representantes $\mathcal{R}$ de $\mathbb{F}_{p^f}$ en el visualizador fractal?
3. ¿Qué invariantes y batería mínima de casos de prueba (extraídos de Benedetto) deben ser obligatorios en la suite de verificación antes de cualquier publicación?
4. ¿Cómo presentar con total rigor en el visualizador (y en `preparacion-readme/README_BORRADOR.md`) la relación entre la vista fractal con inversión en $\mathbb{R}^2$, el zoom proyectivo $\operatorname{PGL}_2(K)$ y el futuro modelo de $\mathsf{P}^1_{\mathrm{Berk}}$?
