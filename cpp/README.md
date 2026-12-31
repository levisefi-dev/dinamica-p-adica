# Dinámica p-ádica Lab — Versión nativa C++20 + OpenGL (`cpp/`)

Aplicación de escritorio nativa para Windows en **C++20 + OpenGL 3.3 + pool de hilos (`std::thread`)**, diseñada para calcular y renderizar **cientos de miles a más de 1.5 millones de puntos $p$-ádicos exactos en tiempo real**, sin ninguna librería externa ni DLLs de runtime.

## Rendimiento medido (24 hilos, GCC 16.1.0 `-O3 -march=native`)

### Dinámica Lagrangiana `f(z) = (z² + 1)/(2z)` para `p = 5` (6 iteraciones / 7 posiciones por punto)

| Nivel | Puntos | Muestreo *(incluye caché `re0, im0`)* | Cálculo de 7 pasos | Total |
| --- | :---: | :---: | :---: | :---: |
| **Rápido** | `28,125` | `4.5 ms` | `7.4 ms` | **`11.9 ms`** |
| **Alto** *(defecto)* | `140,625` | `22.8 ms` | `31.3 ms` | **`54.1 ms`** |
| **Masivo** | `703,125` | `116.2 ms` | `154.5 ms` | **`270.7 ms`** |

*(Para `p = 7` en modo **Masivo**, se alcanzan `1,529,437` puntos exactos.)*

### Modos Eulerianos (`p = 5`, 24 hilos)

| Nivel | Puntos | Cuencas de atracción (Newton) | Tiempos de escape / Julia (`(z²-z)/5`) |
| --- | :---: | :---: | :---: |
| **Alto** *(48 / 64 it.)* | `140,625` | **`58.1 ms`** *(2 cuencas)* | **`3.4 ms`** *(`max τ = 11`)* |
| **Alto** *(256 it.)* | `140,625` | **`291.2 ms`** *(2 cuencas)* | **`3.2 ms`** *(`max τ = 11`)* |
| **Masivo** *(48 / 64 it.)* | `703,125` | **`304.0 ms`** *(2 cuencas)* | **`14.0 ms`** *(`max τ = 13`)* |

### Espacio de parámetros Mandelbrot `z² + c` (modo Masivo)

| Primo | Parámetros clasificados | Tiempo total (24 hilos) |
| :---: | :---: | :---: |
| `p = 5` | `90,625` | **`25.1 ms`** |
| `p = 7` | `132,055` | **`43.7 ms`** |

## Precisión aritmética exacta (`uint64_t` / `__uint128_t`)

Cada primo elige automáticamente el mayor exponente $M$ tal que $p^M < 2^{62}$ (sumas libres de desbordamiento y multiplicaciones exactas vía `__uint128_t`):

| Primo `p` | Precisión `mod p^M` |
| :---: | :---: |
| `3` | `mod 3³⁹` |
| `5` | `mod 5²⁶` |
| `7` | `mod 7²²` |
| `11` | `mod 11¹⁷` |
| `13` | `mod 13¹⁶` |

## Arquitectura

| Archivo | Responsabilidad |
| --- | --- |
| `src/thread_pool.hpp` | Pool persistente de `std::thread` sin creación/destrucción repetida de hilos. |
| `src/padic.hpp` | Aritmética modular 64/128-bit, geometría de Teichmüller, 4 esquemas de color, muestreo masivo paralelo (con caché de posiciones iniciales) y cómputo paralelo de órbitas. |
| `src/eulerian.hpp` | Motor Euleriano paralelo: **Cuencas de atracción** (componentes de Fatou, profundidad ultramétrica de retorno `ret_depth`, paleta de alto contraste entre discos/subdiscos **acumuladores** y **drenantes**) y **Tiempos de escape / conjunto de Julia** (rampa Inferno logarítmica). |
| `src/parser.hpp` | Compilador seguro (sin `eval`) para funciones racionales en `z, p, a, b, c` con multiplicación implícita y evaluación homogénea sin asignaciones. |
| `src/presets.hpp` | Los 15 presets curados del proyecto (incluye **Newton cúbico `(2z³+a)/(3z²)`**). |
| `src/mandelbrot.hpp` | Clasificación exacta por ciclos (`mod p`, `mod p²`, `mod p³`) con tablas `thread_local`, levantamiento de Hensel para período 3 y muestreo paralelo masivo. |
| `src/gl_renderer.hpp` | Renderizador GPU OpenGL con interpolación polar/Bézier en *vertex shader*, *point sprites* luminosos, estelas fantasma sin VRAM extra y vista simple o dividida. |
| `src/main.cpp` | Interfaz nativa Win32 HiDPI (`1440×860`) con controles en vivo, cámara por ratón y atajos de teclado. |
| `src/test_engine.cpp` | Pruebas unitarias exhaustivas + benchmarks multihilo. |

## Compilación y ejecución

Ejecuta desde esta carpeta:

```bat
build.bat
```

Esto compila dos ejecutables **100 % estáticos** (solo dependen de DLLs nativas de Windows):
- `qp_lab.exe` — Aplicación interactiva OpenGL.
- `test_engine.exe` — Suite de pruebas matemáticas y benchmarks.

*(También incluye `CMakeLists.txt` si prefieres compilar con CMake.)*

## Controles principales

- **Rueda del ratón:** zoom hacia el cursor (hasta `50,000×`).
- **Arrastrar:** mover cámara.
- **Doble clic:** zoom rápido (`3.5×` en Mandelbrot, `3.0×` en dinámica).
- **Clic izquierdo en Mandelbrot:** selecciona `c` y actualiza la dinámica de `z² + c` al instante.
- **Teclado:** `Espacio` Play/Pausa · `←` / `→` Paso `−1` / `+1` · `R` Reiniciar a `n = 0` · `0` Encuadrar todo · `1` / `2` / `3` Cambiar modo visual (Lagrangiano / Cuencas de atracción / Tiempos de escape).
- **Iteraciones configurables:** el deslizador **Iteraciones** se adapta automáticamente al modo visual (`3..32` en modo Lagrangiano y `16..512` en los modos Eulerianos, con actualización al soltar el deslizador para arrastrar sin trabas incluso con 1.5M de puntos). En modo Euleriano, los puntos fijos exactos hacen parada temprana para acelerar las búsquedas largas (`256–512` iteraciones).
- **Modos Eulerianos:** funcionan tanto en **Dinámica f(z)** (ej. Newton cuadrático/cúbico, mala reducción `(z²-z)/p`) como en el panel derecho de **Mandelbrot z²+c** (incluye acceso directo `-1/p²` para ver el conjunto de Julia de Cantor).
- **Acumulación vs. drenaje y brillo adaptativo al zoom:** en el modo **Cuencas de atracción**, los discos y subdiscos que **acumulan puntos** (retornan a sí mismos a profundidad `ret_depth`) se destacan en tonos cálidos/vivos mientras que los que **pierden puntos** (drenantes) usan tonos fríos índigo/azul-acero. Al hacer zoom profundo, el *vertex shader* ajusta en tiempo real el tamaño de punto, la opacidad, el brillo y la escala de separación multi-escala.
- **Brillo aditivo:** ideal para ver acumulaciones densas cuando usas **Masivo (~1M puntos)**.
