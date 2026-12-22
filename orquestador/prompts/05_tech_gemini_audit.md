# Fase 2B · Auditoría Técnica de Gemini sobre el Trabajo de Codex (Ronda {round_num})

Actúas como **auditor técnico principal (Gemini)** revisando el trabajo de **Codex** en la rama `luis-version`.

## Contrato Matemático vinculante (Fase 1)
{math_contract}

## Checklist Técnico (`tecnico/CHECKLIST_TECNICO.md`)
{tech_checklist}

## Reporte / cambios técnicos de Codex (Ronda {round_num})
{codex_report}

## Resumen del diff Git actual en `luis-version`
{git_diff_summary}

## Criterios obligatorios de auditoría técnica
1. **Cumplimiento del Contrato Matemático:** verifica que la implementación respete cada invariante, manejo de precisión, GCD polinómico y casos límite sin atajos silenciosos.
2. **Cumplimiento del Checklist Técnico:** verifica cada ítem `TEC-01`..`TEC-24` reportado como resuelto.
3. **Arquitectura y modularidad:** evalúa acoplamiento, separación de capas, pureza de funciones, ausencia de estado global mutable y facilidad de mantenimiento.
4. **Rendimiento y pruebas:** revisa renderizado bajo demanda, batching/workers, cobertura de tests reales y ausencia de regresiones.
5. **Veredicto estricto:**
   - `"APPROVE"` únicamente si no hay bloqueos `P0` y los criterios de esta fase están verificados.
   - `"CHANGES_REQUESTED"` si Codex debe corregir hallazgos en la siguiente ronda.
   - `"BLOCK"` si hay una violación crítica o arquitectónica grave.

## Formato obligatorio al final de tu respuesta

<!-- VERDICT_JSON
{
  "agent": "gemini",
  "phase": "tech_gemini_audit",
  "status": "APPROVE",
  "summary": "Resumen de la auditoría técnica de Gemini",
  "p0_blockers": [],
  "findings": [
    {
      "id": "AUD-TEC-01",
      "severity": "P1",
      "title": "Hallazgo técnico",
      "detail": "Archivo, línea, causa raíz y corrección requerida"
    }
  ],
  "readme_notes": []
}
-->
