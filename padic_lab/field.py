"""Exact local towers and certified balls x + (pi_K**N)."""
from dataclasses import dataclass
from fractions import Fraction
from functools import cache
from itertools import product
from math import inf, isqrt


class PrecisionExhausted(ArithmeticError):
    def __init__(self):
        super().__init__("PRECISION_EXHAUSTED")


def _trim(poly):
    poly = list(poly)
    while poly and not poly[-1]:
        poly.pop()
    return tuple(poly)


def _add(a, b):
    return _trim((a[i] if i < len(a) else 0) + (b[i] if i < len(b) else 0)
                 for i in range(max(len(a), len(b))))


def _scale(a, scalar):
    return _trim(x * scalar for x in a)


def _mul(a, b):
    if not a or not b:
        return ()
    result = [0] * (len(a) + len(b) - 1)
    for i, x in enumerate(a):
        for j, y in enumerate(b):
            result[i + j] += x * y
    return _trim(result)


def _divmod(a, b):
    if not b:
        raise ZeroDivisionError
    a = list(a)
    quotient = [0] * max(0, len(a) - len(b) + 1)
    while len(a) >= len(b):
        shift = len(a) - len(b)
        factor = quotient[shift] = a[-1] / b[-1]
        for i, x in enumerate(b):
            a[i + shift] -= factor * x
        a = list(_trim(a))
    return _trim(quotient), tuple(a)


def _inverse(a, modulus):
    r, s = modulus, a
    t, u = (), (modulus[-1],)
    while s:
        q, rem = _divmod(r, s)
        r, s = s, rem
        t, u = u, _add(t, _scale(_mul(q, u), -1))
    if len(r) != 1:
        raise ZeroDivisionError
    return _scale(t, 1 / r[0])


def _prime(p):
    return type(p) is int and p >= 2 and all(p % d for d in range(2, isqrt(p) + 1))


def _prime_factors(n):
    result = []
    d = 2
    while d * d <= n:
        if n % d == 0:
            result.append(d)
            while n % d == 0:
                n //= d
        d += 1
    if n > 1:
        result.append(n)
    return result


def _mod_poly(a, g, p):
    a = [x % p for x in a]
    for i in range(len(a) - 1, len(g) - 2, -1):
        c = a.pop()
        for j, x in enumerate(g[:-1]):
            a[i - len(g) + 1 + j] = (a[i - len(g) + 1 + j] - c * x) % p
    return _trim(a)


def _mod_pow(a, n, g, p):
    result = (1,)
    while n:
        if n & 1:
            result = _mod_poly(_mul(result, a), g, p)
        n >>= 1
        if n:
            a = _mod_poly(_mul(a, a), g, p)
    return result


def _irreducible(g, p):
    """Rabin criterion, using monic Euclidean remainders."""
    d = len(g) - 1
    x = _mod_poly((0, 1), g, p)
    if _mod_pow(x, p**d, g, p) != x:
        return False
    for ell in _prime_factors(d):
        y = _mod_poly(_add(_mod_pow(x, p**(d // ell), g, p), _scale(x, -1)), g, p)
        a = g
        while y:
            y = tuple(t * pow(y[-1], -1, p) % p for t in y)
            a, y = y, _mod_poly(a, y, p)
        if len(a) != 1:
            return False
    return True


@cache
def conway_polynomial(p, degree):
    """Conway ordering uses alternating signs from the leading coefficient."""
    order = p**degree - 1
    factors = _prime_factors(order)
    lower = [(d, conway_polynomial(p, d)) for d in range(1, degree) if degree % d == 0]
    for digits in product(range(p), repeat=degree):
        g = tuple((-1)**(degree - i) * a % p for i, a in enumerate(reversed(digits))) + (1,)
        if not g[0] or not _irreducible(g, p):
            continue
        x = _mod_poly((0, 1), g, p)
        if any(_mod_pow(x, order // ell, g, p) == (1,) for ell in factors):
            continue
        for d, h in lower:
            u = _mod_pow(x, order // (p**d - 1), g, p)
            value = ()
            for c in reversed(h):
                value = _mod_poly(_add(_mul(value, u), (c,)), g, p)
            if value:
                break
        else:
            return g
    raise ArithmeticError("Conway polynomial search failed")


def _vp(x, p):
    if not x:
        return inf
    a, b = x.numerator, x.denominator
    v = 0
    while a % p == 0:
        a //= p
        v += 1
    while b % p == 0:
        b //= p
        v -= 1
    return v


@dataclass(frozen=True, slots=True)
class _Unramified:
    field: "LocalField"
    coefficients: tuple

    def __bool__(self):
        return bool(self.coefficients)

    def __add__(self, other):
        other = self.field.k0(other)
        return self.field.k0(_add(self.coefficients, other.coefficients))

    __radd__ = __add__

    def __neg__(self):
        return self.field.k0(_scale(self.coefficients, -1))

    def __sub__(self, other):
        return self + -self.field.k0(other)

    def __mul__(self, other):
        other = self.field.k0(other)
        return self.field.k0(_mul(self.coefficients, other.coefficients))

    __rmul__ = __mul__

    def __truediv__(self, other):
        other = self.field.k0(other)
        return self * self.field.k0(_inverse(other.coefficients, self.field.g))

    def __rtruediv__(self, other):
        return self.field.k0(other) / self

    @property
    def valuation(self):
        return min((_vp(x, self.field.p) for x in self.coefficients), default=inf)


class LocalField:
    def __init__(self, p, e=1, f_K=1, *, g=None, E=None):
        if not _prime(p) or type(e) is not int or type(f_K) is not int or min(e, f_K) < 1:
            raise ValueError("p must be prime and e and f_K must be positive integers")
        self.p, self.e, self.f_K, self.q = p, e, f_K, p**f_K
        if g is None:
            g = conway_polynomial(p, f_K)
        g = tuple(g)
        if (len(g) != f_K + 1 or any(type(x) is not int for x in g)
                or g[-1] != 1 or not _irreducible(tuple(x % p for x in g), p)):
            raise ValueError("g must be monic and irreducible modulo p")
        self.g = tuple(map(Fraction, g))
        if E is None:
            E = (-p,) + (0,) * (e - 1) + (1,)
        self.E = tuple(map(self.k0, E))
        if (len(self.E) != e + 1 or self.E[-1] != self.k0(1)
                or self.E[0].valuation != 1 or any(x.valuation < 1 for x in self.E[1:-1])):
            raise ValueError("E must be monic Eisenstein over K0")
        self.zero, self.one = self(0), self(1)
        self.pi = self.from_coefficients((0, 1))
        self.alpha = self(self.k0((0, 1)))
        self._teich = {}

    def k0(self, value):
        if isinstance(value, _Unramified):
            if value.field is not self:
                raise ValueError("different fields")
            return value
        if not isinstance(value, (tuple, list)):
            value = (value,)
        coeffs = tuple(map(_rational, value))
        return _Unramified(self, _divmod(_trim(coeffs), self.g)[1])

    def from_coefficients(self, coefficients):
        return ExactElement(self, _divmod(_trim(map(self.k0, coefficients)), self.E)[1])

    def __call__(self, value):
        if isinstance(value, ExactElement):
            if value.field is not self:
                raise ValueError("different fields")
            return value
        return ExactElement(self, _trim((self.k0(value),)))

    def absolute(self, value):
        v = value.valuation if isinstance(value, Approximate) else self(value).valuation
        if isinstance(value, Approximate) and value.is_approximate_zero:
            raise PrecisionExhausted()
        return self.p**(-v / self.e)

    def approximate(self, value, precision):
        return Approximate(self(value), precision)

    def residue(self, value):
        if isinstance(value, Approximate):
            if value.precision < 1:
                raise PrecisionExhausted()
            value = value.center
        value = self(value)
        if value.valuation < 0:
            raise ValueError("residue requires an integral element")
        coefficients = value.coefficients[0].coefficients if value.coefficients else ()
        return sum((x.numerator * pow(x.denominator, -1, self.p) % self.p) * self.p**j
                   for j, x in enumerate(coefficients))

    def representative(self, index, mode="teichmuller", *, precision=None):
        if type(index) is not int or not 0 <= index < self.q:
            raise ValueError("digit outside residue field")
        if mode == "balanced":
            if self.f_K != 1 or self.p == 2:
                raise ValueError("balanced digits require odd p and f_K=1")
            return self(index - self.p if index > self.p // 2 else index)
        naive = tuple(index // self.p**i % self.p for i in range(self.f_K))
        if mode == "naive":
            return self(naive)
        if mode != "teichmuller":
            raise ValueError("unknown digit mode")
        if index < 2 or (self.f_K == 1 and index == self.p - 1):
            return self(-1 if index > 1 else index)
        order = self.q - 1
        if precision is None:
            exact = self(naive)
            if exact**order == self.one:
                return exact
            raise ValueError("this Teichmüller lift lies in the completion; request a certified precision")
        if type(precision) is not int:
            raise TypeError("absolute precision must be an integer")
        if precision < 1:
            return self.approximate(0, precision)
        target = -(-precision // self.e)
        key = (index, target)
        if key not in self._teich:
            g_int = tuple(c.numerator for c in self.g)
            x, k = naive, 1
            while k < target:
                k = min(target, 2 * k)
                M = self.p**k
                g_mod = tuple(c % M for c in g_int)
                delta = _add(_mod_pow(x, order, g_mod, M), (-1,))
                correction = _mod_poly(_mul(x, delta), g_mod, M)
                x = _mod_poly(_add(x, _scale(correction, -pow(order, -1, M))), g_mod, M)
            self._teich[key] = self(x)
        return self.approximate(self._teich[key], precision)

    def digits(self, value, n, mode="teichmuller"):
        if n < 0 or (isinstance(value, Approximate) and value.precision < n):
            raise PrecisionExhausted()
        x = value.center if isinstance(value, Approximate) else self(value)
        for j in range(n):
            d = self.residue(x)
            yield d
            lift = self.representative(d, mode, precision=n - j)
            x = (x - (lift.center if isinstance(lift, Approximate) else lift)) / self.pi


def _rational(value):
    if isinstance(value, (int, Fraction, str)):
        return Fraction(value)
    raise TypeError("exact coefficients require integers, fractions, or rational strings")


@dataclass(frozen=True, slots=True)
class ExactElement:
    field: LocalField
    coefficients: tuple

    def __bool__(self):
        return bool(self.coefficients)

    def __add__(self, other):
        if isinstance(other, Approximate):
            return NotImplemented
        return self.field.from_coefficients(_add(self.coefficients, self.field(other).coefficients))

    __radd__ = __add__

    def __neg__(self):
        return self.field.from_coefficients(_scale(self.coefficients, -1))

    def __sub__(self, other):
        return self + -(other if isinstance(other, Approximate) else self.field(other))

    def __rsub__(self, other):
        return -self + other

    def __mul__(self, other):
        if isinstance(other, Approximate):
            return NotImplemented
        return self.field.from_coefficients(_mul(self.coefficients, self.field(other).coefficients))

    __rmul__ = __mul__

    def __truediv__(self, other):
        if isinstance(other, Approximate):
            return NotImplemented
        other = self.field(other)
        return self * self.field.from_coefficients(_inverse(other.coefficients, self.field.E))

    def __rtruediv__(self, other):
        return self.field(other) / self

    def __pow__(self, n):
        if type(n) is not int:
            return NotImplemented
        if n < 0:
            return (self.field.one / self)**(-n)
        result, base = self.field.one, self
        while n:
            if n & 1:
                result *= base
            n >>= 1
            if n:
                base *= base
        return result

    @property
    def valuation(self):
        return min((self.field.e * x.valuation + i for i, x in enumerate(self.coefficients)), default=inf)

    def __str__(self):
        terms = []
        for i, c in enumerate(self.coefficients):
            for j, a in enumerate(c.coefficients):
                if a:
                    terms.append(str(a) + (f"*alpha^{j}" if j else "") + (f"*pi_K^{i}" if i else ""))
        return " + ".join(terms) or "0"


@dataclass(frozen=True, slots=True)
class Approximate:
    center: ExactElement
    precision: int

    def __post_init__(self):
        if type(self.precision) is not int:
            raise TypeError("absolute precision must be an integer")
        k = self.center.field
        coefficients = []
        for i, c in enumerate(self.center.coefficients):
            cutoff = -((i - self.precision) // k.e)
            row = []
            for a in c.coefficients:
                v = _vp(a, k.p)
                if v >= cutoff:
                    row.append(Fraction(0))
                else:
                    scale = Fraction(k.p)**v
                    u = a / scale
                    mod = k.p**(cutoff - v)
                    row.append((u.numerator * pow(u.denominator, -1, mod) % mod) * scale)
            coefficients.append(row)
        object.__setattr__(self, "center", k.from_coefficients(coefficients))

    @property
    def field(self):
        return self.center.field

    @property
    def is_approximate_zero(self):
        return not self.center

    @property
    def valuation(self):
        return min(self.center.valuation, self.precision)

    @property
    def relative_precision(self):
        return self.precision - self.valuation

    def _parts(self, other):
        if isinstance(other, Approximate):
            return self.field(other.center), other.precision, other.valuation
        other = self.field(other)
        return other, inf, other.valuation

    def __add__(self, other):
        y, N, _ = self._parts(other)
        return Approximate(self.center + y, min(self.precision, N))

    __radd__ = __add__

    def __neg__(self):
        return Approximate(-self.center, self.precision)

    def __sub__(self, other):
        return self + -other

    def __rsub__(self, other):
        return -self + other

    def __mul__(self, other):
        y, N, v = self._parts(other)
        if v == inf:
            return self.field.zero
        return Approximate(self.center * y, min(self.precision + v, N + self.valuation))

    __rmul__ = __mul__

    def __truediv__(self, other):
        y, N, v = self._parts(other)
        if not y:
            if N == inf:
                raise ZeroDivisionError
            raise PrecisionExhausted()
        return Approximate(self.center / y, self.valuation - v + min(self.relative_precision, N - v))

    def __rtruediv__(self, other):
        if self.is_approximate_zero:
            raise PrecisionExhausted()
        other = self.field(other)
        if not other:
            return other
        return Approximate(other / self.center, other.valuation - self.valuation + self.relative_precision)

    def __str__(self):
        tail = f"O(pi_K^{self.precision})"
        return f"{self.center} + {tail}" if self.center else tail


@dataclass(frozen=True, slots=True, init=False)
class ProjectivePoint:
    X: ExactElement | Approximate
    Y: ExactElement | Approximate

    def __init__(self, field, X, Y, *, precision=None):
        def coordinate(x):
            if isinstance(x, Approximate):
                field(x.center)
                return x if precision is None or precision >= x.precision else field.approximate(x.center, precision)
            return field(x) if precision is None else field.approximate(x, precision)

        X, Y = coordinate(X), coordinate(Y)
        known = [x.valuation for x in (X, Y)
                 if (x.center if isinstance(x, Approximate) else x)]
        if not known:
            if isinstance(X, Approximate) or isinstance(Y, Approximate):
                raise PrecisionExhausted()
            raise ValueError("invalid projective pair [0:0]")
        v = min(known)
        if min(getattr(X, "precision", inf), getattr(Y, "precision", inf)) <= v:
            raise PrecisionExhausted()
        scale = field.pi**v
        object.__setattr__(self, "X", X / scale)
        object.__setattr__(self, "Y", Y / scale)

    @property
    def field(self):
        return self.X.field

    @property
    def precision(self):
        return min(getattr(self.X, "precision", inf), getattr(self.Y, "precision", inf))

    @classmethod
    def affine(cls, field, value):
        return cls(field, value, 1)

    def chordal_valuation(self, other):
        cross = self.X * other.Y - other.X * self.Y
        if isinstance(cross, Approximate) and cross.is_approximate_zero:
            raise PrecisionExhausted()
        return cross.valuation

    def rho(self, other):
        return self.field.p**(-self.chordal_valuation(other) / self.field.e)

    def chart(self):
        """Return (chart index, coordinate), using integral representatives."""
        return (0, self.X / self.Y) if self.Y.valuation == 0 else (1, self.Y / self.X)


@dataclass(frozen=True, slots=True)
class Residue:
    """An element of k_K with a base-p index in the polynomial basis."""
    field: LocalField
    index: int

    def _coerce(self, value):
        if isinstance(value, Residue):
            if self.field is not value.field:
                raise ValueError("different residue fields")
            return value
        return Residue(self.field, value % self.field.p)

    def _coefficients(self):
        k = self.field
        return tuple(self.index // k.p**i % k.p for i in range(k.f_K))

    def _reduce(self, coefficients):
        k = self.field
        g = tuple(int(c) for c in k.g)
        return Residue(k, sum(c*k.p**i for i, c in enumerate(_mod_poly(coefficients, g, k.p))))

    def __bool__(self):
        return bool(self.index)

    def __add__(self, other):
        return self._reduce(_add(self._coefficients(), self._coerce(other)._coefficients()))

    __radd__ = __add__

    def __neg__(self):
        return self._reduce(_scale(self._coefficients(), -1))

    def __sub__(self, other):
        return self + -other

    def __rsub__(self, other):
        return -self + other

    def __mul__(self, other):
        return self._reduce(_mul(self._coefficients(), self._coerce(other)._coefficients()))

    __rmul__ = __mul__

    def __truediv__(self, other):
        other = self._coerce(other)
        if not other:
            raise ZeroDivisionError
        k = self.field
        inv = _mod_pow(other._coefficients(), k.q - 2, tuple(map(int, k.g)), k.p)
        return self._reduce(_mul(self._coefficients(), inv))

    def __rtruediv__(self, other):
        return self._coerce(other) / self
