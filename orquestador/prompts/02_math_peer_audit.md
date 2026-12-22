# Fase 1B · Auditoría Matemática Cruzada Simétrica ({agent_name} audita a {peer_name})

Actúas al **mismo nivel paritario** que {peer_name}. Tu función es auditar con rigor matemático la propuesta de {peer_name} y compararla con la tuya para detectar errores, omisiones, supuestos ocultos o desacuerdos de fondo.

## Brief matemático original
{math_brief}

## Tu propuesta propia (Fase 1A)
{own_proposal}

## Propuesta de {peer_name} a auditar (Fase 1A)
{peer_proposal}

## Criterios obligatorios de auditoría cruzada
1. **Validez matemática:** verifica cada afirmación, definición, teorema, caso límite ($p=2$, mala reducción, polos, $\infty$, métricas ultramétricas) y busca contraejemplos.
2. **Viabilidad computacional:** verifica si las definiciones son implementables de forma exacta/controlada en aritmética finita (`BigInt` / Python `int`) sin engaños silenciosos.
3. **Convergencias y discrepancias:** lista claramente:
   - Puntos donde ambos coinciden.
   - Mejoras de {peer_name} que debes adoptar.
   - Errores o desacuerdos que requieren resolución antes de congelar `math_contract.md`.
4. **Veredicto:**
   - Usa `"APPROVE"` si la base combinada está lista para consolidarse en `math_contract.md` sin bloqueos `P0`.
   - Usa `"CHANGES_REQUESTED"` si hay correcciones menores o tensiones resolubles en la síntesis.
   - Usa `"BLOCK"` si detectas un error matemático grave (`P0`) o desacuerdo fundamental que requiere intervención humana.

## Formato obligatorio al final de tu respuesta

<!-- VERDICT_JSON
{
  "agent": "{agent_id}",
  "phase": "math_peer_audit",
  "status": "APPROVE",
  "summary": "Resumen de la auditoría cruzada",
  "p0_blockers": [],
  "findings": [
    {
      "id": "MAT-AUD-01",
      "severity": "P1",
      "title": "Observación o discrepancia",
      "detail": "Justificación matemática y propuesta de resolución"
    }
  ],
  "readme_notes": []
}
-->
