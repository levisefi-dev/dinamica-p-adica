#!/usr/bin/env python3
"""
Orquestador Multiagentes para dinamica-p-adica:
  - Fase 1 (Matemática): Gemini ⇄ Claude Code (trabajo y auditoría cruzada al mismo nivel)
  - Fase 2 (Técnica): Codex (implementación) + Gemini (auditoría técnica)
  - Fase 3 (Subfase de Auditación Tripartita): Gemini + Claude Code + Codex (consenso 3/3)

Uso:
    python3 orquestador/orchestrator.py --check-tools
    python3 orquestador/orchestrator.py --mode dry-run
    python3 orquestador/orchestrator.py --phase math --mode packets --brief brief.md
    python3 orquestador/orchestrator.py --run-id <RUN_ID> --mode packets --resume
"""

from __future__ import annotations

import argparse
import concurrent.futures
import json
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPT_DIR.parent

if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from adapters import AgentExecutionResult, BaseAdapter, detect_agent_binaries, make_adapter
from verdict import AgentVerdict, evaluate_gate, parse_verdict, render_gate_markdown


TRIPARTITE_LENSES = {
    "gemini": (
        "Coherencia global Matemática ↔ Arquitectura ↔ Documentación. "
        "Verifica que los hallazgos de tu auditoría técnica estén cerrados, "
        "que las proyecciones respeten el contrato matemático y que `preparacion-readme/` sea preciso."
    ),
    "claude": (
        "Rigor matemático de la implementación final y claridad científica/publicable. "
        "Audita que Codex haya implementado fielmente los invariantes, casos límite y precisión "
        "definidos en `math_contract.md`, y revisa la exactitud matemática del borrador de README."
    ),
    "codex": (
        "Integridad de ingeniería, modularidad, rendimiento, manejo de errores y reproducibilidad. "
        "Audita que la base de código final no tenga regresiones, fugas de precisión, deuda `P0`/`P1`, "
        "ni discrepancias con los comandos documentados en `preparacion-readme/`."
    ),
}


def load_config(config_path: Path) -> Dict[str, Any]:
    return json.loads(config_path.read_text(encoding="utf-8"))


def get_git_branch(repo_root: Path) -> str:
    proc = subprocess.run(
        ["git", "branch", "--show-current"],
        cwd=str(repo_root),
        text=True,
        capture_output=True,
        check=False,
    )
    return proc.stdout.strip()


def get_git_diff_summary(repo_root: Path) -> str:
    status_proc = subprocess.run(
        ["git", "status", "--short"],
        cwd=str(repo_root),
        text=True,
        capture_output=True,
        check=False,
    )
    stat_proc = subprocess.run(
        ["git", "diff", "--stat", "main...HEAD"],
        cwd=str(repo_root),
        text=True,
        capture_output=True,
        check=False,
    )
    parts = [
        "### git status --short",
        status_proc.stdout.strip() or "(árbol limpio)",
        "",
        "### git diff --stat main...HEAD",
        stat_proc.stdout.strip() or "(sin diferencias registradas frente a main)",
    ]
    return "\n".join(parts)


def read_text_bounded(path: Path, max_chars: int = 18000, fallback: str = "(archivo no encontrado)") -> str:
    if not path.exists():
        return fallback
    text = path.read_text(encoding="utf-8")
    if len(text) <= max_chars:
        return text
    return text[:max_chars] + f"\n\n... [truncado a {max_chars} caracteres; ver archivo completo en {path}]"


def load_prompt_template(name: str) -> str:
    return (SCRIPT_DIR / "prompts" / name).read_text(encoding="utf-8")


def render_template(template: str, values: Dict[str, Any]) -> str:
    """Reemplaza únicamente los placeholders {clave} conocidos sin romper LaTeX ni JSON."""
    out = template
    for key, val in values.items():
        out = out.replace("{" + key + "}", str(val))
    return out


class Orchestrator:
    def __init__(
        self,
        repo_root: Path,
        config: Dict[str, Any],
        mode: str,
        run_id: str,
        brief_text: str,
        max_tech_rounds: int,
    ) -> None:
        self.repo_root = repo_root
        self.config = config
        self.mode = mode
        self.run_id = run_id
        self.run_dir = SCRIPT_DIR / "runs" / run_id
        self.reports_dir = self.run_dir / "reports"
        self.run_dir.mkdir(parents=True, exist_ok=True)
        self.reports_dir.mkdir(parents=True, exist_ok=True)
        self.state_path = self.run_dir / "state.json"
        self.brief_text = brief_text
        self.max_tech_rounds = max_tech_rounds
        self.adapter: BaseAdapter = make_adapter(mode, repo_root, self.run_dir, config)
        self.state: Dict[str, Any] = self._load_or_init_state()

    def _load_or_init_state(self) -> Dict[str, Any]:
        if self.state_path.exists():
            return json.loads(self.state_path.read_text(encoding="utf-8"))
        state = {
            "run_id": self.run_id,
            "mode": self.mode,
            "branch": get_git_branch(self.repo_root),
            "created_at_utc": datetime.now(timezone.utc).isoformat(),
            "phases": {
                "math": {"status": "pending"},
                "tech": {"status": "pending"},
                "tripartite": {"status": "pending"},
            },
            "final_decision": "IN_PROGRESS",
        }
        self._save_state(state)
        return state

    def _save_state(self, state: Optional[Dict[str, Any]] = None) -> None:
        target = state if state is not None else self.state
        target["updated_at_utc"] = datetime.now(timezone.utc).isoformat()
        self.state_path.write_text(json.dumps(target, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    def _run_parallel_steps(
        self,
        jobs: List[Tuple[str, str, str, str, bool]],
    ) -> Dict[str, AgentExecutionResult]:
        """Ejecuta pasos independientes en paralelo cuando parallel_peers está activo."""
        parallel = bool(self.config.get("workflow", {}).get("parallel_peers", True)) and len(jobs) > 1
        results: Dict[str, AgentExecutionResult] = {}
        if parallel:
            with concurrent.futures.ThreadPoolExecutor(max_workers=len(jobs)) as pool:
                future_map = {
                    pool.submit(self.adapter.run_step, agent_id, step_id, phase_id, prompt, readonly): step_id
                    for (agent_id, step_id, phase_id, prompt, readonly) in jobs
                }
                for fut in concurrent.futures.as_completed(future_map):
                    step_id = future_map[fut]
                    results[step_id] = fut.result()
        else:
            for agent_id, step_id, phase_id, prompt, readonly in jobs:
                results[step_id] = self.adapter.run_step(agent_id, step_id, phase_id, prompt, readonly)
        return results

    def _check_pending_packets(self, results: Dict[str, AgentExecutionResult], stage_label: str) -> bool:
        pending = [r for r in results.values() if not r.completed]
        if not pending:
            return False
        print(f"\n[PAUSA · {stage_label}] Paquetes de prompt generados en modo 'packets':")
        for r in pending:
            print(f"  - Agente '{r.agent_id}' ({r.step_id}):")
            print(f"      Prompt:  {r.packet_path}")
            print(f"      Guardar: {r.output_path}")
        print(
            f"\nCuando guardes las respuestas (con su bloque <!-- VERDICT_JSON ... -->), reanuda con:\n"
            f"  python3 orquestador/orchestrator.py --run-id {self.run_id} --mode packets --resume\n"
        )
        return True

    # ------------------------------------------------------------------
    # Fase 1: Matemática (Gemini ⇄ Claude Code al mismo nivel)
    # ------------------------------------------------------------------
    def run_phase_math(self) -> bool:
        print("\n=== FASE 1 · MATEMÁTICA (Gemini ⇄ Claude Code · Nivel paritario) ===")
        inputs = self.config["inputs"]
        math_docs = read_text_bounded(self.repo_root / inputs["math_docs"])
        tech_checklist = read_text_bounded(self.repo_root / inputs["technical_checklist"])

        # Subfase 1A: Propuestas independientes en paralelo
        tpl_work = load_prompt_template("01_math_peer_work.md")
        p_gem_1a = render_template(
            tpl_work,
            {
                "agent_id": "gemini",
                "agent_name": "Gemini",
                "peer_name": "Claude Code",
                "math_brief": self.brief_text,
                "math_docs_excerpt": math_docs,
                "tech_checklist_excerpt": tech_checklist,
            },
        )
        p_cla_1a = render_template(
            tpl_work,
            {
                "agent_id": "claude",
                "agent_name": "Claude Code",
                "peer_name": "Gemini",
                "math_brief": self.brief_text,
                "math_docs_excerpt": math_docs,
                "tech_checklist_excerpt": tech_checklist,
            },
        )
        res_1a = self._run_parallel_steps(
            [
                ("gemini", "1a_math_gemini_proposal", "math_peer_work", p_gem_1a, True),
                ("claude", "1a_math_claude_proposal", "math_peer_work", p_cla_1a, True),
            ]
        )
        if self._check_pending_packets(res_1a, "Fase 1A · Propuestas matemáticas"):
            self.state["phases"]["math"]["status"] = "waiting_for_packets_1a"
            self._save_state()
            return False

        gem_prop = res_1a["1a_math_gemini_proposal"].text
        cla_prop = res_1a["1a_math_claude_proposal"].text

        # Subfase 1B: Auditoría cruzada simétrica en paralelo
        tpl_audit = load_prompt_template("02_math_peer_audit.md")
        p_gem_1b = render_template(
            tpl_audit,
            {
                "agent_id": "gemini",
                "agent_name": "Gemini",
                "peer_name": "Claude Code",
                "math_brief": self.brief_text,
                "own_proposal": gem_prop,
                "peer_proposal": cla_prop,
            },
        )
        p_cla_1b = render_template(
            tpl_audit,
            {
                "agent_id": "claude",
                "agent_name": "Claude Code",
                "peer_name": "Gemini",
                "math_brief": self.brief_text,
                "own_proposal": cla_prop,
                "peer_proposal": gem_prop,
            },
        )
        res_1b = self._run_parallel_steps(
            [
                ("gemini", "1b_math_gemini_audits_claude", "math_peer_audit", p_gem_1b, True),
                ("claude", "1b_math_claude_audits_gemini", "math_peer_audit", p_cla_1b, True),
            ]
        )
        if self._check_pending_packets(res_1b, "Fase 1B · Auditoría cruzada matemática"):
            self.state["phases"]["math"]["status"] = "waiting_for_packets_1b"
            self._save_state()
            return False

        gem_audit = res_1b["1b_math_gemini_audits_claude"].text
        cla_audit = res_1b["1b_math_claude_audits_gemini"].text

        # Subfase 1C: Síntesis y ratificación paritaria del Contrato Matemático
        tpl_syn = load_prompt_template("03_math_synthesis.md")
        p_gem_1c = render_template(
            tpl_syn,
            {
                "agent_id": "gemini",
                "agent_name": "Gemini",
                "math_brief": self.brief_text,
                "gemini_proposal": gem_prop,
                "claude_proposal": cla_prop,
                "gemini_audit": gem_audit,
                "claude_audit": cla_audit,
            },
        )
        p_cla_1c = render_template(
            tpl_syn,
            {
                "agent_id": "claude",
                "agent_name": "Claude Code",
                "math_brief": self.brief_text,
                "gemini_proposal": gem_prop,
                "claude_proposal": cla_prop,
                "gemini_audit": gem_audit,
                "claude_audit": cla_audit,
            },
        )
        res_1c = self._run_parallel_steps(
            [
                ("gemini", "1c_math_contract_gemini", "math_synthesis", p_gem_1c, True),
                ("claude", "1c_math_contract_claude", "math_synthesis", p_cla_1c, True),
            ]
        )
        if self._check_pending_packets(res_1c, "Fase 1C · Ratificación del Contrato Matemático"):
            self.state["phases"]["math"]["status"] = "waiting_for_packets_1c"
            self._save_state()
            return False

        v_gem = parse_verdict(res_1c["1c_math_contract_gemini"].text, "gemini", "math_synthesis")
        v_cla = parse_verdict(res_1c["1c_math_contract_claude"].text, "claude", "math_synthesis")
        req_zero_p0 = bool(self.config.get("workflow", {}).get("require_zero_p0_blockers", True))
        gate = evaluate_gate([v_gem, v_cla], gate_name="math", require_zero_p0=req_zero_p0)

        contract_md = (
            "# Contrato Matemático Consolidado (Fase 1 · Gemini ⇄ Claude Code)\n\n"
            + render_gate_markdown("Puerta de Consenso Matemático", gate)
            + "\n---\n\n## Síntesis ratificada por Gemini\n\n"
            + res_1c["1c_math_contract_gemini"].text
            + "\n\n---\n\n## Síntesis ratificada por Claude Code\n\n"
            + res_1c["1c_math_contract_claude"].text
            + "\n"
        )
        contract_path = self.reports_dir / "math_contract.md"
        contract_path.write_text(contract_md, encoding="utf-8")
        (self.reports_dir / "math_gate.json").write_text(
            json.dumps(gate, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
        )

        self.state["phases"]["math"] = {
            "status": gate["decision"],
            "contract_path": str(contract_path),
            "gate": gate,
        }
        self._save_state()
        print(f"[Fase 1 · Matemática] Decisión: {gate['decision']} -> {contract_path}")
        return gate["decision"] == "APPROVED"

    # ------------------------------------------------------------------
    # Fase 2: Técnica (Codex implementa + Gemini audita)
    # ------------------------------------------------------------------
    def run_phase_tech(self) -> bool:
        print("\n=== FASE 2 · TÉCNICA (Codex implementa · Gemini audita) ===")
        inputs = self.config["inputs"]
        tech_checklist = read_text_bounded(self.repo_root / inputs["technical_checklist"])
        run_contract = self.reports_dir / "math_contract.md"
        repo_contract = self.repo_root / "docs" / "MATH_CONTRACT.md"
        contract_path = repo_contract if repo_contract.exists() else run_contract
        math_contract = read_text_bounded(
            contract_path,
            fallback="(Fase Matemática no ejecutada en esta corrida; basarse en brief y checklist técnico.)",
        )

        tpl_codex = load_prompt_template("04_tech_codex_work.md")
        tpl_gem_aud = load_prompt_template("05_tech_gemini_audit.md")
        req_zero_p0 = bool(self.config.get("workflow", {}).get("require_zero_p0_blockers", True))

        previous_feedback = "(Primera ronda: sin hallazgos previos.)"
        last_codex_text = ""
        last_audit_text = ""
        last_gate: Dict[str, Any] = {}

        for round_num in range(1, self.max_tech_rounds + 1):
            print(f"--- Fase 2 · Ronda {round_num}/{self.max_tech_rounds} ---")
            p_codex = render_template(
                tpl_codex,
                {
                    "round_num": round_num,
                    "math_contract": math_contract,
                    "tech_checklist": tech_checklist,
                    "previous_audit_feedback": previous_feedback,
                },
            )
            step_codex = f"2a_tech_codex_r{round_num}"
            res_codex = self._run_parallel_steps([("codex", step_codex, "tech_codex_work", p_codex, False)])
            if self._check_pending_packets(res_codex, f"Fase 2A · Codex (Ronda {round_num})"):
                self.state["phases"]["tech"]["status"] = f"waiting_for_packets_2a_r{round_num}"
                self._save_state()
                return False

            last_codex_text = res_codex[step_codex].text
            diff_summary = get_git_diff_summary(self.repo_root)

            p_gem = render_template(
                tpl_gem_aud,
                {
                    "round_num": round_num,
                    "math_contract": math_contract,
                    "tech_checklist": tech_checklist,
                    "codex_report": last_codex_text,
                    "git_diff_summary": diff_summary,
                },
            )
            step_gem = f"2b_tech_gemini_audit_r{round_num}"
            res_gem = self._run_parallel_steps([("gemini", step_gem, "tech_gemini_audit", p_gem, True)])
            if self._check_pending_packets(res_gem, f"Fase 2B · Auditoría Gemini (Ronda {round_num})"):
                self.state["phases"]["tech"]["status"] = f"waiting_for_packets_2b_r{round_num}"
                self._save_state()
                return False

            last_audit_text = res_gem[step_gem].text
            v_gem = parse_verdict(last_audit_text, "gemini", "tech_gemini_audit")
            last_gate = evaluate_gate([v_gem], gate_name="tech", require_zero_p0=req_zero_p0)

            report_path = self.reports_dir / f"tech_audit_r{round_num}.md"
            report_path.write_text(
                render_gate_markdown(f"Auditoría Técnica de Gemini (Ronda {round_num})", last_gate)
                + "\n---\n\n"
                + last_audit_text,
                encoding="utf-8",
            )
            print(f"[Fase 2 · Ronda {round_num}] Decisión Gemini: {last_gate['decision']} -> {report_path}")

            if last_gate["decision"] == "APPROVED":
                break
            if last_gate["decision"] == "BLOCKED":
                break
            previous_feedback = last_audit_text

        (self.reports_dir / "tech_codex_final.md").write_text(last_codex_text, encoding="utf-8")
        (self.reports_dir / "tech_gemini_audit_final.md").write_text(last_audit_text, encoding="utf-8")
        (self.reports_dir / "tech_gate.json").write_text(
            json.dumps(last_gate, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
        )

        self.state["phases"]["tech"] = {
            "status": last_gate.get("decision", "BLOCKED"),
            "gate": last_gate,
        }
        self._save_state()
        return last_gate.get("decision") == "APPROVED"

    # ------------------------------------------------------------------
    # Fase 3: Subfase de Auditación Tripartita (Gemini + Claude Code + Codex)
    # ------------------------------------------------------------------
    def run_phase_tripartite(self) -> bool:
        print("\n=== FASE 3 · SUBFASE DE AUDITACIÓN TRIPARTITA (Gemini + Claude Code + Codex) ===")
        inputs = self.config["inputs"]
        math_contract = read_text_bounded(
            self.reports_dir / "math_contract.md",
            fallback="(Sin contrato matemático previo en esta corrida.)",
        )
        codex_report = read_text_bounded(
            self.reports_dir / "tech_codex_final.md",
            fallback="(Sin reporte de Codex previo en esta corrida.)",
        )
        gemini_tech_audit = read_text_bounded(
            self.reports_dir / "tech_gemini_audit_final.md",
            fallback="(Sin auditoría técnica previa de Gemini en esta corrida.)",
        )
        readme_draft = read_text_bounded(self.repo_root / inputs["readme_draft"])
        diff_summary = get_git_diff_summary(self.repo_root)

        tpl_tri = load_prompt_template("06_tripartite_audit.md")
        jobs: List[Tuple[str, str, str, str, bool]] = []
        for agent_id in ("gemini", "claude", "codex"):
            agent_name = self.config["agents"][agent_id]["display_name"]
            prompt = render_template(
                tpl_tri,
                {
                    "agent_id": agent_id,
                    "agent_name": agent_name,
                    "tripartite_lens": TRIPARTITE_LENSES[agent_id],
                    "math_contract": math_contract,
                    "codex_report": codex_report,
                    "gemini_tech_audit": gemini_tech_audit,
                    "readme_draft": readme_draft,
                    "git_diff_summary": diff_summary,
                },
            )
            jobs.append((agent_id, f"3a_tripartite_{agent_id}", "tripartite_audit", prompt, True))

        res_3a = self._run_parallel_steps(jobs)
        if self._check_pending_packets(res_3a, "Fase 3A · Auditación Tripartita"):
            self.state["phases"]["tripartite"]["status"] = "waiting_for_packets_3a"
            self._save_state()
            return False

        verdicts: List[AgentVerdict] = [
            parse_verdict(res_3a[f"3a_tripartite_{agent_id}"].text, agent_id, "tripartite_audit")
            for agent_id in ("gemini", "claude", "codex")
        ]
        req_zero_p0 = bool(self.config.get("workflow", {}).get("require_zero_p0_blockers", True))
        gate = evaluate_gate(verdicts, gate_name="tripartite", require_zero_p0=req_zero_p0)

        verdict_md = render_gate_markdown("Veredicto Final · Auditoría Tripartita (Gemini + Claude Code + Codex)", gate)
        verdict_md += (
            "\n## Siguiente paso obligatorio\n\n"
            + (
                "- Los 3 agentes aprobaron sin bloqueos `P0`. Revisa los cambios y abre el Pull Request "
                "desde `luis-version` hacia `main` solicitando aprobación a `@levisefi-dev`.\n"
                if gate["decision"] == "READY_FOR_PR"
                else "- Atiende los bloqueos/hallazgos listados arriba antes de abrir el Pull Request hacia `main`.\n"
            )
        )

        md_path = self.reports_dir / "tripartite_verdict.md"
        json_path = self.reports_dir / "tripartite_verdict.json"
        md_path.write_text(verdict_md, encoding="utf-8")
        json_path.write_text(json.dumps(gate, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

        self.state["phases"]["tripartite"] = {
            "status": gate["decision"],
            "report_path": str(md_path),
            "gate": gate,
        }
        self.state["final_decision"] = gate["decision"]
        self._save_state()
        print(f"[Fase 3 · Tripartita] Decisión final: {gate['decision']} -> {md_path}")
        return gate["decision"] == "READY_FOR_PR"


def print_tool_check(config: Dict[str, Any]) -> None:
    detected = detect_agent_binaries(config)
    print("Estado de CLIs multiagente detectados:\n")
    missing = []
    for agent_id, path in detected.items():
        name = config["agents"][agent_id]["display_name"]
        if path:
            print(f"  [OK]      {name:<12} ({agent_id}) -> {path}")
        else:
            print(f"  [FALTA]   {name:<12} ({agent_id}) -> no encontrado en PATH")
            missing.append(agent_id)
    print("")
    if missing:
        print(
            "Recomendación: usa '--mode packets' para generar prompts autocontenidos y correr los "
            "agentes faltantes manualmente (o instala/agrega a PATH: " + ", ".join(missing) + ")."
        )
    else:
        print("Los 3 CLIs están disponibles. Puedes ejecutar '--mode live' o '--mode packets'.")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Orquestador multiagentes (Gemini + Claude Code + Codex) para dinamica-p-adica."
    )
    parser.add_argument(
        "--check-tools",
        action="store_true",
        help="Comprueba la disponibilidad de los CLIs gemini, claude y codex y sale.",
    )
    parser.add_argument(
        "--phase",
        choices=["all", "math", "tech", "tripartite"],
        default="all",
        help="Fase a ejecutar (por defecto: all).",
    )
    parser.add_argument(
        "--mode",
        choices=["dry-run", "packets", "live"],
        default="packets",
        help="Modo de ejecución: dry-run (simulado), packets (híbrido/manual) o live (CLIs reales).",
    )
    parser.add_argument(
        "--brief",
        type=str,
        default=None,
        help="Ruta a un archivo Markdown con el brief matemático/técnico del usuario.",
    )
    parser.add_argument(
        "--run-id",
        type=str,
        default=None,
        help="Identificador de corrida (por defecto genera timestamp UTC).",
    )
    parser.add_argument(
        "--resume",
        action="store_true",
        help="Reanuda una corrida existente indicada en --run-id.",
    )
    parser.add_argument(
        "--max-tech-rounds",
        type=int,
        default=None,
        help="Máximo de rondas Codex -> Gemini en la Fase 2 (por defecto el valor en config.json).",
    )
    parser.add_argument(
        "--allow-any-branch",
        action="store_true",
        help="Omite la verificación de rama bloqueada (solo para pruebas locales; nunca usar en main para editar).",
    )
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    config = load_config(SCRIPT_DIR / "config.json")

    if args.check_tools:
        print_tool_check(config)
        return 0

    branch = get_git_branch(REPO_ROOT)
    blocked = set(config.get("git_policy", {}).get("blocked_branches", ["main", "master"]))
    if not args.allow_any_branch and branch in blocked:
        print(
            f"ERROR: Rama actual '{branch}' está bloqueada por política del proyecto.\n"
            f"Cambia primero a '{config['git_policy'].get('preferred_branch', 'luis-version')}'.",
            file=sys.stderr,
        )
        return 2

    if args.resume and not args.run_id:
        print("ERROR: --resume requiere especificar --run-id <ID>.", file=sys.stderr)
        return 2

    run_id = args.run_id or datetime.now(timezone.utc).strftime("run_%Y%m%d_%H%M%S")
    if args.brief:
        brief_path = Path(args.brief)
        if not brief_path.is_absolute():
            brief_path = REPO_ROOT / brief_path
        brief_text = brief_path.read_text(encoding="utf-8")
    else:
        default_brief = REPO_ROOT / config.get("inputs", {}).get("math_foundations", "docs/FUNDAMENTOS_SISTEMA.md")
        if default_brief.exists():
            brief_text = default_brief.read_text(encoding="utf-8")
        else:
            brief_text = (
                "Brief pendiente de detallar por el usuario: abordar problemas matemáticos de visualización "
                "en P¹(Q_p) y refactorizar la arquitectura técnica hacia una versión modular publicable."
            )

    max_rounds = args.max_tech_rounds or int(config.get("workflow", {}).get("max_tech_rounds", 2))
    orch = Orchestrator(
        repo_root=REPO_ROOT,
        config=config,
        mode=args.mode,
        run_id=run_id,
        brief_text=brief_text,
        max_tech_rounds=max_rounds,
    )

    print(f"Orquestador iniciado · run_id={run_id} · mode={args.mode} · branch={branch} · phase={args.phase}")

    if args.phase in {"all", "math"}:
        ok_math = orch.run_phase_math()
        if not ok_math:
            return 0 if args.mode == "packets" else 1

    if args.phase in {"all", "tech"}:
        ok_tech = orch.run_phase_tech()
        if not ok_tech:
            return 0 if args.mode == "packets" else 1

    if args.phase in {"all", "tripartite"}:
        ok_tri = orch.run_phase_tripartite()
        if not ok_tri:
            return 0 if args.mode == "packets" else 1

    print(f"\nPipeline completado. Estado guardado en: {orch.state_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
