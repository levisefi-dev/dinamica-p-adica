# Fase 1C · Síntesis y Ratificación del Contrato Matemático ({agent_name})

Con base en ambas propuestas independientes y ambas auditorías cruzadas entre **Gemini** y **Claude Code**, debes producir/ratificar el **Contrato Matemático (`math_contract.md`)** que servirá como especificación vinculante para la Fase 2 (Codex + auditoría Gemini) y para `preparacion-readme/`.

## Brief matemático original
{math_brief}

## Propuesta de Gemini
{gemini_proposal}

## Propuesta de Claude Code
{claude_proposal}

## Auditoría de Gemini sobre Claude Code
{gemini_audit}

## Auditoría de Claude Code sobre Gemini
{claude_audit}

## Entregable requerido
Redacta o ratifica de forma clara y estructurada:
1. **Decisiones matemáticas consensuadas** (modelos, proyecciones, espacios, precisión $p$-ádica, reducción racional).
2. **Invariantes y pruebas obligatorias** (con casos concretos para `p = 2, 3, 5, 7, 11` según corresponda).
3. **Interfaz Matemática → Técnica** (actualización exacta para la Sección 6 de `tecnico/CHECKLIST_TECNICO.md`).
4. **Notas obligatorias para el README publicable** (`preparacion-readme/README_BORRADOR.md`).
5. **Disputas abiertas** (si existiera alguna no resuelta que requiera decisión humana).

## Formato obligatorio al final de tu respuesta

<!-- VERDICT_JSON
{
  "agent": "{agent_id}",
  "phase": "math_synthesis",
  "status": "APPROVE",
  "summary": "Ratificación del contrato matemático",
  "p0_blockers": [],
  "findings": [],
  "readme_notes": []
}
-->
