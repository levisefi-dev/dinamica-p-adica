# Orquestador Multiagentes (`Gemini` · `Claude Code` · `Codex`)

Orquestador reproducible sin dependencias externas (Python 3 estándar) diseñado para coordinar el rediseño matemático, la refactorización técnica modular y la auditoría final publicable de `dinamica-p-adica` sobre la rama `luis-version`.

---

## Arquitectura del flujo de 3 fases

```mermaid
flowchart TD
    B["Brief del proyecto + tecnico/CHECKLIST_TECNICO.md"] --> F1A

    subgraph F1["Fase 1 · Matemática (Nivel paritario: Gemini ⇄ Claude Code)"]
        F1A["1A · Propuesta independiente paralela\nGemini & Claude Code"]
        F1B["1B · Auditoría cruzada simétrica\nGemini audita a Claude · Claude audita a Gemini"]
        F1C["1C · Contrato Matemático (math_contract.md)\nRatificación unánime de ambos"]
        F1A --> F1B --> F1C
    end

    F1C --> F2A

    subgraph F2["Fase 2 · Técnica (Codex + Auditoría Gemini)"]
        F2A["2A · Diseño e implementación modular\nCodex"]
        F2B["2B · Auditoría técnica contra checklist y contrato\nGemini"]
        F2G{"¿APPROVE y 0 P0?"}
        F2A --> F2B --> F2G
        F2G -- "CHANGES_REQUESTED (ronda < max)" --> F2A
    end

    F2G -- "APPROVE" --> F3A

    subgraph F3["Fase 3 · Subfase de Auditación Tripartita (Los 3 agentes)"]
        F3A["3A · Auditoría simultánea independiente\nGemini + Claude Code + Codex"]
        F3B["3B · Matriz de Consenso Tripartito\ntripartite_verdict.md"]
        F3G{"¿3/3 APPROVE y 0 P0?"}
        F3A --> F3B --> F3G
    end

    F3G -- "Sí" --> OK["READY_FOR_PR\n(Listo para revisión humana y PR luis-version → main)"]
    F3G -- "No" --> FIX["BLOCKED / CHANGES_REQUESTED\n(Lista consolidada de bloqueos)"]
```

---

## Matriz de responsabilidades y autoridad

| Fase | Agente(s) ejecutores | Auditoría | Regla de avance |
| --- | --- | --- | --- |
| **Fase 1 · Matemática** | **Gemini** y **Claude Code** *(mismo nivel de autoridad)* | Cruzada simétrica (**Gemini ⇄ Claude Code**) | Acuerdo unánime (`APPROVE` de ambos, 0 `P0`) en `math_contract.md`. Si hay disputa irresoluble, se detiene y genera `math_disputes.md` para decisión humana. |
| **Fase 2 · Técnica** | **Codex** | **Gemini** | `APPROVE` de Gemini y 0 `P0`. Soporta hasta `--max-tech-rounds` rondas de corrección. |
| **Fase 3 · Auditación de los 3** | **Gemini + Claude Code + Codex** *(en paralelo)* | Tripartita cruzada | **3/3 `APPROVE`** y **0 bloqueos `P0`** para emitir `READY_FOR_PR`. |

> **Regla de ramas:** El orquestador verifica la rama Git actual y **rechaza ejecutarse sobre `main`/`master`**. Nunca hace `git merge` ni `git push` hacia `main`.

---

## Modos de ejecución

1. **`--mode dry-run` (verificación del pipeline):**
   Simula respuestas con bloques `VERDICT_JSON` válidos para validar toda la máquina de estados, puertas de consenso y generación de reportes sin invocar CLIs externos.
2. **`--mode packets` (modo híbrido / sin dependencia de que los 3 CLIs estén autenticados a la vez):**
   Genera paquetes de prompts autocontenidos en `orquestador/runs/<run_id>/packets/` para cada subfase. Permite ejecutar a Gemini (por ejemplo aquí mismo en Antigravity), Claude Code y Codex por separado, guardar cada respuesta en `orquestador/runs/<run_id>/outputs/<step_id>.md` y continuar con `--resume`.
3. **`--mode live` (ejecución automática por CLI):**
   Invoca directamente los CLIs configurados en `orquestador/config.json` (`gemini`, `claude`, `codex`) con soporte de paralelismo en las subfases 1A, 1B y 3A.

---

## Comandos rápidos

```bash
# 1. Comprobar qué CLIs están disponibles en tu máquina
python3 orquestador/orchestrator.py --check-tools

# 2. Probar todo el flujo en simulación (dry-run)
python3 orquestador/orchestrator.py --mode dry-run

# 3. Generar paquetes de la Fase 1 (Matemática) a partir de tu brief de problemas matemáticos
python3 orquestador/orchestrator.py --phase math --mode packets --brief path/al/brief_matematico.md

# 4. Reanudar una corrida tras colocar las salidas en outputs/
python3 orquestador/orchestrator.py --run-id <RUN_ID> --mode packets --resume

# 5. Ejecutar pipeline completo en vivo cuando los 3 CLIs estén disponibles
python3 orquestador/orchestrator.py --phase all --mode live --brief path/al/brief_matematico.md
```

---

## Estructura de `orquestador/`

```text
orquestador/
├── README.md                    # Esta documentación
├── config.json                  # Comandos CLI, timeouts, reglas de consenso y ramas permitidas
├── orchestrator.py              # CLI y máquina de estados (Fases 1, 2 y 3)
├── adapters.py                  # Adaptadores CLI (Gemini, Claude Code, Codex), Packets y Dry-Run
├── verdict.py                   # Parser de VERDICT_JSON y motor de consenso simétrico/tripartito
├── prompts/
│   ├── 01_math_peer_work.md     # Propuesta matemática paritaria (Gemini / Claude Code)
│   ├── 02_math_peer_audit.md    # Auditoría cruzada simétrica matemática
│   ├── 03_math_synthesis.md     # Síntesis y ratificación del contrato matemático
│   ├── 04_tech_codex_work.md    # Implementación técnica modular (Codex)
│   ├── 05_tech_gemini_audit.md  # Auditoría técnica de Gemini al trabajo de Codex
│   └── 06_tripartite_audit.md   # Subfase de auditación conjunta de los 3 agentes
└── runs/                        # Salidas por corrida (ignorado en .gitignore)
```
