# Plan de Preparación del README Publicable

> **Carpeta:** `preparacion-readme/`  
> **Objetivo:** Diseñar, validar y pulir la versión publicable del `README.md` de manera incremental sin tocar todavía el `README.md` raíz hasta superar la **Auditoría Tripartita** (**Gemini + Claude Code + Codex**).

---

## 1. Principios editoriales para la versión publicable

1. **Rigor matemático verificable:** ninguna afirmación matemática o visual en el README debe exceder lo que el motor realmente calcula y demuestra (aprobación conjunta de **Gemini** y **Claude Code**).
2. **Claridad para múltiples audiencias:**
   - Investigadores y estudiantes de matemáticas (definiciones precisas, alcances, limitaciones explícitas y referencias bibliográficas).
   - Desarrolladores y colaboradores (arquitectura modular, cómo añadir proyecciones/mapas, cómo correr tests).
   - Visitantes generales (demo interactiva en 1 clic, guía visual de qué se está viendo).
3. **Reproducibilidad 100% real:** todos los comandos, pruebas, métricas de rendimiento y capturas deben coincidir exactamente con el código final de `luis-version` (verificación de **Codex + Gemini**).
4. **Activos visuales ligeros y ordenados:** evitar cargar 75 MB de GIFs sin optimizar en la raíz; usar previews ligeros organizados en `assets/` con explicación precisa de cada figura.

---

## 2. Estructura objetivo del nuevo `README.md`

| Sección | Responsable principal | Auditoría requerida | Estado |
| --- | --- | --- | --- |
| 1. Encabezado, resumen ejecutivo y enlace a demo en vivo | Todos | Tripartita | Pendiente |
| 2. Qué visualiza (y qué **no** visualiza) este laboratorio | Gemini + Claude Code | Gemini ⇄ Claude Code | Pendiente Fase Matemática |
| 3. Fundamento matemático conciso + enlace a `docs/MATHEMATICS.md` | Gemini + Claude Code | Gemini ⇄ Claude Code | Pendiente Fase Matemática |
| 4. Galería visual curada y leyenda clara | Todos | Tripartita | Pendiente |
| 5. Arquitectura modular del proyecto (Web + Python) | Codex | Gemini | Pendiente Fase Técnica |
| 6. Inicio rápido (Web, CLI Python, pruebas) | Codex | Gemini | Pendiente Fase Técnica |
| 7. Catálogo de dinámicas, proyecciones y experimentos guiados | Gemini + Claude Code + Codex | Tripartita | Pendiente |
| 8. Metodología de verificación y garantías de precisión | Codex + Gemini + Claude Code | Tripartita | Pendiente |
| 9. Guía de contribución, referencias y licencia | Todos | Tripartita | Pendiente |

---

## 3. Lista de verificación antes de promover `README_BORRADOR.md` → `README.md`

- [ ] Aprobación matemática de **Gemini** y **Claude Code** sobre definiciones, notación, limitaciones y pies de figura.
- [ ] Aprobación técnica de **Codex** y **Gemini** sobre rutas de archivos, comandos CLI, arquitectura y benchmarks reales.
- [ ] Enlaces internos y externos verificados (sin rutas rotas).
- [ ] Capturas/animaciones actualizadas a la nueva versión modular y optimizadas en tamaño.
- [ ] Aprobación de la **Subfase de Auditación Tripartita** (`READY_FOR_PR`) y aprobación humana explícita antes de abrir el PR hacia `main`.
