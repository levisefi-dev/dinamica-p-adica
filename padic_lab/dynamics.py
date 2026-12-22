"""Certified dynamics on projective points and on discs/annuli."""
from collections import deque
from dataclasses import dataclass
from fractions import Fraction
from math import inf

from .algebra import (PGL2, RationalMap, compose, derivative, evaluate,
                      polynomial_gcd, homogeneous_compose)
from .field import (Approximate, PrecisionExhausted, ProjectivePoint, Residue,
                    _add, _divmod, _mul, _scale, _trim)

GEOMETRIC = "GEOMETRIC_CP"
K_CERTIFIED = "K_CERTIFIED"


class PrecisionBudgetExceeded(ArithmeticError):
    def __init__(self):
        super().__init__("PRECISION_BUDGET_EXCEEDED")


class UnsupportedDomain(ValueError):
    pass


class ElementSource:
    """Digits start at an explicit valuation bound; totality is a callback contract."""
    def __init__(self, field, v, *, digit=None, prefix=(), period=(), mode="teichmuller", budget=None):
        if type(v) is not int or (budget is not None and (type(budget) is not int or budget < 0)):
            raise ValueError("invalid valuation bound or digit budget")
        if digit is not None and (not callable(digit) or prefix or period):
            raise ValueError("choose a total digit rule or a prefix and period")
        self.field, self.v, self.mode, self.budget = field, v, mode, budget
        self._rule, self.prefix, self.period = digit, tuple(prefix), tuple(period)
        self._cache = {}

    def digit(self, j):
        if type(j) is not int:
            raise TypeError("digit index must be an integer")
        i = j - self.v
        if i < 0:
            return 0
        if self.budget is not None and i >= self.budget:
            raise PrecisionBudgetExceeded()
        if i not in self._cache:
            if self._rule is not None:
                value = self._rule(j)
            elif i < len(self.prefix):
                value = self.prefix[i]
            else:
                value = self.period[(i - len(self.prefix)) % len(self.period)] if self.period else 0
            if type(value) is not int or not 0 <= value < self.field.q:
                raise ValueError("invalid residue digit")
            self._cache[i] = value
        return self._cache[i]

    def exact(self):
        if self._rule is not None:
            raise ValueError("a digit callback provides certified approximations")
        k = self.field

        def value(indices):
            result = k.zero
            for index in reversed(indices):
                result = k.pi * result + k.representative(index, self.mode)
            return result

        total = value(self.prefix)
        if self.period:
            total += k.pi**len(self.prefix) * value(self.period) / (1 - k.pi**len(self.period))
        return k.pi**self.v * total

    def approximate(self, N):
        if self.budget is not None and N - self.v > self.budget:
            raise PrecisionBudgetExceeded()
        k = self.field
        result = k.zero
        for j in range(self.v, N):
            digit = k.representative(self.digit(j), self.mode, precision=N - j)
            result += (digit.center if isinstance(digit, Approximate) else digit) * k.pi**j
        return k.approximate(result, N)


@dataclass(frozen=True, slots=True)
class Orbit:
    points: tuple
    losses: tuple
    resultant_bound: int
    input_precision: int | float


def orbit(f, start, steps, *, output_precision=None):
    if not f.exact:
        raise ValueError("the resultant loss certificate requires an exact map")
    if type(steps) is not int or steps < 0 or (output_precision is not None and output_precision < 1):
        raise ValueError("invalid orbit length or output precision")

    def run(point):
        points, losses = [point], []
        for _ in range(steps):
            X, Y = f.raw_value(point)
            v = min(X.valuation, Y.valuation)
            point = ProjectivePoint(f.field, X, Y)
            if not 0 <= v <= f.resultant_valuation:
                raise ArithmeticError("resultant bound violated")
            points.append(point)
            losses.append(v)
        return Orbit(tuple(points), tuple(losses), f.resultant_valuation, points[0].precision)

    if not isinstance(start, ElementSource):
        point = start if isinstance(start, ProjectivePoint) else ProjectivePoint.affine(f.field, start)
        if output_precision is not None and point.precision > output_precision + steps * f.resultant_valuation:
            point = ProjectivePoint(f.field, point.X, point.Y, precision=output_precision + steps*f.resultant_valuation)
        result = run(point)
        if output_precision is not None and result.points[-1].precision < output_precision:
            raise PrecisionExhausted()
        return result
    if output_precision is None:
        return run(ProjectivePoint.affine(f.field, start.exact()))
    # For an exterior starting point, its reciprocal needs N+2v affine digits.
    offset = 2 * min(0, start.v)
    target = output_precision + offset
    ceiling = target + steps * f.resultant_valuation
    available = inf if start.budget is None else start.v + start.budget
    N = max(target, start.v + 1) if start.v < 0 else target
    while True:
        result = None
        if N > available:
            raise PrecisionBudgetExceeded()
        try:
            x = start.approximate(N)
            point = ProjectivePoint(f.field, 1, 1/x) if x.valuation < 0 and x.center else ProjectivePoint.affine(f.field, x)
            result = run(point)
        except PrecisionExhausted:
            pass
        if result is not None and result.points[-1].precision >= output_precision:
            return result
        missing = output_precision - result.points[-1].precision if result else max(1, N - target)
        next_N = min(max(N + 1, N + missing), max(N, ceiling), available)
        if next_N <= N:
            # A negative valuation bound need not be attained by the first digit.
            general_ceiling = output_precision + steps * f.resultant_valuation
            next_N = min(N + max(1, missing), general_ceiling, available)
            if next_N <= N:
                raise PrecisionBudgetExceeded()
        N = next_N


@dataclass(frozen=True, slots=True)
class DomainObject:
    pass


@dataclass(frozen=True, slots=True)
class Point(DomainObject):
    point: ProjectivePoint


@dataclass(frozen=True, slots=True)
class ClosedDisk(DomainObject):
    center: object
    m: int

    def __post_init__(self):
        if type(self.m) is not int:
            raise ValueError("closed disc requires an integral radius exponent")


@dataclass(frozen=True, slots=True)
class OpenDisk(DomainObject):
    center: object
    m: int

    def __post_init__(self):
        if type(self.m) is not int:
            raise ValueError("open disc requires an integral radius exponent")


@dataclass(frozen=True, slots=True)
class Annulus(DomainObject):
    """r_inner = |pi_K|**inner, r_outer = |pi_K|**outer."""
    center: object
    inner: Fraction
    outer: Fraction

    def __post_init__(self):
        if self.inner <= self.outer:
            raise ValueError("annulus radii must satisfy 0 < r_inner < r_outer")


@dataclass(frozen=True, slots=True)
class DomainImage:
    kind: str
    domain: DomainObject | None
    degree: int | None = None
    sigma: PGL2 | None = None
    pole_valuations: tuple = ()
    orientation: int | None = None
    scope: str = GEOMETRIC
    holes: tuple = ()

    @property
    def d_W(self):
        return self.degree if self.kind == "DISK" else None


def _gauss(poly):
    return min((x.valuation for x in poly), default=inf)


def _wdeg(poly):
    return max(i for i, c in enumerate(poly) if c.valuation == _gauss(poly))


def newton_valuations(poly):
    """Root valuations from the lower convex hull, including roots at zero."""
    hull = []
    for i, c in enumerate(poly):
        if not c:
            continue
        point = (i, c.valuation)
        while len(hull) >= 2:
            a, b = hull[-2:]
            if (b[1]-a[1])*(i-b[0]) < (point[1]-b[1])*(b[0]-a[0]):
                break
            hull.pop()
        hull.append(point)
    if not hull:
        raise ValueError("Newton polygon of zero polynomial")
    roots = [inf] * hull[0][0]
    for (i, v), (j, w) in zip(hull, hull[1:]):
        roots.extend([Fraction(v-w, j-i)] * (j-i))
    return tuple(roots)


def _local_polys(f, center, scale):
    arg = (f.field(center), scale)
    return compose(f.P, arg), compose(f.Q, arg)


def _normalize_image(field, P, Q):
    """Subtract an exact Gauss-pivot ratio, then rescale both Gauss norms."""
    qv = _gauss(Q)
    i = next(i for i, x in enumerate(Q) if x.valuation == qv)
    center = P[i] / Q[i] if i < len(P) else field.zero
    R = _add(P, _scale(Q, -center))
    sv = _gauss(R) - qv
    S = _scale(R, field.pi**(-sv-qv))
    T = _scale(Q, field.pi**(-qv))

    def reduction(poly):
        return _trim(Residue(field, field.residue(x)) for x in poly)

    U, V = reduction(S), reduction(T)
    G = polynomial_gcd(U, V)
    return _divmod(U, G)[0], _divmod(V, G)[0], G, PGL2.zoom(field, center, sv), center, sv


def disk_image(f, disk):
    if not f.exact:
        raise ValueError("domain images require exact coefficients")
    k = f.field
    if f.degree == 0:
        return DomainImage("POINT", Point(f(ProjectivePoint.affine(k, disk.center))), 0, scope=K_CERTIFIED)
    P, Q = _local_polys(f, disk.center, k.pi**disk.m)
    closed = isinstance(disk, ClosedDisk)
    poles = tuple(v + disk.m for v in newton_valuations(Q) if v > 0 or (closed and v == 0))
    U, V, G, sigma, center, sv = _normalize_image(k, P, Q)
    if closed and not poles:
        value = P[0] / Q[0] if P and P[0] else k.zero
        M = _add(P, _scale(Q, -value))
        return DomainImage("DISK", ClosedDisk(value, _gauss(M) - _gauss(Q)), _wdeg(M), sigma, poles, holes=G)
    if closed:
        degree = max(len(U), len(V)) - 1
        if len(U) > len(V):
            fiber = V
            residue_value = None
        else:
            w = U[-1] / V[-1] if len(U) == len(V) else Residue(k, 0)
            fiber = _add(U, _scale(V, -w))
            residue_value = w.index
        if len(G) > 1 or len(fiber) > 1:
            return DomainImage("ALL_P1", None, None, sigma, poles, holes=G)
        if residue_value is None:
            raise ArithmeticError("an omitted infinity direction contradicts poles in the disc")
        missing = center + k.pi**sv * k.representative(residue_value, "naive")
        return DomainImage("COMPLEMENT_OF_DISK", OpenDisk(missing, sv), degree, sigma, poles, holes=G)
    if not G[0]:
        return DomainImage("ALL_P1", None, None, sigma, poles, holes=G)
    if not V or not V[0]:
        fiber = V
        return DomainImage("COMPLEMENT_OF_CLOSED_DISK", ClosedDisk(center, sv),
                           next(i for i, c in enumerate(fiber) if c), sigma, poles, holes=G)
    w = U[0] / V[0] if U else Residue(k, 0)
    fiber = _add(U, _scale(V, -w))
    value = P[0] / Q[0] if P and P[0] else k.zero
    return DomainImage("OPEN_DISK", OpenDisk(value, sv),
                       next(i for i, c in enumerate(fiber) if c), sigma, poles, holes=G)


def _dominant(poly, outer, inner):
    # A unique dominant index throughout the open interval is a minimizer at
    # both endpoints. Ties at endpoints themselves are allowed.
    indices = [i for i, c in enumerate(poly) if c]
    best = min(indices, key=lambda i: poly[i].valuation + i * (outer+inner)/2)
    if any(poly[best].valuation + best*r > poly[i].valuation + i*r
           for r in (outer, inner) for i in indices):
        raise UnsupportedDomain("ANNULUS_NEWTON_BREAK")
    return best


def annulus_image(f, annulus):
    if not f.exact:
        raise ValueError("domain images require exact coefficients")
    k = f.field
    if f.degree == 0:
        return DomainImage("POINT", Point(f(ProjectivePoint.affine(k, annulus.center))), 0, scope=K_CERTIFIED)
    P, Q = _local_polys(f, annulus.center, k.one)
    outer, inner = map(Fraction, (annulus.outer, annulus.inner))
    j = _dominant(Q, outer, inner)
    center = k.zero
    while True:
        i = _dominant(P, outer, inner)
        c = P[i] / Q[j]
        if i != j:
            exponent = i-j
            bounds = sorted((c.valuation + exponent*outer, c.valuation + exponent*inner))
            return DomainImage("ANNULUS", Annulus(center, bounds[1], bounds[0]), abs(exponent),
                               orientation=1 if exponent > 0 else -1)
        center += c
        P = _add(P, _scale(Q, -c))


def image(f, domain):
    if isinstance(domain, Point):
        return DomainImage("POINT", Point(f(domain.point)), 1, scope=K_CERTIFIED)
    if isinstance(domain, (ClosedDisk, OpenDisk)):
        return disk_image(f, domain)
    if isinstance(domain, Annulus):
        return annulus_image(f, domain)
    raise UnsupportedDomain(type(domain).__name__)


@dataclass(frozen=True, slots=True)
class HenselWitness:
    root: object
    uniqueness_radius_exponent: int | float
    error_exponent: int | float


def hensel(poly, a, precision):
    """General Hensel criterion for an integral polynomial at an integral a."""
    k = a.field
    poly = _trim(map(k, poly))
    if a.valuation < 0 or _gauss(poly) < 0:
        raise ValueError("Hensel requires an integral polynomial and initial point in this chart")
    gprime = derivative(poly)
    v = evaluate(gprime, a).valuation
    error = evaluate(poly, a).valuation
    if v == inf or error <= 2*v:
        return None
    initial_error = error - v
    while error - v < precision:
        a -= evaluate(poly, a) / evaluate(gprime, a)
        a = k.approximate(a, precision).center
        error = evaluate(poly, a).valuation
    return HenselWitness(k.approximate(a, precision), v, initial_error)


def image_witness(f, disk, target, seed, *, precision=12):
    """Find a K-preimage via Hensel in the disc's unit coordinate."""
    k = f.field
    P, Q = _local_polys(f, disk.center, k.pi**disk.m)
    poly = _add(_scale(P, target.Y), _scale(Q, -target.X))
    if not poly:
        return None
    poly = _scale(poly, k.pi**(-_gauss(poly)))
    t = (k(seed) - k(disk.center)) / k.pi**disk.m
    if t.valuation < int(isinstance(disk, OpenDisk)):
        return None
    witness = hensel(poly, t, max(1, precision - disk.m))
    if witness is None:
        return None
    return HenselWitness(k(disk.center) + (k.pi**disk.m)*witness.root,
                         disk.m + witness.uniqueness_radius_exponent, disk.m + witness.error_exponent)


def _local_derivative(f, point, target):
    i, x = point.chart()
    j, _ = target.chart()
    if i:
        P = tuple(f.P[d] if d < len(f.P) else f.field.zero for d in range(f.degree, -1, -1))
        Q = tuple(f.Q[d] if d < len(f.Q) else f.field.zero for d in range(f.degree, -1, -1))
    else:
        P, Q = f.P, f.Q
    if j:
        P, Q = Q, P
    u, v = evaluate(P, x), evaluate(Q, x)
    return (evaluate(derivative(P), x)*v-u*evaluate(derivative(Q), x)) / (v*v)


def multiplier(f, start, period):
    if not f.exact or type(period) is not int or period < 1:
        raise ValueError("an exact map and positive period are required")
    point, result = start, f.field.one
    for _ in range(period):
        target = f(point)
        result *= _local_derivative(f, point, target)
        point = target
    if point.chordal_valuation(start) != inf:
        raise ValueError("period does not close")
    return result


def cycle_hensel(f, point, period, precision):
    """Compose homogeneous lifts so poles along the orbit are allowed."""
    if not f.exact or type(period) is not int or period < 1:
        raise ValueError("an exact map and positive period are required")
    k = f.field
    i, a = point.chart()
    X, Y = (k.zero, k.one), (k.one,)
    if i:
        X, Y = Y, X
    for _ in range(period):
        X, Y = (homogeneous_compose(P, f.degree, X, Y, k) for P in (f.P, f.Q))
        scale = k.pi**(-min(_gauss(X), _gauss(Y)))
        X, Y = _scale(X, scale), _scale(Y, scale)
    if i:
        X, Y = Y, X
    poly = _add(X, _scale(_mul((k.zero, k.one), Y), -1))
    if not poly:
        return None
    # Work on a unit chart with a unit denominator to apply the rational
    # form of the criterion. For nonunit denominators, shrink the chart
    # explicitly before calling this function.
    if evaluate(Y, a).valuation != 0:
        return None
    return hensel(poly, a, precision)


def projective_classes(field, level, *, max_vertices=10000):
    if type(level) is not int or level < 1 or (field.q+1)*field.q**(level-1) > max_vertices:
        raise ValueError("GRAPH_VERTEX_BUDGET_EXCEEDED")
    reps = [field.representative(d, "naive") for d in range(field.q)]
    values = [field.zero]
    for i in range(level):
        scale = field.pi**i
        values = [a + r*scale for r in reps for a in values]
        if i == level-2:
            exterior = values
    if level == 1:
        exterior = [field.zero]
    return tuple(ProjectivePoint.affine(field, a) for a in values) + tuple(
        ProjectivePoint(field, 1, field.pi*a) for a in exterior)


def class_index(point, level):
    chart, x = point.chart()
    k = point.field
    digits = k.digits(x, level, "naive")
    code = sum(d*k.q**i for i, d in enumerate(digits))
    return code if chart == 0 else k.q**level + code//k.q


@dataclass(frozen=True, slots=True)
class FunctionalGraph:
    points: tuple
    successors: tuple
    cycles: tuple
    depths: tuple
    components: tuple
    incoming: tuple
    cycle_multipliers: tuple
    component_heights: tuple


def functional_graph(f, level, *, max_vertices=10000):
    if not f.good_reduction:
        raise ValueError("functional graph requires good reduction")
    points = projective_classes(f.field, level, max_vertices=max_vertices)
    successors = tuple(class_index(f(x), level) for x in points)
    incoming = [[] for _ in points]
    for i, j in enumerate(successors):
        incoming[j].append(i)
    counts = list(map(len, incoming))
    leaves = deque(i for i, d in enumerate(counts) if not d)
    order = []
    while leaves:
        i = leaves.popleft()
        order.append(i)
        j = successors[i]
        counts[j] -= 1
        if not counts[j]:
            leaves.append(j)
    cycles, depths, components = [], [0]*len(points), [-1]*len(points)
    for i, count in enumerate(counts):
        if count and components[i] < 0:
            cycle, j = [], i
            while components[j] < 0:
                cycle.append(j)
                components[j] = len(cycles)
                j = successors[j]
            cycles.append(tuple(cycle))
    for i in reversed(order):
        j = successors[i]
        depths[i], components[i] = depths[j]+1, components[j]
    heights = [0]*len(cycles)
    for component, depth in zip(components, depths):
        heights[component] = max(heights[component], depth)
    k = f.field
    multipliers = []
    for cycle in cycles:
        value = Residue(k, 1)
        for i in cycle:
            target = f(points[i])
            value *= Residue(k, k.residue(_local_derivative(f, points[i], target)))
        multipliers.append(value.index)
    return FunctionalGraph(points, successors, tuple(cycles), tuple(depths), tuple(components),
                           tuple(map(tuple, incoming)), tuple(multipliers), tuple(heights))


@dataclass(frozen=True, slots=True)
class Transition:
    source: int
    target: int
    weight: int
    scope: str
    sample: ProjectivePoint
    witness: HenselWitness | None = None


@dataclass(frozen=True, slots=True)
class TransitionGraph:
    points: tuple
    edges: tuple
    images: tuple


def _sample_intersection(k, point, level, result):
    """Select a K-rational sample in the geometric intersection, when nonempty."""
    domain = result.domain
    if result.kind == "ALL_P1":
        return point
    if result.kind == "POINT":
        return domain.point if point.chordal_valuation(domain.point) >= level else None
    c = ProjectivePoint.affine(k, domain.center)
    index, value = point.chart()
    if result.kind == "DISK":
        if index == 0:
            distance = (value - c.X/c.Y).valuation
            if distance < min(level, domain.m):
                return None
            return point if distance >= domain.m else c
        a = k(domain.center)
        if a.valuation >= domain.m:
            if value.valuation <= -domain.m:
                return point
            if level <= -domain.m and value.valuation >= level:
                return ProjectivePoint(k, 1, k.pi**level)
            return None
        if a.valuation >= 0:
            return None
        w = k.one/a
        m = domain.m - 2*a.valuation
        if (value-w).valuation < min(level, m):
            return None
        return point if (value-w).valuation >= m else c
    # Images containing infinity are complements of one open affine disc.
    if result.kind != "COMPLEMENT_OF_DISK":
        raise UnsupportedDomain(result.kind)
    a, m = k(domain.center), domain.m
    if not point.Y or (point.X/point.Y-a).valuation <= m:
        return point
    if index == 0:
        return ProjectivePoint.affine(k, value+k.pi**level) if level <= m else None
    if value.valuation >= level:
        return ProjectivePoint(k, 1, 0)
    affine_radius = level - 2*value.valuation
    return ProjectivePoint.affine(k, point.X/point.Y+k.pi**affine_radius) if affine_radius <= m else None


def transition_graph(f, level, *, max_vertices=250, max_edges=20000):
    """Weights count geometric preimages of each indicated sample in the source ball."""
    k = f.field
    points = projective_classes(k, level, max_vertices=max_vertices)
    edges, images = [], []
    for i, point in enumerate(points):
        chart, a = point.chart()
        inv = PGL2.inversion(k)
        local = RationalMap(k, tuple(reversed(_padded(f.P, f.degree, k))),
                            tuple(reversed(_padded(f.Q, f.degree, k)))) if chart and f.degree else f
        disk = ClosedDisk(a, level)
        result = disk_image(local, disk)
        images.append(result)
        P, Q = _local_polys(local, a, k.pi**level)
        for j, target in enumerate(points):
            sample = _sample_intersection(k, target, level, result)
            if sample is None:
                continue
            poly = _add(_scale(P, sample.Y), _scale(Q, -sample.X))
            weight = _wdeg(poly) if poly else 0
            witness = image_witness(local, disk, sample, a) if poly else None
            if witness is not None and chart:
                witness = HenselWitness(inv(ProjectivePoint.affine(k, witness.root)),
                                        witness.uniqueness_radius_exponent, witness.error_exponent)
            scope = K_CERTIFIED if witness or not poly or (poly and not evaluate(poly, k.zero)) else GEOMETRIC
            edges.append(Transition(i, j, weight, scope, sample, witness))
            if len(edges) > max_edges:
                raise ValueError("GRAPH_EDGE_BUDGET_EXCEEDED")
    return TransitionGraph(points, tuple(edges), tuple(images))


def _padded(poly, degree, k):
    return poly + (k.zero,)*(degree+1-len(poly))
