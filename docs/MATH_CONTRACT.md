# Contrato Matemático Oficial (`docs/MATH_CONTRACT.md`)

> **Estado:** **RATIFICADO POR CONSENSO PARITARIO (`Gemini ⇄ Claude Code`, Fase 1 — `run_id=fase1_math_v1`)**  
> **Verificación:** 0 bloqueos `P0`; todas las correcciones de Fase 1B (`MAT-AUD-G01..G04`, `MAT-AUD-C01..C13`) y las 5 ediciones finales de ratificación de Claude Code (`MAT-C1C-01..05`) integradas y verificadas a mano.  
> **Uso vinculante:** Especificación matemática oficial para la **Fase 2 (`Codex` + auditoría `Gemini`)**, la batería oráculo (SageMath / PARI), la **Fase 3 (Auditoría Tripartita)** y `preparacion-readme/README_BORRADOR.md`.

---

## 1. Cuerpo local $K/\mathbb{Q}_p$, representantes y precisión certificada

### 1.1 Torre canónica de extensiones finitas
Todo cuerpo local $K/\mathbb{Q}_p$ ($p \ge 2$ primo, incluido $p = 2$) se representa mediante la torre canónica:
1. **Extensión no ramificada (inercial):** $K_0 = \mathbb{Q}_p[\alpha_0]/(g)$, con $g \in \mathbb{Z}[t]$ mónico irreducible módulo $p$ de grado residual $f_K \ge 1$ (por defecto polinomio de Conway), $q = p^{f_K} = |k_K|$.
2. **Extensión totalmente ramificada:** $K = K_0[\pi_K]/(E)$, con $E \in \mathcal{O}_{K_0}[t]$ polinomio de **Eisenstein** de grado $e \ge 1$ cuyos **coeficientes son exactos en el cuerpo de números $\mathbb{Q}(\alpha_0)$** (para que el subcuerpo exacto $K_{\text{exacto}} = \mathbb{Q}(\alpha_0, \pi_K)$ esté bien definido; el lema de Krasner garantiza su existencia).
3. **Valuación y valor absoluto compatibles con $K \hookrightarrow \mathbb{C}_p$:**
   $$v_K(\pi_K) = 1, \qquad v_K(p) = e, \qquad |x|_K = p^{-v_K(x)/e}.$$

### 1.2 Conjuntos de representantes $\mathcal{R}$ de $k_K \cong \mathbb{F}_q$
- **Por defecto:** representantes de **Teichmüller** $\{0\} \cup \mu_{q-1}$ (canónicos, equivariantes bajo Frobenius, válidos para todo $p \ge 2$).
- **Opción didáctica:** dígitos naïf $\sum_{i=0}^{f_K-1} c_i \alpha_0^i$ con $c_i \in \{0, \dots, p-1\}$.
- **Dígitos balanceados:** permitidos únicamente cuando $p$ es impar y $f_K = 1$.

### 1.3 Modelo único de precisión certificada
- **Elementos de $K$ (modelo *capped-absolute* en $\mathcal{O}_K$ / *capped-relative* en $K$):**
  - Todo elemento no nulo aproximado es $(v, u \bmod \pi_K^r)$ con $u \in \mathcal{O}_K^\times$, precisión relativa $r \ge 1$ y precisión absoluta $N = v + r$.
  - El **cero aproximado** $O(\pi_K^N)$ es un tipo distinto del **cero exacto** $0$ y de $\infty$.
  - Reglas de propagación obligatorias:
    $$N(x + y) = \min(N_x, N_y), \qquad N(xy) = \min(N_x + v_y,\; N_y + v_x), \qquad r(x/y) = \min(r_x, r_y).$$
- **Puntos de $\mathbb{P}^1(K)$ y métrica cordal invariante:**
  - Representados como $[X : Y]$ primitivos ($\min(v_K(X), v_K(Y)) = 0$); precisión $k$ significa una clase en $\mathbb{P}^1(\mathcal{O}_K / (\pi_K^k))$ (bola cordal de radio $|\pi_K|^k$).
  - Fórmula normalizada invariante de la métrica cordal:
    $$\rho([X_1:Y_1], [X_2:Y_2]) = \frac{|X_1 Y_2 - X_2 Y_1|_K}{\max(|X_1|_K, |Y_1|_K)\,\max(|X_2|_K, |Y_2|_K)}.$$
  - Al normalizar $(X, Y)$ dividiendo por $\pi_K^{v_{\min}}$ ($v_{\min} = \min(v_K(X), v_K(Y))$), la precisión absoluta resultante pasa a ser $N - v_{\min}$ (jamás se rellenan ceros ficticios). Si ambas coordenadas son $O(\pi_K^N)$, el motor devuelve `PRECISION_EXHAUSTED` (jamás `[0 : 1]`).

---

## 2. Funciones racionales, GCD, resultante homogénea y reducción

### 2.1 Forma canónica y GCD
- **Entrada exacta** (coeficientes en $\mathbb{Q}$ o $K_{\text{exacto}} = \mathbb{Q}(\alpha_0, \pi_K)$): calcular $g = \gcd_{K_{\text{exacto}}[z]}(P, Q)$, reducir $(P/g, Q/g)$ (emitiendo aviso si bajó el grado), homogeneizar al grado formal $d = \max(\deg P, \deg Q)$ y escalar para obtener el levantamiento normalizado $F = [F_0 : F_1] \in \mathcal{O}_K[X, Y]$ con $\min v_K(\text{coef}) = 0$.
- **Entrada inexacta** (coeficientes a $O(\pi_K^M)$): jamás cancelar factores en silencio. Si $v_K(\operatorname{Res}_{d,d}(F_0, F_1)) \ge M$, emitir estado explícito `POSSIBLE_CANCELLATION_AT_PRECISION_N` / grado indeterminado.

### 2.2 Resultante homogénea, certificado de precisión y buena reducción
- **Buena reducción en $\zeta_{0,1}$** (Silverman *ADS* §2.4–2.5; Benedetto Cap. 4):
  $$f \text{ tiene buena reducción en } \zeta_{0,1} \iff v_K(\operatorname{Res}_{d,d}(F_0, F_1)) = 0 \iff \deg(\bar{f}) = d,$$
  usando **siempre la resultante homogénea $\operatorname{Res}_{d,d}(F_0, F_1)$** (nunca la afín $\operatorname{Res}(P, Q)$, que omite cancelación en $\infty$, ej. $pz^2 + z$).
- **Certificado exacto de pérdida de precisión por iterado (Silverman *ADS* Prop. 2.13):**
  Para $x = [X:Y]$ primitivo y $F$ normalizada, $|\operatorname{Res}_{d,d}(F)|_K \le \max(|F_0(x)|_K, |F_1(x)|_K) \le 1$, por lo que
  $$0 \le v_K(F(x)) \le v_K(\operatorname{Res}_{d,d}(F)).$$
  Así, para garantizar $n$ iteraciones con precisión de salida $N_{\text{out}}$ (si $F$ es exacta y $\operatorname{Res}_{d,d} \neq 0$), basta tomar $N_{\text{in}} = N_{\text{out}} + n \cdot v_K(\operatorname{Res}_{d,d}(F))$ (o presupuesto adaptativo $N_{\text{out}} + \sum_{i<n} v_K(F(x_i))$).
- **Buena reducción potencial:** existe $\gamma \in \operatorname{PGL}_2(\mathbb{C}_p)$ (sobre alguna extensión finita) tal que $f^\gamma$ tiene buena reducción $\iff \min_{\zeta \in \mathbb{H}_{\mathrm{Berk}}} \operatorname{ordRes}_f(\zeta) = 0$ (lugar de resultante mínima de Rumely). El zoom $\gamma \in \operatorname{PGL}_2(K)$ explora únicamente puntos de tipo II **$K$-racionales** y en general **no basta** sin extender el cuerpo (contraejemplo: $pz^3/\mathbb{Q}_p$ alcanza mínimo $0$ en $\zeta_{0, p^{1/2}}$, requiriendo $\mathbb{Q}_p(\sqrt{p})$).

### 2.3 Zoom proyectivo $\gamma \in \operatorname{PGL}_2(K)$ y convención única de conjugación
- **Representación:** matriz entera primitiva $A_\gamma \in M_2(\mathcal{O}_K)$ con $\min v_K(\text{entradas}) = 0$, $\det A_\gamma \neq 0$.
- **Convención única de conjugación:**
  $$f^\gamma := \gamma \circ f \circ \gamma^{-1}, \qquad F^\gamma_{\text{raw}} := A_\gamma \circ F \circ \operatorname{adj}(A_\gamma)$$
  (seguida de renormalización), con ley exacta de transformación antes de renormalizar:
  $$\operatorname{Res}_{d,d}(F^\gamma_{\text{raw}}) = (\det A_\gamma)^{d^2 + d}\,\operatorname{Res}_{d,d}(F).$$
- **Generadores:** $\gamma_{a,m}(z) = (z - a)/\pi_K^m$ (lleva $\zeta_{a, |\pi_K|^m} \mapsto \zeta_{0,1}$), $\iota(z) = 1/z$, y el estabilizador $\operatorname{PGL}_2(\mathcal{O}_K) = \{\gamma \in \operatorname{PGL}_2(K) : \gamma \text{ es isometría de }\rho\}$.
- **Regla de implementación de $\iota$:** $\iota(x) = 1/x$ permuta $\mathcal{O}_K^\times$ vía $c \mapsto c^{-1}$ y **debe ejecutarse como cambio de carta ($\Phi \circ \iota$ recalculado)**, nunca como inversión puntual del lienzo.
- **Independencia del centro:** si $a \equiv a' \pmod{\pi_K^m}$, las conjugadas por $\gamma_{a,m}$ y $\gamma_{a',m}$ difieren en $\operatorname{PGL}_2(\mathcal{O}_K)$, preservando estado de buena reducción y clase de isomorfismo del grafo de $\overline{f^\gamma}$.

---

## 3. Acción exacta sobre discos, anillos y puente a $\mathbb{C}_p$ / Berkovich

### 3.1 Imagen exacta de un disco $D = D(a, |\pi_K|^m)$ (Benedetto, Cap. 3)
Con $f = P/Q$ exacta, $h(t) = f(a + \pi_K^m t) = \tilde{P}(t)/\tilde{Q}(t)$ ($t \in \mathcal{O}_K$):
1. **Polos en $D$ (sobre $\mathbb{C}_p$):** su número con multiplicidad es $\operatorname{wdeg}(\tilde{Q})$ (máximo índice $i$ que alcanza el mínimo de $v_K(\tilde{q}_i)$); sus valuaciones vienen del polígono de Newton de $\tilde{Q}$.
2. **Renormalización obligatoria de la carta imagen ($\sigma \in \operatorname{PGL}_2(K)$):**
   Normalizar $(\tilde{P}, \tilde{Q})$ conjuntamente a $\min v_K = 0$, cancelar $g = \gcd(\bar{\tilde{P}}, \bar{\tilde{Q}})$ sobre $k_K[t]$ y formar $\varphi = (\bar{\tilde{P}}/g : \bar{\tilde{Q}}/g)$.
   - Si $\varphi \equiv \bar{c}$ es **constante**, postcomponer $h \leftarrow \sigma \circ h$ (recentrando $w - c$ o invirtiendo $1/w$ si $\bar{c} = \infty$, y reescalando por la norma de Gauss multiplicativa) e iterar hasta que la reducción $\varphi$ de $h_\sigma = \sigma \circ h$ sea **no constante** ($\deg \varphi \ge 1$). *(Evita falsos `ALL_P1` como $1/(pz)$ sobre $\mathcal{O}$, cuya imagen real es $\{|w|_K \ge p\}$.)*
   - Recién sobre $h_\sigma$ (con $\varphi$ no constante) se evalúan $g$, las direcciones malas afines (raíces de $g$ en $\bar{k}$) y $\bar{w} = \varphi(\infty)$; la imagen final es $\sigma^{-1}(\cdot)$.
3. **Tricotomía exacta sobre $\mathbb{C}_p$** (estados tipados del motor):
   - **`DISK`**: si $\operatorname{wdeg}(\tilde{Q}) = 0$, entonces $f(D)_{\mathbb{C}_p} = D(f(a), R)$ con $R = \max_{i \ge 1} |c_i|_K$ ($f(a + \pi_K^m t) = \sum c_i t^i$ en $t \in \mathcal{O}_K$) y grado de Weierstrass $d_{\mathrm{W}} = \max\{i \ge 1 : |c_i|_K = R\}$.
   - **`COMPLEMENT_OF_DISK`**: cuando en $h_\sigma$ no hay direcciones malas afines y $\bar{w} = \varphi(\infty)$ satisface $\varphi^{-1}(\bar{w}) = \{\infty\}$; entonces $f(D)_{\mathbb{C}_p} = \sigma^{-1}(\mathbb{P}^1 \setminus D(\bar{w}, 1)^-)$ es un disco de $\mathbb{P}^1$ que contiene $\infty$ (complemento de un único disco abierto).
   - **`ALL_P1`**: si en $h_\sigma$ existe alguna dirección mala afín o si $\bar{w}$ tiene preimágenes afines; entonces $f(D)_{\mathbb{C}_p} = \mathbb{P}^1(\mathbb{C}_p)$.
4. **Salvedad obligatoria sobre $K$-puntos:** sobre $K$ solo se garantiza $f(D(K)) \subseteq f(D)_{\mathbb{C}_p}(K)$ (inclusión potencialmente estricta, ej. $z^2$ en $1+2\mathbb{Z}_2$ da $1+8\mathbb{Z}_2 \subsetneq D(1, 1/4)$). Toda arista/cobertura en $K$ sin testigo $K$-racional (Hensel) debe etiquetarse como **"geométrica ($\mathbb{C}_p$), no $K$-certificada"**.

### 3.2 Imagen exacta de anillos $A(a; r_1, r_2)$
Trabajando en la variable centrada $t = z - a$ (con $r_1, r_2$ y los coeficientes $c_k$ expresados en $t$):
- Si el polígono de Newton de Laurent de $f(a + t)$ en $(r_1, r_2)$ no tiene quiebres (sin ceros ni polos en $A$), domina un único monomio $c_k t^k$:
  - Si $k \neq 0$: $f(A)_{\mathbb{C}_p} = A(0; |c_k|_K r_1^k, |c_k|_K r_2^k)$ (invirtiendo orientación si $k < 0$), $|k|$-a-1.
  - Si $k = 0$: **recentrar** aplicando el algoritmo a $f(a + t) - c_0$ e iterar (por ejemplo, $1 + z$ sobre $A(0; r_1, r_2)$ con $r_2 < 1$ es exactamente el anillo $A(1; r_1, r_2)$).

### 3.3 Ontología compatible con $\mathsf{P}^1_{\mathrm{Berk}}$
- `Point` $\leftrightarrow$ punto de tipo I ($K$-racional).
- `ClosedDisk(a, |\pi_K|^m)` con $a \in K$ $\leftrightarrow$ **puntos de tipo II $K$-racionales** (subconjunto propio; radios en $p^{\mathbb{Q}} \setminus |K^\times|$ siguen siendo tipo II; tipo III tiene $r \notin p^{\mathbb{Q}}$).
- $\mathsf{P}^1_{\mathrm{Berk}}/K \cong \mathsf{P}^1_{\mathrm{Berk}}(\mathbb{C}_p)/\operatorname{Gal}(\mathbb{C}_p/K)$; $\mathcal{T}_K \subseteq (\mathbb{H}_{\mathrm{Berk}})^{\mathrm{Gal}}$ (sin asumir igualdad en ramificación salvaje).

---

## 4. Grafos sobre $\mathbb{P}^1(k_K)$, levantamiento y series perezosas

1. **Buena reducción:** grafo funcional exacto sobre $\mathbb{P}^1(\mathcal{O}_K/(\pi_K^n))$ ($q^{n-1}(q+1)$ vértices, *out-degree* $= 1$); la proyección entre niveles es un morfismo de grafos.
2. **Mala reducción:** grafo ponderado de transición de bolas construido con §3.1 (aristas etiquetadas como geométricas $\mathbb{C}_p$ o $K$-certificadas).
3. **Ciclos $\bmod\,\pi_K^n$ y Hensel:** un ciclo en $\mathcal{O}_K/(\pi_K^n)$ **no** implica un punto periódico en $\mathcal{O}_K$ sin certificación de Hensel usando la hipótesis general $|f^k(a) - a|_K < |(f^k)'(a) - 1|_K^2$ (en carta $1/z$ si pasa por $\infty$). En $n=1$ si $\lambda \equiv 1 \pmod{\pi_K}$ no hay levantamiento simple garantizado (puede requerir nivel $n > 2 v_K(\lambda - 1)$ si $\lambda \neq 1$).
4. **Alcance de Fan–Liao (2011) y Anashin:** Fan–Liao aplica a $f \in \mathbb{Z}_p[x]$ sobre $\mathbb{Z}_p$ (con tratamiento especial para $p=2$); Anashin a mapas 1-Lipschitz en $\mathbb{Z}_p$. Para $e > 1$ o $f_K > 1$ (umbral dependiente de $e/(p-1)$) el motor calcula la descomposición por fuerza bruta exacta sobre $\mathcal{O}_K/(\pi_K^n)$ sin extrapolar fórmulas no verificadas.
5. **Series perezosas (`ElementSource`):** en $K$ completo la convergencia de $\sum_{j \ge v} c_j \pi_K^j$ ($c_j \in \mathcal{R}$) es automática; lo que se certifica es **computabilidad**: regla `digit(j)` total/terminante con $v$ explícito, o patrón eventualmente periódico. `ElementSource.exact()` devuelve el elemento exacto en $K_{\text{exacto}} = \mathbb{Q}(\alpha_0, \pi_K)$ para patrones periódicos cuyos representantes son exactos (`naive`, `balanced`, o levantamientos de Teichmüller reconocidos como exactos por el motor: $\{0, 1\}$, $-1$ cuando $p > 2$ y cualquier residuo cuyo representante naïf satisfaga $x^{q-1} = 1$); para los demás dígitos de Teichmüller (p. ej. $\omega(2) \notin \mathbb{Q}$ en $\mathbb{Q}_5$, donde $\omega(2)^2 = -1$) o para fuentes definidas por callback `digit(j)`, `exact()` lanza una excepción explícita y el motor opera mediante aproximaciones certificadas `approximate(N)` hasta el presupuesto solicitado. La precisión se demanda adaptativamente acotada por $N_{\text{out}} + n \cdot v_K(\operatorname{Res}_{d,d})$; si se agota el presupuesto, emite `PRECISION_BUDGET_EXCEEDED`.

---

## 5. Separación intrínseco vs. convención y batería canónica de pruebas (`T1`–`T14`)

- **Intrínseco:** $v_K$, $\rho$, $\operatorname{Res}_{d,d}$, buena/mala reducción, conjugación $\operatorname{PGL}_2(K)$, tricotomía $f(D)_{\mathbb{C}_p}$, $d_{\mathrm{W}}$, $f(D(K)) \subseteq f(D)(K)$, multiplicador $\lambda$, grafo funcional $\bar{f}_n$.
- **Convención visual:** encaje fractal en $\mathbb{R}^2$ (homeomorfismo de Hölder sobre su imagen, **no** isometría), inversión geométrica del lienzo (definición del encaje, no acción de $\iota$), layout del grafo y curvas de interpolación.
- **Prohibido:** etiquetar Julia/Fatou por heurística de escape; presentar $\mathcal{M}_p = \{|c|_p \le 1\}$ como frontera fractal; usar $\operatorname{Res}(P,Q)$ afín para buena reducción.

### Batería canónica obligatoria contra oráculo (SageMath / PARI)
- **`T1`**: $\operatorname{Res}_{d,d}(F^\gamma_{\text{raw}}) = (\det A_\gamma)^{d^2+d}\operatorname{Res}_{d,d}(F)$ e invarianza del multiplicador $\lambda$ (incluyendo ciclos por $\infty$). *Nota oráculo Sage:* `DynamicalSystem.conjugate(M)` calcula $M^{-1} \circ f \circ M$, por lo que para comparar contra nuestra convención $f^\gamma = \gamma \circ f \circ \gamma^{-1}$ debe pasarse `M = adj(A_γ)`.
- **`T2`**: $f(z) = pz^2 + z$: $\operatorname{Res}_{\text{afín}} = 1$ pero $v_p(\operatorname{Res}_{2,2}) = 2$ (mala reducción).
- **`T3`**: $(z^2-1)/(z+1)$ reduce a $z-1$ (en $z=-1$ da $-2$); entrada inexacta casi cancelable emite `POSSIBLE_CANCELLATION_AT_PRECISION_N`.
- **`T4`**: $pz^3/\mathbb{Q}_p$: con $\gamma(z) = z/c$ ($f^\gamma(w) = pc^2 w^3$), $v_p(\operatorname{Res}_{3,3}) = 3|1 - 2s|$ sobre $\zeta_{0, p^s}$ ($= \zeta_{0, |p|^{-s}}$), alcanzando mínimo $0$ en $\zeta_{0, p^{1/2}}$ (radio $p^{1/2} > 1$, requiere $\mathbb{Q}_p(\sqrt{p})$); en contraste $z^2/p$ sí se resuelve sobre $\mathbb{Q}_p$ con $\gamma(z)=z/p \implies f^\gamma(w)=w^2$.
- **`T5`**: $z^2$ sobre $1+2\mathbb{Z}_2$: $f(D)_{\mathbb{C}_2} = D(1, 1/4)$ ($d_{\mathrm{W}} = 2$), $f(D(\mathbb{Q}_2)) = 1+8\mathbb{Z}_2 \subsetneq 1+4\mathbb{Z}_2$; 1-Lipschitz en $\mathbb{Z}_2$, contracción $1/2$ en $\mathbb{Z}_2^\times$, expansión en $|z|_2 > 1$.
- **`T6`**: Tricotomía completa: $(z^p-z)/p$ sobre $a+p\mathbb{Z}_p$ (`DISK`, $R=1, d_{\mathrm{W}}=1$, incluido $p=2$); $1/(z^2-p)$ sobre $\mathcal{O}$ (`COMPLEMENT_OF_DISK = {|w| >= 1}`) y $1/(pz)$ sobre $\mathcal{O}$ (`COMPLEMENT_OF_DISK = {|w| >= p}` tras renormalizar $\sigma$); $(z^2-1)/(pz)$ y $z^2/(z-p)$ sobre $\mathcal{O}$ (`ALL_P1`).
- **`T7`**: Certificado $0 \le v_K(F(x)) \le v_K(\operatorname{Res}_{d,d}(F))$ y coincidencia exacta de pérdida de precisión con Sage/PARI.
- **`T8`**: Extensiones $\mathbb{Q}_2(\sqrt{2})$, $\mathbb{Q}_2(i)$ (salvaje), $\mathbb{Q}_3(\sqrt{3})$ y $\mathbb{Q}_{p^2}$ con representantes de Teichmüller.
- **`T9`**: Series perezosas $1/(1-p) = \sum p^j$ y $-1 = \sum 2^j$ coinciden con exacto.
- **`T10`**: $G(\overline{f^\gamma}) \cong G(\bar{f})$ para $\gamma \in \operatorname{PGL}_2(\mathcal{O}_K)$, independencia del representante de centro $a \bmod \pi_K^m$ y morfismo de grafos entre niveles.
- **`T11`**: Ciclos $\bmod\,p^n$ coinciden con Fan–Liao para $x+1$ y $x^2+1$ sobre $\mathbb{Z}_p$ ($p=2,3,5$).
- **`T12`**: Contraejemplo Hensel: punto fijo con $\lambda \equiv 1 \pmod p$ no levanta de forma única en $n=1$; verificación de hipótesis general $|g(a)|_K < |g'(a)|_K^2$.
- **`T13`**: Anillos en $t = z - a$: $A(0; p^{-2}, p^{-1})$ bajo monomio dominante ($k > 0$, $k < 0$) y $1 + z$ sobre $A(0; p^{-2}, p^{-1})$ ($k = 0 \implies$ recentrar en $1$ devuelve $A(1; p^{-2}, p^{-1})$).
- **`T14`**: Inversión $\iota(z)=1/z$ permuta clases en $\mathcal{O}_K^\times$ vía $c \mapsto c^{-1}$ y es isometría de $\rho$.
