# Laboratorio web p-ádico

La aplicación estática estudia órbitas de funciones racionales sobre $\mathbb P^1(K)$, su reducción y la acción sobre bolas, con $K/\mathbb Q_p$ finita.

## Inicio local

Ejecuta este comando desde la raíz del repositorio y abre `http://localhost:8000/webapp/`.

```bash
python3 -m http.server 8000
```

También puedes servir solo `webapp/` desde la raíz y abrir `http://localhost:8000/`.

```bash
python3 -m http.server --directory webapp
```

Al servir la raíz, la aplicación usa `shared/presets.json`. Al servir solo `webapp/`, carga la copia incluida en ese directorio. La aplicación carga módulos ES nativos. La vista previa LaTeX usa KaTeX desde CDN y muestra la fórmula en texto si falla la carga. Las funciones de cálculo conservan la misma entrada ASCII o LaTeX.

## Entrada

- Usa `z`, `p`, `a`, `b`, `c`, `pi_K` y `alpha`. En LaTeX, escribe `\pi_K` o `\pi_{K}` y `\alpha_0`. Ejemplos equivalentes son `(z^p-z)/p` y `\frac{z^p-z}{p}`.
- Los parámetros se leen como enteros o racionales exactos. La potencia tiene precedencia sobre el signo unario y se asocia hacia la derecha. La división y la multiplicación, incluida la yuxtaposición, se evalúan de izquierda a derecha. Escribe `a*z` para separar identificadores.
- Para una extensión, fija `e` y `f`. Los coeficientes de `g` y `E` se escriben en orden ascendente en listas JSON. Los coeficientes de `E` pueden ser listas en la base de `alpha` y usar cadenas racionales. Por ejemplo, con `p=3` y `e=f=2`, `[[0,3],0,1]` representa $t^2+3\alpha_0$.
- Para una serie perezosa como punto inicial, usa `periodic:v:prefijo:período`. Escribe los índices de los dígitos separados por comas. Por ejemplo, `periodic:0::1` repite el dígito 1 desde el exponente 0, con prefijo vacío.
- El zoom euclidiano mueve la cámara con rueda, arrastre o gesto táctil. La carta proyectiva recalcula las coordenadas, la conjugada y su grafo. Puedes exportar el fractal en PNG, el experimento en JSON y el grafo en SVG.
- El grafo bueno tiene una arista por clase. En mala reducción, el peso cuenta las preimágenes geométricas de la muestra indicada en la arista. Un testigo acredita esa muestra en $K$. La imagen geométrica puede contener más $K$-puntos que los alcanzados desde el dominio en $K$.
- En Ciclos $z^2+c$ se muestra el período de la órbita de $0$ en el cociente finito y el resultado de aplicar la desigualdad general de Hensel al representante del ciclo.

## Módulos y verificación

`src/core/` implementa el cuerpo local, el parser, las operaciones de dinámica y el motor BigInt. `src/workers/` ejecuta el cálculo con un protocolo versionado y usa el hilo principal cuando el navegador bloquea el Worker. `src/projections/` contiene la carta algebraica y el encaje de Hölder. `src/render/` y `src/ui/` contienen la cámara, las vistas y el estado compartible.

La UI limita el cálculo a 250 vértices y el grado de entrada a 24. Los anillos con cambios de pendiente interiores devuelven un estado específico. Consulta [el contrato](../docs/MATH_CONTRACT.md) para el alcance geométrico y [los ejemplos](../shared/presets.json) para las especializaciones de cada familia.

```bash
python3 -m unittest discover -s tests -v
python3 tests/run_web_contract.py  # macOS, con JavaScriptCore
```

Con Node y las dependencias de prueba instaladas en `webapp/`, ejecuta `npm test` para Vitest y `npm run test:e2e` para el navegador de Playwright. La matriz de CI instala Chromium y ejecuta ambas suites.
