"""
Animación en GIF de la dinámica de una función racional f(z) sobre P^1(Q_p),
construida sobre la representación fractal estereográfica de Q_p.py.

Ejemplo de uso:
    python Qp_dynamics.py --list
    python Qp_dynamics.py --map newton --p 5 --iters 6
    python Qp_dynamics.py --maps cayley_4cycle singer_cycle breathing_4cycle
    python Qp_dynamics.py --all --p 5
    python Qp_dynamics.py --expr "(z^2 + 1)/(2*z)" --p 5 --iters 6
    python Qp_dynamics.py --verify-only --all
"""

from __future__ import annotations

import argparse
import ast
import math
import os
import time
from dataclasses import dataclass
from typing import Callable, Dict, List, Optional, Tuple, Union

import matplotlib

matplotlib.use("Agg")

import matplotlib.colors as mcolors
import matplotlib.pyplot as plt
import numpy as np
from matplotlib.collections import LineCollection
from PIL import Image


# ---------------------------------------------------------------------------
# 1. Aritmética proyectiva p-ádica exacta en P^1(Q_p)
# ---------------------------------------------------------------------------

MOD_PRECISION = 40  # Trabajamos módulo p^40


def vp(n: int, p: int) -> int:
    """Valoración p-ádica de un entero n (devuelve MOD_PRECISION + 1 si n == 0)."""
    if n == 0:
        return MOD_PRECISION + 1
    v = 0
    while n % p == 0:
        n //= p
        v += 1
    return v


def normalize_homogeneous(X: int, Y: int, p: int, prec: int = MOD_PRECISION) -> Tuple[int, int]:
    """Normaliza (X, Y) en P^1(Q_p) para que min(v_p(X), v_p(Y)) = 0 módulo p^prec."""
    mod = p**prec
    X %= mod
    Y %= mod
    if X == 0 and Y == 0:
        # Caso degenerado (p.ej., pérdida de precisión extrema); fijamos a 0/1
        return 0, 1
    vx = vp(X, p) if X != 0 else prec + 1
    vy = vp(Y, p) if Y != 0 else prec + 1
    vmin = min(vx, vy)
    if vmin > 0 and vmin <= prec:
        div = p**vmin
        X //= div
        Y //= div
    return X % mod, Y % mod


@dataclass(frozen=True)
class ProjectivePoint:
    """Punto en P^1(Q_p) en coordenadas homogéneas normalizadas (X, Y) mod p^prec."""

    X: int
    Y: int
    p: int
    prec: int = MOD_PRECISION

    @classmethod
    def from_xy(cls, X: int, Y: int, p: int, prec: int = MOD_PRECISION) -> "ProjectivePoint":
        Xn, Yn = normalize_homogeneous(X, Y, p, prec)
        return cls(Xn, Yn, p, prec)

    @property
    def region(self) -> str:
        x_div = (self.X % self.p) == 0
        y_div = (self.Y % self.p) == 0
        if x_div and not y_div:
            return "center"
        if not x_div and not y_div:
            return "unit"
        return "inf"

    def affine_value(self) -> int:
        """Valor u = X * Y^{-1} mod p^prec (válido para center y unit)."""
        mod = self.p**self.prec
        return (self.X * pow(self.Y, -1, mod)) % mod

    def inverse_value(self) -> int:
        """Valor w = Y * X^{-1} mod p^prec (válido para inf; w=0 es ∞)."""
        mod = self.p**self.prec
        return (self.Y * pow(self.X, -1, mod)) % mod


def _map_newton(X: int, Y: int, p: int) -> Tuple[int, int]:
    return X * X + Y * Y, 2 * X * Y


def _map_inv_square(X: int, Y: int, p: int) -> Tuple[int, int]:
    return Y * Y, X * X


def _map_mobius_3(X: int, Y: int, p: int) -> Tuple[int, int]:
    return Y, Y - X


def _map_julia_bad(X: int, Y: int, p: int) -> Tuple[int, int]:
    return X * X - X * Y, p * Y * Y


def _map_cayley_4cycle(X: int, Y: int, p: int) -> Tuple[int, int]:
    return X - Y, X + Y


_SINGER_CACHE: Dict[int, Tuple[int, int]] = {}


def _find_singer_params(p: int) -> Tuple[int, int]:
    """
    Encuentra (a, c) tales que f(z) = (a*z + c) / z actúe como un único (p+1)-ciclo
    sobre P^1(F_p), visitando absolutamente todas las regiones (∞, 0 y las p-1 unidades).
    """
    if p in _SINGER_CACHE:
        return _SINGER_CACHE[p]

    def step_mod_p(x: int, y: int, a: int, c: int) -> Tuple[int, int]:
        nx = (a * x + c * y) % p
        ny = x % p
        if nx == 0:
            return (0, 1)
        if ny == 0:
            return (1, 0)
        inv = pow(ny, -1, p)
        return ((nx * inv) % p, 1)

    for a in range(1, p):
        for c in range(1, p):
            # Verificar determinante != 0 mod p (equivale a c != 0)
            visited = set()
            cur = (1, 0)  # ∞
            for _ in range(p + 1):
                if cur in visited:
                    break
                visited.add(cur)
                cur = step_mod_p(cur[0], cur[1], a, c)
            if len(visited) == p + 1 and cur == (1, 0):
                _SINGER_CACHE[p] = (a, c)
                return a, c

    raise RuntimeError(f"No se encontró un ciclo de Singer para p={p}.")


def _map_singer_cycle(X: int, Y: int, p: int) -> Tuple[int, int]:
    a, c = _find_singer_params(p)
    return a * X + c * Y, X


def _singer_formula(p: int) -> str:
    a, c = _find_singer_params(p)
    num = "z" if a == 1 else f"{a}z"
    return f"f(z) = ({num} + {c}) / z"


def _map_breathing_4cycle(X: int, Y: int, p: int) -> Tuple[int, int]:
    return Y * Y, X * X + Y * Y


def _map_loxodromic(X: int, Y: int, p: int) -> Tuple[int, int]:
    return (p + 1) * X + (p - 1) * Y, (p - 1) * X + (p + 1) * Y


def _map_teichmuller_newton(X: int, Y: int, p: int) -> Tuple[int, int]:
    xp_m2 = X ** (p - 2)
    return (p - 2) * (xp_m2 * X) + (Y ** (p - 1)), (p - 1) * xp_m2 * Y


def _map_odometer(X: int, Y: int, p: int) -> Tuple[int, int]:
    return X + Y, Y


def _map_implosion_2cycle(X: int, Y: int, p: int) -> Tuple[int, int]:
    return X * X - Y * Y, X * X + Y * Y


def _map_lattes(X: int, Y: int, p: int) -> Tuple[int, int]:
    x2 = X * X
    y2 = Y * Y
    s = x2 + y2
    return s * s, 4 * X * Y * (x2 - y2)


def _map_horseshoe(X: int, Y: int, p: int) -> Tuple[int, int]:
    return X * X - Y * Y, p * X * Y


def _map_basilica(X: int, Y: int, p: int) -> Tuple[int, int]:
    return X * X - Y * Y, Y * Y


@dataclass(frozen=True)
class RationalMapSpec:
    key: str
    func: Callable[[int, int, int], Tuple[int, int]]
    title: str
    formula: Union[str, Callable[[int], str]]
    subtitle: str
    legend_items: Tuple[Tuple[str, str], ...]
    default_iters: int = 6

    def resolve_formula(self, p: int) -> str:
        return self.formula(p) if callable(self.formula) else self.formula


RATIONAL_MAPS: Dict[str, RationalMapSpec] = {
    "newton": RationalMapSpec(
        key="newton",
        func=_map_newton,
        title="Dinámica p-ádica · Método de Newton",
        formula="f(z) = (z² + 1) / (2z)",
        subtitle="sobre la recta proyectiva no arquimediana P¹(Qₚ)",
        legend_items=(
            ("#ff9f68", "Centro (0 → ∞)"),
            ("#ff5e5b", "Unidades ±1 (atractores)"),
            ("#a3e635", "±2 → 0 → ∞"),
            ("#60c8e8", "Bosque ∞ (ciclo 4)"),
        ),
        default_iters=6,
    ),
    "inv_square": RationalMapSpec(
        key="inv_square",
        func=_map_inv_square,
        title="Dinámica p-ádica · Inversión cuadrática",
        formula="f(z) = 1 / z²",
        subtitle="sobre la recta proyectiva no arquimediana P¹(Qₚ)",
        legend_items=(
            ("#ff9f68", "Centro 0 ↔ Bosque ∞"),
            ("#ff5e5b", "Anillo unitario (isometría)"),
            ("#60c8e8", "Bosque ∞ ↔ Centro 0"),
        ),
        default_iters=6,
    ),
    "mobius_3": RationalMapSpec(
        key="mobius_3",
        func=_map_mobius_3,
        title="Dinámica p-ádica · Transformación de Möbius",
        formula="f(z) = 1 / (1 − z)",
        subtitle="biyección de orden 3 sobre P¹(Qₚ)",
        legend_items=(
            ("#ff9f68", "0 → +1 → ∞ → 0"),
            ("#a3e635", "Unidades restantes (ciclo 3)"),
            ("#60c8e8", "Bosque ∞ → 0"),
        ),
        default_iters=6,
    ),
    "julia_bad": RationalMapSpec(
        key="julia_bad",
        func=_map_julia_bad,
        title="Dinámica p-ádica · Mala reducción",
        formula="f(z) = (z² − z) / p",
        subtitle="sobre la recta proyectiva no arquimediana P¹(Qₚ)",
        legend_items=(
            ("#ff9f68", "Expansión desde 0"),
            ("#ff5e5b", "Expansión desde +1"),
            ("#60c8e8", "Escape rápido a ∞"),
        ),
        default_iters=4,
    ),
    "cayley_4cycle": RationalMapSpec(
        key="cayley_4cycle",
        func=_map_cayley_4cycle,
        title="Dinámica p-ádica · Ciclo de Cayley (orden 4)",
        formula="f(z) = (z − 1) / (z + 1)",
        subtitle="biyección de orden 4 sobre P¹(Qₚ)",
        legend_items=(
            ("#ff9f68", "0 → −1 → ∞ → +1 → 0"),
            ("#a3e635", "±2 fijos (giro 90°/paso)"),
            ("#60c8e8", "Bosque ∞ → +1"),
        ),
        default_iters=8,
    ),
    "singer_cycle": RationalMapSpec(
        key="singer_cycle",
        func=_map_singer_cycle,
        title="Dinámica p-ádica · Ciclo de Singer",
        formula=_singer_formula,
        subtitle="recorre todas las (p + 1) regiones de P¹(Fₚ)",
        legend_items=(
            ("#ff9f68", "Único ciclo de longitud p+1"),
            ("#a3e635", "Visita 0, unidades e ∞"),
            ("#60c8e8", "Precesión cuasiperiódica"),
        ),
        default_iters=6,
    ),
    "breathing_4cycle": RationalMapSpec(
        key="breathing_4cycle",
        func=_map_breathing_4cycle,
        title="Dinámica p-ádica · Pulso cósmico (ciclo 4)",
        formula="f(z) = 1 / (z² + 1)",
        subtitle="ciclo superatractivo 0 → +1 → −2 → ∞ → 0",
        legend_items=(
            ("#ff9f68", "Centro 0 → +1"),
            ("#ff5e5b", "Ciclo superatractivo (orden 4)"),
            ("#60c8e8", "Implosión ∞ → 0"),
        ),
        default_iters=8,
    ),
    "loxodromic": RationalMapSpec(
        key="loxodromic",
        func=_map_loxodromic,
        title="Dinámica p-ádica · Flujo dipolar loxodrómico",
        formula="f(z) = ((p+1)z + (p−1)) / ((p−1)z + (p+1))",
        subtitle="fuente repulsora en +1 y sumidero atractor en −1",
        legend_items=(
            ("#ff5e5b", "+1 repulsor (×1/p)"),
            ("#38d9e6", "−1 atractor (×p)"),
            ("#a3e635", "Flujo global hacia −1"),
        ),
        default_iters=6,
    ),
    "teichmuller_newton": RationalMapSpec(
        key="teichmuller_newton",
        func=_map_teichmuller_newton,
        title="Dinámica p-ádica · Newton de Teichmüller",
        formula="f(z) = ((p−2)zᵖ⁻¹ + 1) / ((p−1)zᵖ⁻²)",
        subtitle="colapso simultáneo hacia las raíces (p−1)-ésimas",
        legend_items=(
            ("#ff9f68", "Centro 0 → ∞"),
            ("#ff5e5b", "Todas las unidades colapsan"),
            ("#60c8e8", "Bosque ∞ rota (×2⁻¹)"),
        ),
        default_iters=6,
    ),
    "odometer": RationalMapSpec(
        key="odometer",
        func=_map_odometer,
        title="Dinámica p-ádica · Odómetro (máquina de sumar)",
        formula="f(z) = z + 1",
        subtitle="ciclo ergódico de orden p sobre Zₚ",
        legend_items=(
            ("#ff9f68", "Ciclo 0 → 1 → … → −1 → 0"),
            ("#a3e635", "Traslación isométrica en Zₚ"),
            ("#60c8e8", "Bosque ∞ (cizalla interna)"),
        ),
        default_iters=6,
    ),
    "implosion_2cycle": RationalMapSpec(
        key="implosion_2cycle",
        func=_map_implosion_2cycle,
        title="Dinámica p-ádica · Implosión a ciclo 2",
        formula="f(z) = (z² − 1) / (z² + 1)",
        subtitle="bosque ∞ implosiona hacia el ciclo 0 ↔ −1",
        legend_items=(
            ("#ff9f68", "Ciclo atractor 0 ↔ −1"),
            ("#a3e635", "±2 rebotan por ∞"),
            ("#60c8e8", "Bosque ∞ → +1 → 0"),
        ),
        default_iters=6,
    ),
    "lattes": RationalMapSpec(
        key="lattes",
        func=_map_lattes,
        title="Dinámica p-ádica · Mapa de Lattès",
        formula="f(z) = (z² + 1)² / (4z(z² − 1))",
        subtitle="duplicación en la curva elíptica y² = x³ − x",
        legend_items=(
            ("#ff9f68", "0, ±1 → ∞"),
            ("#a3e635", "±2 → 0 → ∞"),
            ("#60c8e8", "Bosque ∞ (reflejo 180°)"),
        ),
        default_iters=6,
    ),
    "horseshoe": RationalMapSpec(
        key="horseshoe",
        func=_map_horseshoe,
        title="Dinámica p-ádica · Herradura de Smale",
        formula="f(z) = (z² − 1) / (pz)",
        subtitle="estiramiento y mezcla caótica de ±1 sobre Zₚ",
        legend_items=(
            ("#ff9f68", "Centro 0 → ∞"),
            ("#ff5e5b", "±1 se despliegan sobre Zₚ"),
            ("#60c8e8", "Resto escapa a ∞"),
        ),
        default_iters=5,
    ),
    "basilica": RationalMapSpec(
        key="basilica",
        func=_map_basilica,
        title="Dinámica p-ádica · Basílica cuadrática",
        formula="f(z) = z² − 1",
        subtitle="ciclo superatractivo 0 ↔ −1 y remolino en −2",
        legend_items=(
            ("#ff9f68", "Ciclo atractor 0 ↔ −1"),
            ("#a3e635", "+2 → −2 (remolino)"),
            ("#60c8e8", "Bosque ∞ (escape cuadrático)"),
        ),
        default_iters=6,
    ),
}


# ---------------------------------------------------------------------------
# 1b. Compilador seguro AST para expresiones racionales (--expr)
# ---------------------------------------------------------------------------


def _poly_trim(poly: List[int]) -> List[int]:
    out = list(poly)
    while len(out) > 1 and out[-1] == 0:
        out.pop()
    return out


def _poly_add(a: List[int], b: List[int]) -> List[int]:
    n = max(len(a), len(b))
    res = [(a[i] if i < len(a) else 0) + (b[i] if i < len(b) else 0) for i in range(n)]
    return _poly_trim(res)


def _poly_sub(a: List[int], b: List[int]) -> List[int]:
    n = max(len(a), len(b))
    res = [(a[i] if i < len(a) else 0) - (b[i] if i < len(b) else 0) for i in range(n)]
    return _poly_trim(res)


def _poly_mul(a: List[int], b: List[int]) -> List[int]:
    res = [0] * (len(a) + len(b) - 1)
    for i, ca in enumerate(a):
        if ca == 0:
            continue
        for j, cb in enumerate(b):
            if cb != 0:
                res[i + j] += ca * cb
    return _poly_trim(res)


def _poly_pow(a: List[int], e: int) -> List[int]:
    if e == 0:
        return [1]
    res = [1]
    base = list(a)
    k = e
    while k > 0:
        if k & 1:
            res = _poly_mul(res, base)
        k >>= 1
        if k > 0:
            base = _poly_mul(base, base)
    return _poly_trim(res)


def _rat_simplify(num: List[int], den: List[int]) -> Tuple[List[int], List[int]]:
    num = _poly_trim(num)
    den = _poly_trim(den)
    if den == [0]:
        raise ValueError("El denominador de la expresión racional es idénticamente cero.")
    if num == [0]:
        return [0], [1]
    # Cancelar potencias comunes de z
    shift = 0
    while shift < len(num) and shift < len(den) and num[shift] == 0 and den[shift] == 0:
        shift += 1
    if shift > 0:
        num = num[shift:] or [0]
        den = den[shift:] or [1]
    # Reducir por gcd entero global
    g = 0
    for c in num + den:
        g = math.gcd(g, abs(c))
    if g > 1:
        num = [c // g for c in num]
        den = [c // g for c in den]
    # Signo canónico del término líder del denominador
    if den[-1] < 0:
        num = [-c for c in num]
        den = [-c for c in den]
    return _poly_trim(num), _poly_trim(den)


def _eval_ast_rational(node: ast.AST, p: int) -> Tuple[List[int], List[int]]:
    if isinstance(node, ast.Constant) and isinstance(node.value, int) and not isinstance(node.value, bool):
        return [int(node.value)], [1]
    if isinstance(node, ast.Name):
        if node.id == "z":
            return [0, 1], [1]
        if node.id == "p":
            return [p], [1]
        raise ValueError(f"Identificador no soportado en --expr: '{node.id}'. Usa 'z' y 'p'.")
    if isinstance(node, ast.UnaryOp):
        num, den = _eval_ast_rational(node.operand, p)
        if isinstance(node.op, ast.UAdd):
            return num, den
        if isinstance(node.op, ast.USub):
            return [-c for c in num], den
        raise ValueError(f"Operador unario no soportado: {type(node.op).__name__}")
    if isinstance(node, ast.BinOp):
        ln, ld = _eval_ast_rational(node.left, p)
        rn, rd = _eval_ast_rational(node.right, p)
        if isinstance(node.op, ast.Add):
            return _rat_simplify(_poly_add(_poly_mul(ln, rd), _poly_mul(rn, ld)), _poly_mul(ld, rd))
        if isinstance(node.op, ast.Sub):
            return _rat_simplify(_poly_sub(_poly_mul(ln, rd), _poly_mul(rn, ld)), _poly_mul(ld, rd))
        if isinstance(node.op, ast.Mult):
            return _rat_simplify(_poly_mul(ln, rn), _poly_mul(ld, rd))
        if isinstance(node.op, ast.Div):
            return _rat_simplify(_poly_mul(ln, rd), _poly_mul(ld, rn))
        if isinstance(node.op, ast.Pow):
            if len(rn) != 1 or len(rd) != 1 or rd[0] == 0 or (rn[0] % rd[0] != 0):
                raise ValueError("El exponente en --expr debe ser un entero constante.")
            exp = rn[0] // rd[0]
            if abs(exp) > 20:
                raise ValueError(f"Exponente demasiado grande en --expr: {exp} (máximo ±20).")
            if exp >= 0:
                return _rat_simplify(_poly_pow(ln, exp), _poly_pow(ld, exp))
            return _rat_simplify(_poly_pow(ld, -exp), _poly_pow(ln, -exp))
        raise ValueError(f"Operador binario no soportado: {type(node.op).__name__}")
    raise ValueError(f"Construcción no soportada en --expr: {type(node).__name__}")


def compile_rational_expr(expr_str: str, p: int) -> RationalMapSpec:
    """Compila de forma segura (sin eval) una función racional f(z) a coordenadas homogéneas."""
    cleaned = expr_str.strip().replace("^", "**")
    if not cleaned:
        raise ValueError("La expresión --expr no puede estar vacía.")
    try:
        tree = ast.parse(cleaned, mode="eval")
    except SyntaxError as exc:
        raise ValueError(f"Sintaxis inválida en --expr '{expr_str}': {exc.msg}") from exc

    num, den = _rat_simplify(*_eval_ast_rational(tree.body, p))
    deg = max(len(num) - 1, len(den) - 1)
    num_padded = num + [0] * (deg + 1 - len(num))
    den_padded = den + [0] * (deg + 1 - len(den))

    def eval_homog(coeffs: List[int], X: int, Y: int) -> int:
        # Evalúa sum_{k=0..deg} c_k X^k Y^(deg-k)
        total = 0
        for k, c in enumerate(coeffs):
            if c != 0:
                total += c * (X**k) * (Y ** (deg - k))
        return total

    def homog_func(X: int, Y: int, _p: int) -> Tuple[int, int]:
        return eval_homog(num_padded, X, Y), eval_homog(den_padded, X, Y)

    return RationalMapSpec(
        key="custom",
        func=homog_func,
        title="Dinámica p-ádica · Función personalizada",
        formula=f"f(z) = {expr_str.strip()}",
        subtitle="sobre la recta proyectiva no arquimediana P¹(Qₚ)",
        legend_items=(
            ("#ff9f68", "Centro 0 (p Zₚ)"),
            ("#ff5e5b", "Anillo unitario (Zₚˣ)"),
            ("#60c8e8", "Bosque ∞"),
        ),
        default_iters=6,
    )


def apply_map(pt: ProjectivePoint, spec: RationalMapSpec) -> ProjectivePoint:
    X2, Y2 = spec.func(pt.X, pt.Y, pt.p)
    return ProjectivePoint.from_xy(X2, Y2, pt.p, pt.prec)


# ---------------------------------------------------------------------------
# 2. Embedding de Teichmüller con dígitos balanceados (basado en Q_p.py)
# ---------------------------------------------------------------------------


def find_primitive_root(p: int) -> int:
    """Devuelve la raíz primitiva más pequeña módulo un primo impar p."""
    if p < 3:
        raise ValueError("Se requiere un primo impar p >= 3.")
    phi = p - 1
    factors = set()
    n = phi
    d = 2
    while d * d <= n:
        while n % d == 0:
            factors.add(d)
            n //= d
        d += 1
    if n > 1:
        factors.add(n)
    for g in range(2, p):
        if all(pow(g, phi // q, p) != 1 for q in factors):
            return g
    raise RuntimeError(f"No se encontró raíz primitiva para p={p}.")


@dataclass
class PadicGeometry:
    p: int
    r0: float
    limit: float
    factor: float
    scale: float
    primitive_root: int
    teichmuller: Dict[int, complex]
    residue_order: List[int]  # Orden angular k = 0..p-2 -> residuo balanceado en F_p^*

    @classmethod
    def create(cls, p: int) -> "PadicGeometry":
        if p < 3 or any(p % i == 0 for i in range(2, int(math.isqrt(p)) + 1)):
            raise ValueError(f"p={p} debe ser un primo impar.")

        sin_val = float(np.sin(np.pi / (p - 1)))
        factor = (1.0 / sin_val) if sin_val < 0.5 else 2.0
        scale = 1.0 / (factor + 1.05)

        if p == 3:
            r0 = 0.25
            limit = 7.8
        elif p == 5:
            r0 = 0.38
            limit = 9.05
        else:
            r0 = 0.25
            limit = 7.5

        g = find_primitive_root(p)
        half = p // 2
        teich: Dict[int, complex] = {}
        order: List[int] = []
        for k in range(p - 1):
            r = pow(g, k, p)
            d_bal = r - p if r > half else r
            angle = 2.0 * math.pi * k / (p - 1)
            val = complex(math.cos(angle), math.sin(angle))
            teich[d_bal] = val
            teich[r] = val
            order.append(d_bal)

        return cls(
            p=p,
            r0=r0,
            limit=limit,
            factor=factor,
            scale=scale,
            primitive_root=g,
            teichmuller=teich,
            residue_order=order,
        )

    def balanced_digits(self, u: int, n_digits: int) -> List[int]:
        p = self.p
        half = p // 2
        digits: List[int] = []
        cur = u
        for _ in range(n_digits):
            r = cur % p
            d = r - p if r > half else r
            digits.append(d)
            cur = (cur - d) // p
        return digits

    def _walk_center(self, digits_after_zero: List[int], start_c: complex, start_r: float) -> Tuple[complex, float]:
        c = start_c
        r = start_r
        for d in digits_after_zero:
            r_sub = r * self.scale
            rho = r_sub * self.factor
            if d != 0:
                c += rho * self.teichmuller[d]
            r = r_sub
        return c, r

    def embed_point(
        self,
        pt: ProjectivePoint,
        embed_depth: int = 10,
    ) -> Tuple[complex, float, bool, str]:
        """
        Devuelve (z, local_radius, at_inf, region).
        Si at_inf es True, z se ancla sobre un círculo justo fuera del encuadre
        para permitir desvanecimientos suaves hacia/desde ∞.
        """
        region = pt.region
        anchor_r = 1.15 * self.limit

        if region == "center":
            u = pt.affine_value()
            digits = self.balanced_digits(u, embed_depth + 1)
            # digits[0] == 0 garantizado en center
            z, r = self._walk_center(digits[1:], 0j, self.r0)
            return z, r, False, region

        if region == "unit":
            u = pt.affine_value()
            digits = self.balanced_digits(u, embed_depth + 1)
            c0 = self.teichmuller[digits[0]]
            z, r = self._walk_center(digits[1:], c0, self.r0)
            return z, r, False, region

        # region == "inf"
        w = pt.inverse_value()
        if w == 0:
            return complex(anchor_r, 0.0), 0.0, True, region

        digits = self.balanced_digits(w, embed_depth + 1)
        z_w, r_w = self._walk_center(digits[1:], 0j, self.r0)
        abs_zw = abs(z_w)
        if abs_zw < 1e-9:
            return complex(anchor_r, 0.0), 0.0, True, region

        z_inv = 1.0 / z_w
        r_inv = r_w / (abs_zw * abs_zw)
        abs_zinv = abs(z_inv)
        if abs_zinv > 1.25 * self.limit:
            z_clamped = anchor_r * (z_inv / abs_zinv)
            return z_clamped, 0.0, True, region

        return z_inv, r_inv, False, region


# ---------------------------------------------------------------------------
# 3. Fondo fractal estático fiel a Q_p.py (vectorizado con LineCollection)
# ---------------------------------------------------------------------------


def generate_colored_disk_segments(
    geom: PadicGeometry,
    depth: int,
    center: complex,
    radius: float,
    color_func: Callable[[float], Tuple[float, ...]],
    val_range: Tuple[float, float] = (0.0, 1.0),
    n_pts: int = 72,
) -> Tuple[List[np.ndarray], List[Tuple[float, float, float, float]]]:
    """Versión equivalente a generate_colored_disk de Q_p.py lista para LineCollection."""
    theta = np.linspace(0.0, 2.0 * np.pi, n_pts)
    unit_circle = np.exp(1j * theta)

    segs: List[np.ndarray] = []
    cols: List[Tuple[float, float, float, float]] = []

    def recursive_fill(curr_depth: int, c: complex, r: float, v_start: float, v_end: float) -> None:
        if curr_depth == 0:
            return
        r_sub = r * geom.scale
        rho = r_sub * geom.factor

        mid_val = 0.5 * (v_start + v_end)
        rgba = mcolors.to_rgba(color_func(mid_val))

        z_circle = c + r_sub * unit_circle
        segs.append(np.column_stack((z_circle.real, z_circle.imag)))
        cols.append(rgba)

        recursive_fill(curr_depth - 1, c, r_sub, v_start, mid_val)

        sub_step = (v_end - mid_val) / (geom.p - 1)
        for k in range(geom.p - 1):
            d_bal = geom.residue_order[k]
            c_new = c + rho * geom.teichmuller[d_bal]
            s_start = mid_val + k * sub_step
            s_end = mid_val + (k + 1) * sub_step
            recursive_fill(curr_depth - 1, c_new, r_sub, s_start, s_end)

    recursive_fill(depth, center, radius, val_range[0], val_range[1])
    return segs, cols


def build_backdrop_layers(
    geom: PadicGeometry,
    bg_depth: int,
) -> Tuple[
    Tuple[List[np.ndarray], List[Tuple[float, float, float, float]]],
    Tuple[List[np.ndarray], List[Tuple[float, float, float, float]]],
    Tuple[List[np.ndarray], List[Tuple[float, float, float, float]]],
]:
    """Construye las capas del fondo: centro (magma), anillo unitario (hsv) y bosque ∞ (ocean)."""
    cmap_center = matplotlib.colormaps.get_cmap("magma")
    center_segs, center_cols = generate_colored_disk_segments(
        geom, bg_depth, 0j, geom.r0, lambda v: cmap_center(0.20 + 0.78 * v)
    )

    unit_segs: List[np.ndarray] = []
    unit_cols: List[Tuple[float, float, float, float]] = []
    for k in range(geom.p - 1):
        d_bal = geom.residue_order[k]
        c = geom.teichmuller[d_bal]
        base_hue = k / (geom.p - 1)

        def specific_color(v: float, hue: float = base_hue) -> np.ndarray:
            return mcolors.hsv_to_rgb([hue, 0.80, 0.50 + 0.50 * v])

        s, col = generate_colored_disk_segments(geom, bg_depth, c, geom.r0, specific_color)
        unit_segs.extend(s)
        unit_cols.extend(col)

    cmap_inf = matplotlib.colormaps.get_cmap("ocean")
    raw_inf_segs, raw_inf_cols = generate_colored_disk_segments(
        geom, bg_depth, 0j, geom.r0, lambda v: cmap_inf(0.22 + 0.76 * v)
    )
    inf_segs: List[np.ndarray] = []
    inf_cols: List[Tuple[float, float, float, float]] = []
    max_r = 1.25 * geom.limit
    for seg_xy, col in zip(raw_inf_segs, raw_inf_cols):
        z_pts = seg_xy[:, 0] + 1j * seg_xy[:, 1]
        valid = np.abs(z_pts) > 1e-9
        if not np.any(valid):
            continue
        z_inv = 1.0 / z_pts[valid]
        if np.all(np.abs(z_inv) > max_r):
            continue
        inf_segs.append(np.column_stack((z_inv.real, z_inv.imag)))
        inf_cols.append(col)

    return (center_segs, center_cols), (unit_segs, unit_cols), (inf_segs, inf_cols)


# ---------------------------------------------------------------------------
# 4. Muestreo de bolas p-ádicas y coloración Lagrangiana inicial
# ---------------------------------------------------------------------------


def _enumerate_disk_codes(
    geom: PadicGeometry,
    depth: int,
    v_start: float = 0.0,
    v_end: float = 1.0,
) -> List[Tuple[List[int], float]]:
    """
    Enumera todas las bolas de profundidad `depth` en un disco p-ádico,
    devolviendo (lista_de_digitos_balanceados, valor_de_color_v).
    """
    out: List[Tuple[List[int], float]] = []
    # Orden: 0 primero (centro), luego los residuos en residue_order
    branch_digits = [0] + list(geom.residue_order)

    def rec(level: int, prefix: List[int], a: float, b: float) -> None:
        mid = 0.5 * (a + b)
        if level == depth:
            out.append((prefix, mid))
            return
        # Rama central (d = 0)
        rec(level + 1, prefix + [0], a, mid)
        # Ramas orbitales (d != 0)
        sub_step = (b - mid) / (geom.p - 1)
        for k, d_bal in enumerate(geom.residue_order):
            rec(level + 1, prefix + [d_bal], mid + k * sub_step, mid + (k + 1) * sub_step)

    _ = branch_digits
    rec(0, [], v_start, v_end)
    return out


def _digits_to_int(digits: List[int], p: int, start_power: int) -> int:
    val = 0
    power = p**start_power
    for d in digits:
        val += d * power
        power *= p
    return val


def _boost_color(rgba: Tuple[float, ...], min_val: float = 0.55) -> Tuple[float, float, float]:
    """Mantiene el matiz pero eleva el brillo mínimo para que destaque sobre negro."""
    r, g, b = mcolors.to_rgb(rgba)
    h, s, v = mcolors.rgb_to_hsv([r, g, b])
    v_new = max(v, min_val)
    return tuple(float(c) for c in mcolors.hsv_to_rgb([h, s, v_new]))


def sample_initial_balls(
    geom: PadicGeometry,
    sample_depth: int = 3,
) -> Tuple[List[ProjectivePoint], np.ndarray, List[str]]:
    """
    Muestrea p^sample_depth bolas en el centro, p^sample_depth en cada disco unitario,
    y p^sample_depth en cada uno de los (p-1) lóbulos visibles del bosque en ∞.
    Para p=5, sample_depth=3: 125 + 4*125 + 4*125 = 1,125 bolas.
    """
    p = geom.p
    points: List[ProjectivePoint] = []
    colors: List[Tuple[float, float, float]] = []
    regions: List[str] = []

    disk_codes = _enumerate_disk_codes(geom, sample_depth)

    # 1. Centro: p Z_p  ->  a_1 p + a_2 p^2 + ... + a_d p^d
    cmap_center = matplotlib.colormaps.get_cmap("magma")
    for digits, v in disk_codes:
        u = _digits_to_int(digits, p, start_power=1)
        points.append(ProjectivePoint.from_xy(u, 1, p))
        colors.append(_boost_color(cmap_center(0.32 + 0.65 * v), min_val=0.62))
        regions.append("center")

    # 2. Unidades: Z_p^*  ->  d_0 + a_1 p + a_2 p^2 + ... + a_d p^d
    for k, d0 in enumerate(geom.residue_order):
        base_hue = k / (p - 1)
        for digits, v in disk_codes:
            u = d0 + _digits_to_int(digits, p, start_power=1)
            points.append(ProjectivePoint.from_xy(u, 1, p))
            rgb = mcolors.hsv_to_rgb([base_hue, 0.85, 0.62 + 0.38 * v])
            colors.append(tuple(float(c) for c in rgb))
            regions.append("unit")

    # 3. Bosque en ∞: w = a_1 p + a_2 p^2 + ... + a_{d+1} p^{d+1}, con a_1 != 0
    cmap_inf = matplotlib.colormaps.get_cmap("ocean")
    for k, a1 in enumerate(geom.residue_order):
        v_base = 0.28 + 0.68 * (k / max(p - 2, 1))
        for digits, v in disk_codes:
            w = a1 * p + _digits_to_int(digits, p, start_power=2)
            # Punto proyectivo X=1, Y=w => z = 1/w
            points.append(ProjectivePoint.from_xy(1, w, p))
            v_col = min(0.98, 0.55 * v_base + 0.45 * (0.35 + 0.63 * v))
            r, g, b = mcolors.to_rgb(cmap_inf(v_col))
            # Tinte ligeramente más luminoso cian-azul sobre el fondo ocean
            rgb_boost = _boost_color((r, g, b), min_val=0.66)
            colors.append(rgb_boost)
            regions.append("inf")

    return points, np.asarray(colors, dtype=np.float64), regions


# ---------------------------------------------------------------------------
# 5. Precomputación de órbitas e interpolación fluida
# ---------------------------------------------------------------------------


def precompute_orbits(
    points: List[ProjectivePoint],
    geom: PadicGeometry,
    spec: RationalMapSpec,
    n_iters: int,
    embed_depth: int = 10,
) -> Tuple[List[List[ProjectivePoint]], np.ndarray, np.ndarray, np.ndarray]:
    """Devuelve (orbit_pts, z_arr, r_arr, inf_arr) de forma (n_iters + 1, N)."""
    n_pts = len(points)
    orbit_pts: List[List[ProjectivePoint]] = [points]
    z_arr = np.zeros((n_iters + 1, n_pts), dtype=np.complex128)
    r_arr = np.zeros((n_iters + 1, n_pts), dtype=np.float64)
    inf_arr = np.zeros((n_iters + 1, n_pts), dtype=bool)

    for step in range(n_iters + 1):
        curr = orbit_pts[step]
        for i, pt in enumerate(curr):
            z, r, at_inf, _ = geom.embed_point(pt, embed_depth=embed_depth)
            z_arr[step, i] = z
            r_arr[step, i] = r
            inf_arr[step, i] = at_inf
        if step < n_iters:
            nxt = [apply_map(pt, spec) for pt in curr]
            orbit_pts.append(nxt)

    return orbit_pts, z_arr, r_arr, inf_arr


def _smoothstep(s: float) -> float:
    return s * s * (3.0 - 2.0 * s)


def interpolate_step(
    z0: np.ndarray,
    z1: np.ndarray,
    r0: np.ndarray,
    r1: np.ndarray,
    inf0: np.ndarray,
    inf1: np.ndarray,
    u: float,
    polar_threshold: float = 2.2,
) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    """
    Interpola posición, radio y opacidad para el parámetro u in [0, 1].
    - Transiciones ∞ -> ∞ (|z0|>2.2 y |z1|>2.2): interpolación polar (arcos suaves).
    - Otras transiciones: Bézier cuadrática con suave curvatura lateral (o lineal si están cerca).
    """
    n = z0.shape[0]
    z_out = np.empty(n, dtype=np.complex128)
    r_out = np.empty(n, dtype=np.float64)
    alpha_out = np.ones(n, dtype=np.float64)

    # Opacidad respecto al horizonte de infinito
    both_inf = inf0 & inf1
    only_inf0 = inf0 & (~inf1)
    only_inf1 = (~inf0) & inf1
    alpha_out[both_inf] = 0.0
    alpha_out[only_inf0] = u
    alpha_out[only_inf1] = 1.0 - u

    abs0 = np.abs(z0)
    abs1 = np.abs(z1)

    polar_mask = (~inf0) & (~inf1) & (abs0 > polar_threshold) & (abs1 > polar_threshold)
    bezier_mask = ~polar_mask

    if np.any(polar_mask):
        a0 = abs0[polar_mask]
        a1 = abs1[polar_mask]
        th0 = np.angle(z0[polar_mask])
        th1 = np.angle(z1[polar_mask])
        dth = (th1 - th0 + np.pi) % (2.0 * np.pi) - np.pi
        # Desempate consistente en sentido horario si el salto es exactamente π
        tie = np.abs(np.abs(dth) - np.pi) < 1e-3
        dth = np.where(tie, -np.pi, dth)

        rad_interp = np.exp((1.0 - u) * np.log(a0) + u * np.log(a1))
        th_interp = th0 + u * dth
        z_out[polar_mask] = rad_interp * np.exp(1j * th_interp)

    if np.any(bezier_mask):
        p0 = z0[bezier_mask]
        p1 = z1[bezier_mask]
        diff = p1 - p0
        dist = np.abs(diff)
        mid = 0.5 * (p0 + p1)
        bow = np.where(dist >= 0.8, 0.14j * diff, 0.0j)
        ctrl = mid + bow
        one_m = 1.0 - u
        z_out[bezier_mask] = (one_m * one_m) * p0 + (2.0 * one_m * u) * ctrl + (u * u) * p1

    # Radio interpolado suavemente (logarítmico si ambos son positivos)
    pos_r = (r0 > 1e-6) & (r1 > 1e-6)
    r_out[pos_r] = np.exp((1.0 - u) * np.log(r0[pos_r]) + u * np.log(r1[pos_r]))
    r_out[~pos_r] = (1.0 - u) * r0[~pos_r] + u * r1[~pos_r]

    return z_out, r_out, alpha_out


# ---------------------------------------------------------------------------
# 6. Verificación matemática
# ---------------------------------------------------------------------------


def verify_mathematics(geom: PadicGeometry, spec: RationalMapSpec, n_iters: int) -> None:
    p = geom.p
    formula = spec.resolve_formula(p)
    print(f"[verify] Verificando propiedades para p={p}, mapa='{spec.key}' ({formula})...")

    # 1. Simetría impar de la inmersión: ι(-x) == -ι(x)
    test_vals = [
        ProjectivePoint.from_xy(0, 1, p),
        ProjectivePoint.from_xy(p, 1, p),
        ProjectivePoint.from_xy(p + 2 * p * p, 1, p),
        ProjectivePoint.from_xy(1, 1, p),
        ProjectivePoint.from_xy(2, 1, p),
        ProjectivePoint.from_xy(1 + p - p * p, 1, p),
        ProjectivePoint.from_xy(1, p, p),
        ProjectivePoint.from_xy(1, 2 * p + p * p, p),
    ]
    for pt in test_vals:
        neg = ProjectivePoint.from_xy(-pt.X, pt.Y, p)
        z_pos, _, inf_pos, _ = geom.embed_point(pt)
        z_neg, _, inf_neg, _ = geom.embed_point(neg)
        assert inf_pos == inf_neg, f"Simetría de ∞ falló para {pt}"
        if not inf_pos:
            err = abs(z_pos + z_neg)
            assert err < 1e-10, f"Simetría impar falló: ι(x)={z_pos}, ι(-x)={z_neg}, err={err}"

    def _same_pt(a: ProjectivePoint, b: ProjectivePoint) -> bool:
        mod = p**a.prec
        return (a.X * b.Y - a.Y * b.X) % mod == 0

    def _res_class(pt: ProjectivePoint) -> str:
        if pt.region == "inf":
            return "inf"
        if pt.region == "center":
            return "0"
        return str(pt.affine_value() % p)

    # 2. Aserciones específicas por familia dinámica
    if spec.key == "newton" and p == 5:
        one = ProjectivePoint.from_xy(1, 1, p)
        mone = ProjectivePoint.from_xy(-1, 1, p)
        assert apply_map(one, spec).affine_value() == 1, "f(1) != 1"
        assert apply_map(mone, spec).affine_value() == (p**MOD_PRECISION - 1), "f(-1) != -1"

        zero = ProjectivePoint.from_xy(0, 1, p)
        inf = ProjectivePoint.from_xy(1, 0, p)
        assert apply_map(zero, spec).region == "inf" and apply_map(zero, spec).inverse_value() == 0
        assert apply_map(inf, spec).region == "inf" and apply_map(inf, spec).inverse_value() == 0

        for root in (1, -1):
            for k in (1, 2, 3):
                pt = ProjectivePoint.from_xy(root + 2 * (p**k), 1, p)
                fpt = apply_map(pt, spec)
                assert fpt.region == "unit"
                diff_mod = (fpt.affine_value() - root) % (p**MOD_PRECISION)
                val = vp(diff_mod, p)
                assert val == 2 * k, f"Convergencia cuadrática falló para root={root}, k={k}: vp={val}"

        for d0 in (2, -2):
            pt = ProjectivePoint.from_xy(d0 + p, 1, p)
            p1 = apply_map(pt, spec)
            p2 = apply_map(p1, spec)
            assert p1.region == "center", f"Esperado center para f({d0}+p), obtuve {p1.region}"
            assert p2.region == "inf", f"Esperado inf para f^2({d0}+p), obtuve {p2.region}"

        for a1 in (1, 2, -1, -2):
            pt = ProjectivePoint.from_xy(1, a1 * p + p * p, p)
            curr = pt
            lead_seq = []
            for _ in range(4):
                w = curr.inverse_value()
                assert vp(w, p) == 1, f"Esperado v_5(w)=1, obtuve {vp(w, p)}"
                lead_seq.append((w // p) % p)
                curr = apply_map(curr, spec)
            for i in range(3):
                assert lead_seq[i + 1] == (2 * lead_seq[i]) % p, f"Secuencia inválida: {lead_seq}"
            assert (2 * lead_seq[3]) % p == lead_seq[0]

    elif spec.key == "cayley_4cycle":
        for pt in test_vals:
            curr = pt
            for _ in range(4):
                curr = apply_map(curr, spec)
            assert _same_pt(curr, pt), f"cayley_4cycle no es de orden 4 en {pt}"
        seq = []
        curr = ProjectivePoint.from_xy(0, 1, p)
        for _ in range(5):
            seq.append(_res_class(curr))
            curr = apply_map(curr, spec)
        assert seq == ["0", str(p - 1), "inf", "1", "0"], f"Órbita inesperada de Cayley: {seq}"

    elif spec.key == "singer_cycle":
        curr = ProjectivePoint.from_xy(1, 0, p)
        classes = []
        for _ in range(p + 1):
            classes.append(_res_class(curr))
            curr = apply_map(curr, spec)
        assert len(set(classes)) == p + 1, f"singer_cycle no visitó todas las regiones: {classes}"
        assert _res_class(curr) == "inf", f"singer_cycle no regresó a ∞ tras p+1 pasos: {classes}"

    elif spec.key == "breathing_4cycle" and p == 5:
        curr = ProjectivePoint.from_xy(0, 1, p)
        seq = []
        for _ in range(5):
            seq.append(_res_class(curr))
            curr = apply_map(curr, spec)
        assert seq == ["0", "1", "3", "inf", "0"], f"Órbita inesperada en breathing_4cycle: {seq}"

    elif spec.key == "loxodromic" and p == 5:
        one = ProjectivePoint.from_xy(1, 1, p)
        mone = ProjectivePoint.from_xy(-1, 1, p)
        assert _same_pt(apply_map(one, spec), one), "+1 debe ser fijo en loxodromic"
        assert _same_pt(apply_map(mone, spec), mone), "-1 debe ser fijo en loxodromic"
        near_sink = ProjectivePoint.from_xy(-1 + p, 1, p)
        nxt = apply_map(near_sink, spec)
        assert vp((nxt.affine_value() + 1) % (p**MOD_PRECISION), p) == 2, "Multiplicador en -1 debe ser p"

    elif spec.key == "teichmuller_newton" and p == 5:
        for d0 in (1, 2, 3, 4):
            pt = ProjectivePoint.from_xy(d0 + p, 1, p)
            fpt = apply_map(pt, spec)
            # f(z) - z tiene valoración 1, y f^2(z) - f(z) tiene valoración 2 (convergencia cuadrática)
            v1 = vp((fpt.affine_value() - pt.affine_value()) % (p**MOD_PRECISION), p)
            f2pt = apply_map(fpt, spec)
            v2 = vp((f2pt.affine_value() - fpt.affine_value()) % (p**MOD_PRECISION), p)
            assert v1 >= 1 and v2 >= 2 * v1, f"Convergencia de Teichmüller falló para d0={d0}: v1={v1}, v2={v2}"

    elif spec.key == "odometer" and p == 5:
        curr = ProjectivePoint.from_xy(0, 1, p)
        seq = []
        for _ in range(p + 1):
            seq.append(_res_class(curr))
            curr = apply_map(curr, spec)
        assert seq == ["0", "1", "2", "3", "4", "0"], f"Secuencia inesperada en odometer: {seq}"

    elif spec.key == "implosion_2cycle" and p == 5:
        inf = ProjectivePoint.from_xy(1, 0, p)
        p1 = apply_map(inf, spec)
        p2 = apply_map(p1, spec)
        p3 = apply_map(p2, spec)
        assert [_res_class(x) for x in (inf, p1, p2, p3)] == ["inf", "1", "0", "4"]
        assert _res_class(apply_map(p3, spec)) == "0"

    elif spec.key == "lattes" and p == 5:
        for root in (0, 1, -1):
            assert apply_map(ProjectivePoint.from_xy(root, 1, p), spec).region == "inf"
        pt = ProjectivePoint.from_xy(1, p + p * p, p)
        p1 = apply_map(pt, spec)
        p2 = apply_map(p1, spec)
        lead0 = (pt.inverse_value() // p) % p
        lead2 = (p2.inverse_value() // p) % p
        assert p1.region == "inf" and p2.region == "inf" and lead0 == lead2

    elif spec.key == "horseshoe" and p == 5:
        hits = set()
        for a1 in range(p):
            pt = ProjectivePoint.from_xy(1 + a1 * p, 1, p)
            nxt = apply_map(pt, spec)
            assert nxt.region in ("center", "unit"), f"horseshoe salió de Z_5 en {pt}: {nxt.region}"
            hits.add(nxt.affine_value() % p)
        assert hits == set(range(p)), f"horseshoe no cubrió todas las clases de Z_5: {hits}"

    elif spec.key == "basilica" and p == 5:
        z0 = ProjectivePoint.from_xy(0, 1, p)
        z1 = apply_map(z0, spec)
        z2 = apply_map(z1, spec)
        assert _res_class(z1) == "4" and _res_class(z2) == "0"

    # 3. Verificar que no haya NaN/Inf en las órbitas muestreadas
    sample_depth = 3 if p == 5 else (2 if p >= 7 else 3)
    pts, cols, _ = sample_initial_balls(geom, sample_depth=sample_depth)
    _, z_arr, r_arr, _ = precompute_orbits(pts, geom, spec, n_iters=n_iters)
    assert np.all(np.isfinite(z_arr.real)) and np.all(np.isfinite(z_arr.imag)), "Hay NaN/Inf en z_arr"
    assert np.all(np.isfinite(r_arr)) and np.all(r_arr >= 0.0), "Hay valores inválidos en r_arr"
    assert cols.shape == (len(pts), 3)

    print(
        f"[verify] OK! {len(pts)} bolas muestreadas × {n_iters + 1} pasos sin NaN/Inf; "
        f"todas las aserciones p-ádicas pasaron."
    )


def verify_custom_expr_parser(p: int = 5) -> None:
    print(f"[verify] Verificando compilador AST --expr para p={p}...")
    custom_newton = compile_rational_expr("(z^2 + 1)/(2*z)", p)
    ref_newton = RATIONAL_MAPS["newton"]
    test_pts = [
        ProjectivePoint.from_xy(0, 1, p),
        ProjectivePoint.from_xy(1, 0, p),
        ProjectivePoint.from_xy(1, 1, p),
        ProjectivePoint.from_xy(2 + p, 1, p),
        ProjectivePoint.from_xy(1, 3 * p + p * p, p),
    ]
    for pt in test_pts:
        a = apply_map(pt, custom_newton)
        b = apply_map(pt, ref_newton)
        assert (a.X * b.Y - a.Y * b.X) % (p**MOD_PRECISION) == 0, f"--expr newton difirió en {pt}"

    if p == 5:
        custom_singer = compile_rational_expr("1 + 3/z", p)
        ref_singer = RATIONAL_MAPS["singer_cycle"]
        for pt in test_pts:
            a = apply_map(pt, custom_singer)
            b = apply_map(pt, ref_singer)
            assert (a.X * b.Y - a.Y * b.X) % (p**MOD_PRECISION) == 0, f"--expr singer difirió en {pt}"

    print("[verify] OK! Compilador --expr coincide exactamente con los presets.")


# ---------------------------------------------------------------------------
# 7. Renderizado y exportación del GIF
# ---------------------------------------------------------------------------


def _add_region_labels(ax: plt.Axes, geom: PadicGeometry) -> None:
    label_style = dict(
        color="#c8d6e5",
        alpha=0.58,
        fontsize=8.5,
        ha="center",
        va="center",
        fontfamily="DejaVu Sans",
    )
    ax.text(0.0, -0.51 if geom.p == 5 else -geom.r0 - 0.30, "0", zorder=8, **{**label_style, "fontsize": 7.8})
    if geom.p == 5:
        ax.text(1.0, -geom.r0 - 0.34, "+1", **label_style)
        ax.text(-1.0, -geom.r0 - 0.34, "−1", **label_style)
        ax.text(0.0, 1.0 + geom.r0 + 0.32, "+2 (+i)", **label_style)
        ax.text(0.0, -1.0 - geom.r0 - 0.32, "−2 (−i)", **label_style)
        ax.text(
            geom.limit * 0.60,
            geom.limit * 0.62,
            "bosque ∞",
            color="#7ec8e3",
            alpha=0.58,
            fontsize=8.2,
            ha="center",
            va="center",
        )
    else:
        for k, d_bal in enumerate(geom.residue_order):
            c = geom.teichmuller[d_bal] * (1.0 + geom.r0 + 0.28)
            label = f"+{d_bal}" if d_bal > 0 else f"−{abs(d_bal)}"
            ax.text(c.real, c.imag, label, **label_style)


def render_gif(
    geom: PadicGeometry,
    spec: RationalMapSpec,
    out_path: str,
    n_iters: int = 6,
    bg_depth: int = 4,
    sample_depth: int = 3,
    hold_start: int = 12,
    trans_frames: int = 22,
    hold_mid: int = 6,
    hold_end: int = 14,
    fps: int = 20,
    size_px: int = 720,
) -> None:
    t0 = time.perf_counter()
    print(f"[render] Generando fondo fractal p={geom.p}, bg_depth={bg_depth}...")
    (c_segs, c_cols), (u_segs, u_cols), (i_segs, i_cols) = build_backdrop_layers(geom, bg_depth)

    print(f"[render] Muestreando bolas (sample_depth={sample_depth}) y precomputando {n_iters} iteraciones...")
    points, base_colors, _ = sample_initial_balls(geom, sample_depth=sample_depth)
    _, z_arr, r_arr, inf_arr = precompute_orbits(points, geom, spec, n_iters=n_iters, embed_depth=10)
    n_pts = len(points)
    print(f"[render] {n_pts} bolas listas.")

    # Figura offscreen en negro puro
    dpi = 100
    fig = plt.figure(figsize=(size_px / dpi, size_px / dpi), dpi=dpi, facecolor="black")
    ax = fig.add_axes([0.0, 0.0, 1.0, 1.0], facecolor="black")
    ax.set_aspect("equal")
    ax.set_xlim(-geom.limit, geom.limit)
    ax.set_ylim(-geom.limit, geom.limit)
    ax.axis("off")

    # Capas del fondo estático
    ax.add_collection(LineCollection(c_segs, colors=c_cols, linewidths=0.75, alpha=0.30, zorder=1))
    ax.add_collection(LineCollection(u_segs, colors=u_cols, linewidths=0.75, alpha=0.30, zorder=1))
    ax.add_collection(LineCollection(i_segs, colors=i_cols, linewidths=0.55, alpha=0.24, zorder=1))
    _add_region_labels(ax, geom)

    # Artistas dinámicos reutilizables
    trail_lc = LineCollection([], linewidths=0.95, zorder=2, capstyle="round")
    ring_lc = LineCollection([], linewidths=0.90, zorder=3)
    halo_sc = ax.scatter([], [], s=[], facecolors=[], edgecolors="none", zorder=4)
    core_sc = ax.scatter([], [], s=[], facecolors=[], edgecolors="none", zorder=5)
    ax.add_collection(trail_lc)
    ax.add_collection(ring_lc)

    # Precomputar círculo unitario para anillos de las bolas más grandes
    ring_theta = np.linspace(0.0, 2.0 * np.pi, 25)
    ring_unit = np.column_stack((np.cos(ring_theta), np.sin(ring_theta)))

    # HUD limpio y legible
    ax.text(
        0.032,
        0.968,
        spec.title,
        transform=ax.transAxes,
        color="#f5f6fa",
        fontsize=11.5,
        fontweight="bold",
        ha="left",
        va="top",
        zorder=10,
    )
    formula_str = spec.resolve_formula(geom.p)
    ax.text(
        0.032,
        0.930,
        f"{formula_str}   ·   p = {geom.p}",
        transform=ax.transAxes,
        color="#7ec8e3",
        fontsize=9.4 if len(formula_str) > 28 else 9.8,
        ha="left",
        va="top",
        zorder=10,
    )
    iter_text = ax.text(
        0.968,
        0.968,
        "Iteración  n = 0",
        transform=ax.transAxes,
        color="#ffd166",
        fontsize=11.0,
        fontweight="bold",
        ha="right",
        va="top",
        zorder=10,
    )
    sub_iter_text = ax.text(
        0.968,
        0.932,
        "Estado inicial",
        transform=ax.transAxes,
        color="#b8c6d4",
        fontsize=8.2,
        ha="right",
        va="top",
        zorder=10,
    )
    # Leyenda inferior con puntos coloreados distribuida dinámicamente según longitud
    items = spec.legend_items
    if items:
        est_widths = [len(txt) * 0.0086 + 0.036 for _, txt in items]
        gap = 0.026
        total_w = sum(est_widths) + gap * (len(items) - 1)
        x_cur = max(0.03, 0.50 - 0.5 * total_w)
        font_sz = 7.4 if total_w <= 0.90 else 6.8
        for (dot_col, txt), w_i in zip(items, est_widths):
            ax.text(
                x_cur + 0.006,
                0.024,
                "●",
                transform=ax.transAxes,
                color=dot_col,
                fontsize=font_sz + 0.8,
                ha="center",
                va="center",
                zorder=10,
            )
            ax.text(
                x_cur + 0.017,
                0.024,
                txt,
                transform=ax.transAxes,
                color="#d2dae2",
                alpha=0.88,
                fontsize=font_sz,
                ha="left",
                va="center",
                zorder=10,
            )
            x_cur += w_i + gap

    # Precomputar colores RGBA base
    halo_rgb = np.clip(base_colors, 0.0, 1.0)
    core_rgb = np.clip(0.68 * base_colors + 0.32, 0.0, 1.0)

    def update_scene(
        z_cur: np.ndarray,
        r_cur: np.ndarray,
        a_cur: np.ndarray,
        trail_history: List[Tuple[np.ndarray, np.ndarray]],
        label_main: str,
        label_sub: str,
    ) -> Image.Image:
        iter_text.set_text(label_main)
        sub_iter_text.set_text(label_sub)

        # 1. Estelas luminosas (LineCollection de segmentos cortos)
        if len(trail_history) >= 2:
            t_segs = []
            t_cols = []
            n_hist = len(trail_history)
            for h_idx in range(n_hist - 1):
                za, aa = trail_history[h_idx]
                zb, ab = trail_history[h_idx + 1]
                fade = ((h_idx + 1) / (n_hist - 1)) ** 1.6
                disp = np.abs(zb - za)
                keep = (disp > 0.015) & (disp < 6.0) & (aa > 0.04) & (ab > 0.04)
                idxs = np.nonzero(keep)[0]
                if idxs.size == 0:
                    continue
                alpha_vals = 0.42 * fade * np.minimum(aa[idxs], ab[idxs])
                for i_pt, av in zip(idxs, alpha_vals):
                    t_segs.append(
                        np.array([[za[i_pt].real, za[i_pt].imag], [zb[i_pt].real, zb[i_pt].imag]])
                    )
                    rc, gc, bc = base_colors[i_pt]
                    t_cols.append((rc, gc, bc, float(av)))
            trail_lc.set_segments(t_segs)
            trail_lc.set_color(t_cols)
        else:
            trail_lc.set_segments([])

        # 2. Anillos huecos para las bolas de radio suficientemente grande
        vis_ring = (a_cur > 0.04) & (r_cur >= 0.08) & (np.abs(z_cur) <= 1.15 * geom.limit)
        r_idxs = np.nonzero(vis_ring)[0]
        if r_idxs.size > 0:
            ring_segs = []
            ring_cols = []
            for i_pt in r_idxs:
                c = z_cur[i_pt]
                rad = min(r_cur[i_pt], 0.95)
                pts_xy = ring_unit * rad + np.array([c.real, c.imag])
                ring_segs.append(pts_xy)
                rc, gc, bc = base_colors[i_pt]
                ring_cols.append((rc, gc, bc, float(0.76 * a_cur[i_pt])))
            ring_lc.set_segments(ring_segs)
            ring_lc.set_color(ring_cols)
        else:
            ring_lc.set_segments([])

        # 3. Halo y núcleo brillante para cada bola visible
        vis = (a_cur > 0.02) & (np.abs(z_cur) <= 1.18 * geom.limit)
        if np.any(vis):
            offsets = np.column_stack((z_cur[vis].real, z_cur[vis].imag))
            rv = r_cur[vis]
            av = a_cur[vis]

            # Tamaños en pt^2 equilibrados para disco central, anillo unitario y bosque ∞
            core_sizes = np.clip((rv * 38.0) ** 1.45, 5.5, 42.0)
            halo_sizes = core_sizes * 3.1

            halo_rgba = np.empty((offsets.shape[0], 4), dtype=np.float64)
            halo_rgba[:, :3] = halo_rgb[vis]
            halo_rgba[:, 3] = 0.28 * av

            core_rgba = np.empty((offsets.shape[0], 4), dtype=np.float64)
            core_rgba[:, :3] = core_rgb[vis]
            core_rgba[:, 3] = 0.92 * av

            halo_sc.set_offsets(offsets)
            halo_sc.set_sizes(halo_sizes)
            halo_sc.set_facecolors(halo_rgba)

            core_sc.set_offsets(offsets)
            core_sc.set_sizes(core_sizes)
            core_sc.set_facecolors(core_rgba)
        else:
            empty = np.empty((0, 2), dtype=np.float64)
            halo_sc.set_offsets(empty)
            core_sc.set_offsets(empty)

        fig.canvas.draw()
        buf = np.asarray(fig.canvas.buffer_rgba())
        rgb_img = Image.fromarray(buf[:, :, :3], mode="RGB")
        # Cuantización limpia sin dithering para preservar el negro puro y trazos nítidos
        return rgb_img.quantize(colors=256, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE)

    frames: List[Image.Image] = []
    # Hold inicial en n = 0
    f0 = update_scene(
        z_arr[0],
        r_arr[0],
        np.where(inf_arr[0], 0.0, 1.0),
        [],
        "Iteración  n = 0",
        "Estado inicial",
    )
    frames.extend([f0] * hold_start)

    tail_len = 8
    for k in range(n_iters):
        print(f"[render] Iteración {k} → {k + 1}...")
        history: List[Tuple[np.ndarray, np.ndarray]] = []
        a0 = np.where(inf_arr[k], 0.0, 1.0)
        history.append((z_arr[k], a0))

        for t_idx in range(1, trans_frames + 1):
            s = t_idx / trans_frames
            u = _smoothstep(s)
            z_cur, r_cur, a_cur = interpolate_step(
                z_arr[k], z_arr[k + 1], r_arr[k], r_arr[k + 1], inf_arr[k], inf_arr[k + 1], u
            )
            history.append((z_cur, a_cur))
            if len(history) > tail_len:
                history.pop(0)
            frame = update_scene(
                z_cur,
                r_cur,
                a_cur,
                history,
                f"Iteración  n = {k} → {k + 1}",
                f"Aplicando f(z)  ({int(round(s * 100))}%)",
            )
            frames.append(frame)

        # Hold al llegar a n = k + 1
        a_end = np.where(inf_arr[k + 1], 0.0, 1.0)
        hold_n = hold_end if k == n_iters - 1 else hold_mid
        f_end = update_scene(
            z_arr[k + 1],
            r_arr[k + 1],
            a_end,
            [],
            f"Iteración  n = {k + 1}",
            "Estado final" if k == n_iters - 1 else "Pausa",
        )
        frames.extend([f_end] * hold_n)

    plt.close(fig)

    duration_ms = int(round(1000 / fps))
    print(f"[render] Guardando {len(frames)} fotogramas en '{out_path}' ({duration_ms} ms/frame)...")
    frames[0].save(
        out_path,
        save_all=True,
        append_images=frames[1:],
        duration=duration_ms,
        loop=0,
        optimize=True,
    )
    elapsed = time.perf_counter() - t0
    print(f"[render] ¡Listo! {out_path} generado en {elapsed:.1f} s.")


def print_preset_list(p: int) -> None:
    print(f"Funciones racionales disponibles (fórmulas evaluadas para p = {p}):\n")
    print(f"  {'Clave':<20} {'Iters':<6} {'Fórmula':<42} Descripción")
    print("  " + "-" * 102)
    for spec in RATIONAL_MAPS.values():
        formula = spec.resolve_formula(p)
        print(f"  {spec.key:<20} {spec.default_iters:<6} {formula:<42} {spec.subtitle}")
    print("\nAdemás puedes animar cualquier función racional con: --expr \"(z^2 + 1)/(2*z)\"")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Genera GIFs animados de dinámicas racionales sobre P^1(Q_p)."
    )
    parser.add_argument(
        "--list",
        action="store_true",
        help="Muestra la lista de todas las funciones predefinidas y termina.",
    )
    parser.add_argument(
        "--map",
        dest="map_key",
        choices=list(RATIONAL_MAPS.keys()),
        default="newton",
        help="Función racional predefinida a animar.",
    )
    parser.add_argument(
        "--maps",
        nargs="+",
        choices=list(RATIONAL_MAPS.keys()),
        default=None,
        help="Lista de varias funciones predefinidas para generar en lote.",
    )
    parser.add_argument(
        "--all",
        action="store_true",
        help="Ejecuta todos los presets disponibles.",
    )
    parser.add_argument(
        "--expr",
        type=str,
        default=None,
        help="Expresión racional personalizada en variables 'z' y 'p', ej. \"(z^2+1)/(2*z)\".",
    )
    parser.add_argument("--p", type=int, default=5, help="Primo impar p (por defecto: 5).")
    parser.add_argument(
        "--iters",
        type=int,
        default=None,
        help="Número de iteraciones (por defecto: el valor óptimo de cada mapa).",
    )
    parser.add_argument(
        "--bg-depth",
        type=int,
        default=None,
        help="Profundidad del fractal de fondo (por defecto: 4 para p=5, 3 para p>=7).",
    )
    parser.add_argument(
        "--sample-depth",
        type=int,
        default=None,
        help="Profundidad de muestreo de bolas animadas (por defecto: 3 para p<=5, 2 para p>=7).",
    )
    parser.add_argument("--out", type=str, default=None, help="Ruta de salida del GIF (modo de un solo mapa).")
    parser.add_argument(
        "--out-dir",
        type=str,
        default=".",
        help="Carpeta destino para los GIFs generados (por defecto: carpeta actual).",
    )
    parser.add_argument(
        "--verify-only",
        action="store_true",
        help="Ejecuta únicamente las pruebas matemáticas sin renderizar GIFs.",
    )
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    if args.list:
        print_preset_list(args.p)
        return

    geom = PadicGeometry.create(args.p)
    bg_depth = args.bg_depth if args.bg_depth is not None else (4 if args.p == 5 else 3)
    sample_depth = args.sample_depth if args.sample_depth is not None else (3 if args.p <= 5 else 2)

    specs: List[RationalMapSpec]
    if args.expr is not None:
        specs = [compile_rational_expr(args.expr, args.p)]
    elif args.all:
        specs = list(RATIONAL_MAPS.values())
    elif args.maps:
        specs = [RATIONAL_MAPS[k] for k in args.maps]
    else:
        specs = [RATIONAL_MAPS[args.map_key]]

    if args.out_dir and not args.verify_only:
        os.makedirs(args.out_dir, exist_ok=True)

    for idx, spec in enumerate(specs):
        n_iters = args.iters if args.iters is not None else spec.default_iters
        verify_mathematics(geom, spec, n_iters)

    if args.all or args.expr is not None:
        verify_custom_expr_parser(args.p)

    if args.verify_only:
        return

    for idx, spec in enumerate(specs):
        n_iters = args.iters if args.iters is not None else spec.default_iters
        if len(specs) == 1 and args.out:
            out_path = args.out
        else:
            out_path = os.path.join(args.out_dir, f"padic_dynamics_{spec.key}_p{args.p}.gif")
        if len(specs) > 1:
            print(f"\n=== [{idx + 1}/{len(specs)}] {spec.key} ===")
        render_gif(
            geom=geom,
            spec=spec,
            out_path=out_path,
            n_iters=n_iters,
            bg_depth=bg_depth,
            sample_depth=sample_depth,
        )


if __name__ == "__main__":
    main()
