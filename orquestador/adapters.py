"""
Adaptadores de ejecución para los agentes Gemini, Claude Code y Codex.

Soporta tres modos:
- live: invoca los CLIs reales configurados en config.json.
- packets: genera paquetes de prompts autocontenidos y lee salidas manuales en --resume.
- dry-run: simula salidas con VERDICT_JSON para probar todo el flujo end-to-end.
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, List, Optional


@dataclass
class AgentExecutionResult:
    agent_id: str
    step_id: str
    mode: str
    completed: bool
    output_path: Path
    packet_path: Path
    text: str
    stderr: str = ""
    return_code: int = 0


def build_extended_env(extra_dirs: List[str]) -> Dict[str, str]:
    env = dict(os.environ)
    current = env.get("PATH", "")
    parts = [p for p in current.split(os.pathsep) if p]
    for raw_dir in extra_dirs:
        expanded = os.path.expanduser(raw_dir)
        if expanded not in parts and os.path.isdir(expanded):
            parts.insert(0, expanded)
    env["PATH"] = os.pathsep.join(parts)
    return env


def detect_agent_binaries(config: Dict[str, Any]) -> Dict[str, Optional[str]]:
    env = build_extended_env(config.get("extra_path_dirs", []))
    found: Dict[str, Optional[str]] = {}
    for agent_id, spec in config.get("agents", {}).items():
        binary = spec.get("binary", agent_id)
        found[agent_id] = shutil.which(binary, path=env.get("PATH"))
    return found


class BaseAdapter:
    def __init__(self, repo_root: Path, run_dir: Path, config: Dict[str, Any]) -> None:
        self.repo_root = repo_root
        self.run_dir = run_dir
        self.config = config
        self.packets_dir = run_dir / "packets"
        self.outputs_dir = run_dir / "outputs"
        self.packets_dir.mkdir(parents=True, exist_ok=True)
        self.outputs_dir.mkdir(parents=True, exist_ok=True)

    def run_step(
        self,
        agent_id: str,
        step_id: str,
        phase_id: str,
        prompt: str,
        readonly: bool = True,
    ) -> AgentExecutionResult:
        raise NotImplementedError


class DryRunAdapter(BaseAdapter):
    """Genera respuestas simuladas estructuralmente válidas para probar el orquestador."""

    def run_step(
        self,
        agent_id: str,
        step_id: str,
        phase_id: str,
        prompt: str,
        readonly: bool = True,
    ) -> AgentExecutionResult:
        packet_path = self.packets_dir / f"{step_id}.prompt.md"
        output_path = self.outputs_dir / f"{step_id}.md"
        packet_path.write_text(prompt, encoding="utf-8")

        status = "PROPOSED" if phase_id in {"math_peer_work", "tech_codex_work"} else "APPROVE"
        verdict = {
            "agent": agent_id,
            "phase": phase_id,
            "status": status,
            "summary": f"[DRY-RUN] Ejecución simulada exitosa de {agent_id} en {step_id}.",
            "p0_blockers": [],
            "findings": [],
            "readme_notes": [f"[DRY-RUN] Nota de ejemplo generada por {agent_id} en {step_id}."],
        }
        body = (
            f"# Salida simulada ({step_id})\n\n"
            f"- **Agente:** `{agent_id}`\n"
            f"- **Fase:** `{phase_id}`\n"
            f"- **Modo:** `dry-run` (readonly={readonly})\n\n"
            "Contenido simulado para validar la máquina de estados, el consenso y los reportes.\n\n"
            "<!-- VERDICT_JSON\n"
            f"{json.dumps(verdict, indent=2, ensure_ascii=False)}\n"
            "-->\n"
        )
        output_path.write_text(body, encoding="utf-8")
        return AgentExecutionResult(
            agent_id=agent_id,
            step_id=step_id,
            mode="dry-run",
            completed=True,
            output_path=output_path,
            packet_path=packet_path,
            text=body,
        )


class PacketAdapter(BaseAdapter):
    """
    Exporta el prompt listo para ejecutar manualmente (en Antigravity, Claude Code o Codex).
    Si ya existe outputs/<step_id>.md (al usar --resume), lo lee y continúa el flujo.
    """

    def run_step(
        self,
        agent_id: str,
        step_id: str,
        phase_id: str,
        prompt: str,
        readonly: bool = True,
    ) -> AgentExecutionResult:
        packet_path = self.packets_dir / f"{step_id}.prompt.md"
        output_path = self.outputs_dir / f"{step_id}.md"
        packet_path.write_text(prompt, encoding="utf-8")

        if output_path.exists() and output_path.read_text(encoding="utf-8").strip():
            text = output_path.read_text(encoding="utf-8")
            return AgentExecutionResult(
                agent_id=agent_id,
                step_id=step_id,
                mode="packets",
                completed=True,
                output_path=output_path,
                packet_path=packet_path,
                text=text,
            )

        return AgentExecutionResult(
            agent_id=agent_id,
            step_id=step_id,
            mode="packets",
            completed=False,
            output_path=output_path,
            packet_path=packet_path,
            text="",
        )


class CliAdapter(BaseAdapter):
    """Ejecuta los CLIs reales configurados en orquestador/config.json."""

    def __init__(self, repo_root: Path, run_dir: Path, config: Dict[str, Any]) -> None:
        super().__init__(repo_root, run_dir, config)
        self.env = build_extended_env(config.get("extra_path_dirs", []))

    def run_step(
        self,
        agent_id: str,
        step_id: str,
        phase_id: str,
        prompt: str,
        readonly: bool = True,
    ) -> AgentExecutionResult:
        packet_path = self.packets_dir / f"{step_id}.prompt.md"
        output_path = self.outputs_dir / f"{step_id}.md"
        packet_path.write_text(prompt, encoding="utf-8")

        if output_path.exists() and output_path.read_text(encoding="utf-8").strip():
            return AgentExecutionResult(
                agent_id=agent_id,
                step_id=step_id,
                mode="live",
                completed=True,
                output_path=output_path,
                packet_path=packet_path,
                text=output_path.read_text(encoding="utf-8"),
            )

        spec = self.config["agents"][agent_id]
        cmd_list = list(spec.get("readonly_command") if (readonly and spec.get("readonly_command")) else spec["command"])
        binary_path = shutil.which(cmd_list[0], path=self.env.get("PATH"))
        if not binary_path:
            raise RuntimeError(
                f"No se encontró el binario '{cmd_list[0]}' para el agente '{agent_id}'. "
                f"Instálalo/agrégalo a PATH o usa '--mode packets' para ejecución híbrida."
            )
        cmd_list[0] = binary_path

        timeout = int(spec.get("timeout_seconds", 600))
        prompt_mode = spec.get("prompt_mode", "stdin")

        if prompt_mode == "arg":
            cmd_list.append(prompt)
            stdin_data = None
        else:
            stdin_data = prompt

        proc = subprocess.run(
            cmd_list,
            input=stdin_data,
            text=True,
            capture_output=True,
            cwd=str(self.repo_root),
            env=self.env,
            timeout=timeout,
            check=False,
        )
        stdout = proc.stdout or ""
        stderr = proc.stderr or ""
        if proc.returncode != 0:
            err_log = self.outputs_dir / f"{step_id}.stderr.log"
            err_log.write_text(stderr, encoding="utf-8")
            raise RuntimeError(
                f"El agente '{agent_id}' falló en '{step_id}' (exit={proc.returncode}). "
                f"Revisa {err_log}."
            )

        output_path.write_text(stdout, encoding="utf-8")
        return AgentExecutionResult(
            agent_id=agent_id,
            step_id=step_id,
            mode="live",
            completed=True,
            output_path=output_path,
            packet_path=packet_path,
            text=stdout,
            stderr=stderr,
            return_code=proc.returncode,
        )


def make_adapter(mode: str, repo_root: Path, run_dir: Path, config: Dict[str, Any]) -> BaseAdapter:
    if mode == "dry-run":
        return DryRunAdapter(repo_root, run_dir, config)
    if mode == "packets":
        return PacketAdapter(repo_root, run_dir, config)
    if mode == "live":
        return CliAdapter(repo_root, run_dir, config)
    raise ValueError(f"Modo no soportado: {mode}")
