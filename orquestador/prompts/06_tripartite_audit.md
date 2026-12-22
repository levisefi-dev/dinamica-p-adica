# Fase 3 · Subfase de Auditación Tripartita ({agent_name})

Esta es la **subfase final de auditación conjunta de los 3 agentes** (**Gemini + Claude Code + Codex**).  
El proyecto solo alcanza el estado `READY_FOR_PR` si los **3 agentes** emiten `APPROVE` con **0 bloqueos `P0`**.

## Tu lente de auditoría asignado ({agent_name})
{tripartite_lens}

## Contrato Matemático congelado (Fase 1)
{math_contract}

## Reporte Técnico final de Codex (Fase 2)
{codex_report}

## Auditoría Técnica de Gemini (Fase 2)
{gemini_tech_audit}

## Estado del borrador publicable (`preparacion-readme/README_BORRADOR.md`)
{readme_draft}

## Resumen de estado y diff en `luis-version`
{git_diff_summary}

## Criterios obligatorios de cierre tripartito
1. **Coherencia Matemática ↔ Código ↔ Documentación:** ¿el código y `preparacion-readme/README_BORRADOR.md` dicen exactamente la verdad matemática?
2. **Integridad técnica y reproducibilidad:** ¿la modularidad, pruebas, rendimiento y manejo de errores cumplen estándar publicable?
3. **Seguridad de flujo Git:** confirma que todos los cambios permanecen en `luis-version` y están listos para revisión humana y PR hacia `@levisefi-dev`.
4. **Veredicto final:**
   - `"APPROVE"` si y solo si avalas la versión para pasar a revisión humana y apertura de PR.
   - `"CHANGES_REQUESTED"` si faltan ajustes concretos antes del PR.
   - `"BLOCK"` si existe un error `P0` matemático, técnico o documental.

## Formato obligatorio al final de tu respuesta

<!-- VERDICT_JSON
{
  "agent": "{agent_id}",
  "phase": "tripartite_audit",
  "status": "APPROVE",
  "summary": "Veredicto tripartito de {agent_name}",
  "p0_blockers": [],
  "findings": [],
  "readme_notes": []
}
-->
