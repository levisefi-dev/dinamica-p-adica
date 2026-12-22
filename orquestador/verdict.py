"""
Parser de veredictos estructurados y evaluador de consenso multiagente.
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional

VALID_STATUSES = {"PROPOSED", "APPROVE", "CHANGES_REQUESTED", "BLOCK", "INVALID", "PENDING_PACKET"}

_VERDICT_COMMENT_RE = re.compile(
    r"<!--\s*VERDICT_JSON\s*(\{.*?\})\s*-->",
    re.DOTALL,
)
_JSON_FENCE_RE = re.compile(r"```json\s*(\{.*?\})\s*```", re.DOTALL)


@dataclass
class Finding:
    id: str
    severity: str
    title: str
    detail: str

    @classmethod
    def from_dict(cls, raw: Dict[str, Any]) -> "Finding":
        return cls(
            id=str(raw.get("id", "UNKNOWN")),
            severity=str(raw.get("severity", "P2")).upper(),
            title=str(raw.get("title", "")).strip(),
            detail=str(raw.get("detail", "")).strip(),
        )

    def to_dict(self) -> Dict[str, str]:
        return {
            "id": self.id,
            "severity": self.severity,
            "title": self.title,
            "detail": self.detail,
        }


@dataclass
class AgentVerdict:
    agent: str
    phase: str
    status: str
    summary: str = ""
    p0_blockers: List[str] = field(default_factory=list)
    findings: List[Finding] = field(default_factory=list)
    readme_notes: List[str] = field(default_factory=list)
    parse_error: Optional[str] = None

    @property
    def is_approved(self) -> bool:
        return self.status == "APPROVE" and len(self.p0_blockers) == 0 and self.parse_error is None

    def to_dict(self) -> Dict[str, Any]:
        return {
            "agent": self.agent,
            "phase": self.phase,
            "status": self.status,
            "summary": self.summary,
            "p0_blockers": list(self.p0_blockers),
            "findings": [f.to_dict() for f in self.findings],
            "readme_notes": list(self.readme_notes),
            "parse_error": self.parse_error,
        }


def parse_verdict(markdown_text: str, expected_agent: str, expected_phase: str) -> AgentVerdict:
    """Extrae y valida el bloque VERDICT_JSON desde la salida Markdown de un agente."""
    matches = _VERDICT_COMMENT_RE.findall(markdown_text)
    raw_json = matches[-1] if matches else None

    if raw_json is None:
        fence_matches = _JSON_FENCE_RE.findall(markdown_text)
        for candidate in reversed(fence_matches):
            if '"status"' in candidate and '"phase"' in candidate:
                raw_json = candidate
                break

    if raw_json is None:
        return AgentVerdict(
            agent=expected_agent,
            phase=expected_phase,
            status="INVALID",
            summary="Falta el bloque obligatorio <!-- VERDICT_JSON ... -->.",
            p0_blockers=["Salida sin bloque VERDICT_JSON estructurado."],
            parse_error="missing_verdict_json",
        )

    try:
        data = json.loads(raw_json)
    except json.JSONDecodeError as exc:
        return AgentVerdict(
            agent=expected_agent,
            phase=expected_phase,
            status="INVALID",
            summary="Bloque VERDICT_JSON malformado.",
            p0_blockers=[f"JSON inválido en veredicto: {exc}"],
            parse_error=f"json_decode_error: {exc}",
        )

    status = str(data.get("status", "INVALID")).upper()
    if status not in VALID_STATUSES:
        status = "INVALID"

    p0_blockers = [str(x) for x in data.get("p0_blockers", []) if str(x).strip()]
    findings_raw = data.get("findings", [])
    findings = [Finding.from_dict(item) for item in findings_raw if isinstance(item, dict)]

    # Cualquier finding marcado P0 también cuenta como bloqueo P0 si status fuera APPROVE
    for item in findings:
        if item.severity == "P0":
            tag = f"{item.id}: {item.title}" if item.title else item.id
            if tag not in p0_blockers:
                p0_blockers.append(tag)

    readme_notes = [str(x) for x in data.get("readme_notes", []) if str(x).strip()]

    return AgentVerdict(
        agent=str(data.get("agent", expected_agent)),
        phase=str(data.get("phase", expected_phase)),
        status=status,
        summary=str(data.get("summary", "")).strip(),
        p0_blockers=p0_blockers,
        findings=findings,
        readme_notes=readme_notes,
        parse_error=None if status != "INVALID" else "invalid_status",
    )


def evaluate_gate(verdicts: List[AgentVerdict], gate_name: str, require_zero_p0: bool = True) -> Dict[str, Any]:
    """
    Evalúa una puerta de consenso (unanimidad de los agentes requeridos).
    Devuelve un diccionario estructurado con decision:
      - 'APPROVED' (o 'READY_FOR_PR' cuando gate_name == 'tripartite')
      - 'CHANGES_REQUESTED'
      - 'BLOCKED'
    """
    all_p0: List[str] = []
    all_readme_notes: List[str] = []
    statuses: Dict[str, str] = {}

    for v in verdicts:
        statuses[v.agent] = v.status
        for b in v.p0_blockers:
            all_p0.append(f"[{v.agent}] {b}")
        for note in v.readme_notes:
            all_readme_notes.append(f"[{v.agent}] {note}")

    has_invalid_or_block = any(v.status in {"BLOCK", "INVALID"} for v in verdicts)
    all_approved = len(verdicts) > 0 and all(v.status == "APPROVE" for v in verdicts)
    p0_clear = (len(all_p0) == 0) if require_zero_p0 else True

    if all_approved and p0_clear:
        decision = "READY_FOR_PR" if gate_name == "tripartite" else "APPROVED"
    elif has_invalid_or_block or (require_zero_p0 and len(all_p0) > 0):
        decision = "BLOCKED"
    else:
        decision = "CHANGES_REQUESTED"

    return {
        "gate": gate_name,
        "decision": decision,
        "statuses": statuses,
        "p0_blockers": all_p0,
        "readme_notes": all_readme_notes,
        "verdicts": [v.to_dict() for v in verdicts],
    }


def render_gate_markdown(title: str, gate_result: Dict[str, Any]) -> str:
    """Genera un reporte Markdown limpio para la puerta de consenso."""
    lines: List[str] = [
        f"# {title}",
        "",
        f"- **Decisión final:** `{gate_result['decision']}`",
        f"- **Bloqueos P0:** `{len(gate_result['p0_blockers'])}`",
        "",
        "## Matriz de veredictos",
        "",
        "| Agente | Fase | Veredicto | Bloqueos P0 | Hallazgos | Resumen |",
        "| --- | --- | :---: | :---: | :---: | --- |",
    ]
    for v in gate_result["verdicts"]:
        summary = v["summary"].replace("\n", " ").replace("|", "\\|")
        lines.append(
            f"| `{v['agent']}` | `{v['phase']}` | **{v['status']}** | "
            f"{len(v['p0_blockers'])} | {len(v['findings'])} | {summary} |"
        )

    if gate_result["p0_blockers"]:
        lines.extend(["", "## Bloqueos P0 (impiden avanzar)", ""])
        for b in gate_result["p0_blockers"]:
            lines.append(f"- {b}")

    lines.extend(["", "## Hallazgos consolidados", ""])
    any_findings = False
    for v in gate_result["verdicts"]:
        for f in v["findings"]:
            any_findings = True
            lines.append(f"- **[{v['agent']} · {f['severity']} · {f['id']}]** {f['title']}: {f['detail']}")
    if not any_findings:
        lines.append("- Sin hallazgos pendientes.")

    if gate_result["readme_notes"]:
        lines.extend(["", "## Notas para `preparacion-readme/README_BORRADOR.md`", ""])
        for note in gate_result["readme_notes"]:
            lines.append(f"- {note}")

    lines.append("")
    return "\n".join(lines)
