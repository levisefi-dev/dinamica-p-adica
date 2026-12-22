"""Polynomials in ascending order, homogeneous lifts, and a bounded parser."""
from dataclasses import dataclass
from math import inf
import re

from .field import Approximate, ExactElement, PrecisionExhausted, ProjectivePoint
from .field import _add, _divmod, _mul, _scale, _trim

POSSIBLE_CANCELLATION = "POSSIBLE_CANCELLATION_AT_PRECISION_N"


def polynomial_gcd(a, b):
    """Monic Euclidean gcd over the exact coefficient field."""
    while b:
        a, b = b, _divmod(a, b)[1]
    return _scale(a, 1 / a[-1]) if a else ()


def evaluate(poly, value):
    result = value.field.zero
    for c in reversed(poly):
        result = result * value + c
    return result


def compose(poly, argument):
    result = ()
    for c in reversed(poly):
        result = _add(_mul(result, argument), (c,))
    return result


def derivative(poly):
    return _trim(i * poly[i] for i in range(1, len(poly)))


def homogeneous_value(poly, degree, X, Y):
    """Horner in X with successive powers of Y."""
    result, power = X.field.zero, X.field.one
    for i in range(degree, -1, -1):
        result = result * X
        if i < len(poly):
            result += poly[i] * power
        if i:
            power *= Y
    return result


def homogeneous_compose(poly, degree, X, Y, field):
    result, power = (), (field.one,)
    for i in range(degree, -1, -1):
        result = _mul(result, X)
        if i < len(poly):
            result = _add(result, _scale(power, poly[i]))
        if i:
            power = _mul(power, Y)
    return result


def homogeneous_resultant(P, Q, degree, field):
    """Sylvester determinant with both polynomials padded to formal degree d."""
    rows = []
    for poly in (P, Q):
        descending = [poly[i] if i < len(poly) else field.zero for i in range(degree, -1, -1)]
        for i in range(degree):
            rows.append([field.zero] * i + descending + [field.zero] * (degree - 1 - i))
    determinant = field.one
    for j, row in enumerate(rows):
        pivot = next((i for i in range(j, len(rows)) if rows[i][j]), None)
        if pivot is None:
            return field.zero
        if pivot != j:
            rows[j], rows[pivot] = rows[pivot], row
            determinant = -determinant
        d = rows[j][j]
        determinant *= d
        for i in range(j + 1, len(rows)):
            if rows[i][j]:
                factor = rows[i][j] / d
                for k in range(j + 1, len(rows)):
                    rows[i][k] -= factor * rows[j][k]
    return determinant


@dataclass(frozen=True, slots=True, init=False)
class PGL2:
    field: object
    a: ExactElement
    b: ExactElement
    c: ExactElement
    d: ExactElement

    def __init__(self, field, a, b, c, d):
        values = tuple(map(field, (a, b, c, d)))
        if values[0] * values[3] == values[1] * values[2]:
            raise ValueError("singular projective matrix")
        scale = field.pi**min(x.valuation for x in values)
        object.__setattr__(self, "field", field)
        for name, x in zip(("a", "b", "c", "d"), values):
            object.__setattr__(self, name, x / scale)

    @property
    def determinant(self):
        return self.a * self.d - self.b * self.c

    @classmethod
    def zoom(cls, field, center, m):
        return cls(field, 1, -field(center), 0, field.pi**m)

    @classmethod
    def inversion(cls, field):
        return cls(field, 0, 1, 1, 0)

    def inverse(self):
        return PGL2(self.field, self.d, -self.b, -self.c, self.a)

    def __matmul__(self, other):
        return PGL2(self.field, self.a * other.a + self.b * other.c,
                    self.a * other.b + self.b * other.d, self.c * other.a + self.d * other.c,
                    self.c * other.b + self.d * other.d)

    def __call__(self, point):
        x, y = point.X, point.Y
        return ProjectivePoint(self.field, self.a*x + self.b*y, self.c*x + self.d*y)


class RationalMap:
    def __init__(self, field, P, Q=(1,)):
        self.field = field
        self.warnings = []
        self.status = "CERTIFIED"

        def coefficients(poly):
            return _trim(c if isinstance(c, Approximate) and field(c.center) is c.center
                         else field(c) for c in poly)

        P, Q = coefficients(P), coefficients(Q)
        if not Q and len(P) > 1:
            raise ZeroDivisionError("zero denominator polynomial")
        if not P and not Q:
            raise ZeroDivisionError("zero homogeneous lift")
        self.exact = not any(isinstance(c, Approximate) for c in P + Q)
        if self.exact:
            before = max(len(P), len(Q))
            divisor = polynomial_gcd(P, Q)
            P, Q = _divmod(P, divisor)[0], _divmod(Q, divisor)[0]
            if max(len(P), len(Q)) < before:
                self.warnings.append("DEGREE_DROPPED_BY_GCD")
        self.degree = max(len(P), len(Q)) - 1
        known = [c.valuation for c in P + Q if (c.center if isinstance(c, Approximate) else c)]
        if not known:
            raise PrecisionExhausted()
        scale_v = min(known)
        N = min((c.precision for c in P + Q if isinstance(c, Approximate)), default=inf) - scale_v
        if N <= 0:
            raise PrecisionExhausted()
        scale = field.pi**scale_v
        self.P, self.Q = tuple(c / scale for c in P), tuple(c / scale for c in Q)
        centers = lambda poly: _trim(c.center if isinstance(c, Approximate) else c for c in poly)
        resultant = homogeneous_resultant(centers(self.P), centers(self.Q), self.degree, field)
        self.resultant = resultant if self.exact else field.approximate(resultant, N)
        self.resultant_valuation = self.resultant.valuation
        if not self.exact and (resultant.valuation >= N or not centers(self.Q)):
            self.status = POSSIBLE_CANCELLATION
            self.warnings.append(POSSIBLE_CANCELLATION)
        elif self.degree == 0:
            self.warnings.append("CONSTANT")
        elif self.degree == 1:
            self.warnings.append("MOBIUS")
        if self.status == "CERTIFIED" and self.resultant_valuation > 0:
            self.warnings.append("BAD_REDUCTION")

    def to_expression(self):
        """Serialize an exact lift to the ASCII input grammar."""
        if not self.exact or not self.Q:
            raise ValueError("serialization requires a finite rational expression")

        def show(poly):
            return "+".join(f"({c})*z^{i}" for i, c in enumerate(poly) if c) or "0"

        return f"({show(self.P)})/({show(self.Q)})"

    @property
    def good_reduction(self):
        return None if self.status != "CERTIFIED" else self.resultant_valuation == 0

    def raw_value(self, point):
        if self.status != "CERTIFIED":
            raise PrecisionExhausted()
        return tuple(homogeneous_value(poly, self.degree, point.X, point.Y)
                     for poly in (self.P, self.Q))

    def __call__(self, point):
        return ProjectivePoint(self.field, *self.raw_value(point))

    def raw_conjugate(self, gamma):
        if not self.exact:
            raise ValueError("conjugation requires exact coefficients")
        self.field(gamma.a)
        X, Y = (-gamma.b, gamma.d), (gamma.a, -gamma.c)
        U, V = (homogeneous_compose(poly, self.degree, X, Y, self.field) for poly in (self.P, self.Q))
        return (_add(_scale(U, gamma.a), _scale(V, gamma.b)),
                _add(_scale(U, gamma.c), _scale(V, gamma.d)))

    def conjugate(self, gamma):
        P, Q = self.raw_conjugate(gamma)
        return RationalMap(self.field, P, Q)


class ParseError(ValueError):
    pass


@dataclass(frozen=True, slots=True)
class Expr:
    operator: str
    position: int
    arguments: tuple


_TOKEN = re.compile(r"[A-Za-z_][A-Za-z_0-9]*|[0-9]+|[+*/^(){}-]|\S")
_COMMAND = re.compile(r"\\[A-Za-z]+(?:_\{K\}|_K|_\{0\}|_0)?")
_ALLOWED = {"z", "p", "a", "b", "c", "alpha", "alpha_0", "pi_K"}


def parse_ast(source, *, max_bytes=4096, max_depth=32):
    """Pratt grammar: sums, products (including juxtaposition), signs, right-associative powers."""
    if not isinstance(source, str) or len(source.encode("utf-8")) > max_bytes:
        raise ParseError("input byte limit")
    tokens = []
    i = 0
    while i < len(source):
        if source[i].isspace():
            i += 1
            continue
        match = (_COMMAND if source[i] == "\\" else _TOKEN).match(source, i)
        if not match:
            raise ParseError(f"invalid token at {i}")
        raw = match[0]
        if raw.startswith("\\"):
            raw = {"\\frac": "frac", "\\cdot": "*", "\\times": "*", "\\left": "",
                   "\\right": "", "\\pi_K": "pi_K", "\\pi_{K}": "pi_K",
                   "\\alpha_0": "alpha", "\\alpha_{0}": "alpha", "\\alpha": "alpha",
                   "\\pi": "pi"}.get(raw, "?")
        elif raw == "frac":
            raw = "?"
        if raw == "pi":
            raise ParseError(f"ambiguous pi at {i}; use pi_K")
        if raw:
            if raw not in _ALLOWED | {"frac", "+", "-", "*", "/", "^", "(", ")", "{", "}"} and not (raw.isascii() and raw.isdecimal()):
                raise ParseError(f"invalid token at {i}")
            tokens.append((raw, i))
        i = match.end()
    tokens.append(("", len(source)))
    cursor = 0

    def group(depth, required=None):
        nonlocal cursor
        token, pos = tokens[cursor]
        if token not in ("(", "{") or (required and token != required):
            raise ParseError(f"expected group at {pos}")
        cursor += 1
        value = expression(0, depth + 1)
        if tokens[cursor][0] != {"(": ")", "{": "}"}[token]:
            raise ParseError(f"unclosed group at {pos}")
        cursor += 1
        return value

    def expression(binding, depth):
        nonlocal cursor
        if depth > max_depth:
            raise ParseError("syntax depth limit")
        token, pos = tokens[cursor]
        if token in ("(", "{"):
            left = group(depth)
        else:
            cursor += 1
            if token in ("+", "-"):
                left = Expr("u" + token, pos, (expression(25, depth + 1),))
            elif token == "frac":
                left = Expr("/", pos, (group(depth, "{"), group(depth, "{")))
            elif token in _ALLOWED or token.isascii() and token.isdecimal():
                left = Expr("literal", pos, (token,))
            else:
                raise ParseError(f"unexpected token at {pos}")
        while True:
            token, pos = tokens[cursor]
            implicit = token in _ALLOWED | {"(", "{", "frac"} or token.isascii() and token.isdecimal()
            op = "*" if implicit else token
            strength = {"+": 10, "-": 10, "*": 20, "/": 20, "^": 30}.get(op, -1)
            if strength < binding:
                return left
            if not implicit:
                cursor += 1
            right = expression(strength + (op != "^"), depth + 1)
            left = Expr(op, pos, (left, right))

    root = expression(0, 0)
    if tokens[cursor][0]:
        raise ParseError(f"unexpected token at {tokens[cursor][1]}")
    return root


def parse_rational(source, field, parameters=None, *, max_degree=64, max_exponent=64,
                   max_bits=8192, max_depth=32, max_bytes=4096):
    environment = {"p": field(field.p), "pi_K": field.pi, "alpha": field.alpha, "alpha_0": field.alpha}
    for name, x in (parameters or {}).items():
        if name not in {"a", "b", "c"}:
            raise ParseError(f"invalid parameter {name}")
        if isinstance(x, (int, str)) and len(str(x)) > max_bytes:
            raise ParseError("parameter size limit")
        environment[name] = field(x)
    one = (field.one,)

    def checked(P, Q):
        if not Q:
            raise ParseError("zero denominator polynomial")
        if max(len(P), len(Q)) > max_degree + 1:
            raise ParseError("polynomial degree limit")
        if any(max(a.numerator.bit_length(), a.denominator.bit_length()) > max_bits
               for x in P + Q for c in x.coefficients for a in c.coefficients):
            raise ParseError("coefficient size limit")
        return P, Q

    def multiply(P, Q):
        if P and Q and len(P) + len(Q) - 2 > max_degree:
            raise ParseError("polynomial degree limit")
        return _mul(P, Q)

    def compile_node(node, depth=0):
        if depth > max_depth:
            raise ParseError("expression depth limit")
        op, args = node.operator, node.arguments
        if op == "literal":
            name = args[0]
            if name == "z":
                return (field.zero, field.one), one
            if name.isdecimal():
                return checked(_trim((field(int(name)),)), one)
            if name not in environment:
                raise ParseError(f"parameter {name} is unset at {node.position}")
            return checked(_trim((environment[name],)), one)
        P, Q = compile_node(args[0], depth + 1)
        if op in ("u-", "u+"):
            return (_scale(P, -1) if op == "u-" else P), Q
        R, S = compile_node(args[1], depth + 1)
        if op == "^":
            if len(R) > 1 or len(S) > 1:
                raise ParseError("exponent must be a constant integer")
            x = (R[0] if R else field.zero) / S[0]
            if not x:
                return one, one
            if len(x.coefficients) != 1 or len(x.coefficients[0].coefficients) != 1:
                raise ParseError("exponent must be a constant integer")
            n = x.coefficients[0].coefficients[0]
            if n.denominator != 1 or abs(n) > max_exponent:
                raise ParseError("exponent limit or noninteger exponent")
            if n < 0:
                P, Q = Q, P
            A, B = one, one
            for _ in range(abs(int(n))):
                A, B = checked(multiply(A, P), multiply(B, Q))
            return A, B
        if op == "*":
            return checked(multiply(P, R), multiply(Q, S))
        if op == "/":
            return checked(multiply(P, S), multiply(Q, R))
        return checked(_add(multiply(P, S), _scale(multiply(Q, R), -1 if op == "-" else 1)),
                       multiply(Q, S))

    return RationalMap(field, *compile_node(parse_ast(source, max_depth=max_depth, max_bytes=max_bytes)))
