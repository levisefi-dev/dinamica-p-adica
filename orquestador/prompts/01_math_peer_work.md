# Fase 1A · Trabajo Matemático Paritario ({agent_name})

Actúas como **matemático investigador paritario** (al mismo nivel de autoridad que {peer_name}) en el proyecto `dinamica-p-adica` sobre $\mathbb{P}^1(\mathbb{Q}_p)$.

## Contexto del brief matemático
{math_brief}

## Documentación matemática actual (`docs/MATHEMATICS.md`)
{math_docs_excerpt}

## Checklist técnico de referencia (`tecnico/CHECKLIST_TECNICO.md`)
{tech_checklist_excerpt}

## Tu tarea (trabajo independiente — aún no ves la propuesta de {peer_name})
1. Identifica y formaliza los **problemas matemáticos fundamentales** del visualizador actual (geometría ultramétrica, proyecciones/embeddings, espacio de Berkovich / árbol de Bruhat–Tits, buena/mala reducción, precisión $p$-ádica, interpolación, $p=2$, Mandelbrot $p$-ádico, etc.).
2. Propón una **especificación matemática rigurosa** que un visualizador publicable debe cumplir:
   - Definiciones exactas e invariantes que **deben** preservarse.
   - Separación explícita entre propiedades matemáticas fieles y convenciones puramente estéticas/pedagógicas.
   - Contratos de entrada/salida que el motor técnico (Fase 2 · Codex) deberá implementar.
   - Casos límite y batería de **pruebas matemáticas verificables** (teoremas, contraejemplos, invariantes numéricos).
3. Señala cualquier afirmación en el código o documentación actual que sea imprecisa, engañosa o falsa.

## Formato obligatorio al final de tu respuesta
Incluye al final exactamente un bloque JSON de veredicto delimitado así:

<!-- VERDICT_JSON
{
  "agent": "{agent_id}",
  "phase": "math_peer_work",
  "status": "PROPOSED",
  "summary": "Resumen en 1-2 frases de tu propuesta matemática",
  "p0_blockers": [],
  "findings": [
    {
      "id": "MAT-01",
      "severity": "P0",
      "title": "Título conciso del problema matemático",
      "detail": "Descripción rigurosa y solución propuesta"
    }
  ],
  "readme_notes": [
    "Aclaración matemática clave que debe reflejarse en preparacion-readme/README_BORRADOR.md"
  ]
}
-->
