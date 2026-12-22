"""Canonical contract checks with optional independent backends."""
from fractions import Fraction
from importlib.util import find_spec
import json
from math import inf
from pathlib import Path
import unittest

from padic_lab import (
    Annulus, ClosedDisk, ElementSource, LocalField, OpenDisk, PGL2, ParseError,
    PrecisionBudgetExceeded, PrecisionExhausted, ProjectivePoint, RationalMap,
    cycle_hensel, functional_graph, hensel, image, image_witness, multiplier, orbit,
    parse_ast, parse_rational, preset_map, transition_graph,
)
from padic_lab.algebra import POSSIBLE_CANCELLATION, homogeneous_resultant
from padic_lab.dynamics import class_index, newton_valuations

ROOT = Path(__file__).resolve().parents[1]
CASES = json.loads((ROOT / "tests/fixtures/math_contract_cases.json").read_text())
PRESETS = json.loads((ROOT / "shared/presets.json").read_text())["presets"]


def setup_case(case):
    k = LocalField(case["p"], case.get("e", 1), case.get("f_K", 1), E=case.get("E"))
    return k, parse_rational(case["expression"], k)


def cycle_lengths(p, n, step):
    """Independent finite enumeration with explicit completed paths."""
    remaining = set(range(p**n))
    cycles = []
    while remaining:
        x = min(remaining)
        path = {}
        while x in remaining and x not in path:
            path[x] = len(path)
            x = step(x) % p**n
        if x in path:
            cycles.append(len(path) - path[x])
        remaining.difference_update(path)
    return sorted(cycles)


class Contract(unittest.TestCase):
    def test_T1_raw_resultant_and_multiplier_at_infinity(self):
        case = CASES["T1"][0]
        k, f = setup_case(case)
        M = PGL2(k, *case["gamma"])
        raw = homogeneous_resultant(*f.raw_conjugate(M), f.degree, k)
        self.assertEqual(raw, M.determinant**(f.degree**2+f.degree)*f.resultant)
        x = ProjectivePoint(k, 1, 0)
        self.assertEqual(multiplier(f, x, 2), k.one)
        self.assertEqual(multiplier(f.conjugate(M), M(x), 2), k.one)
        f = parse_rational("1/z^2", k)
        raw = homogeneous_resultant(*f.raw_conjugate(M), f.degree, k)
        self.assertEqual(raw, M.determinant**6*f.resultant)
        self.assertEqual(multiplier(f.conjugate(M), M(x), 2), k.zero)

    def test_T2_homogeneous_resultant_detects_infinity(self):
        case = CASES["T2"][0]
        k, f = setup_case(case)
        self.assertEqual(f.Q, (k.one,))
        self.assertEqual(f.resultant, k(k.p**2))
        self.assertEqual(f.resultant_valuation, case["resultantValuation"])
        self.assertFalse(f.good_reduction)

    def test_T3_gcd_and_possible_cancellation(self):
        case = CASES["T3"][0]
        k, f = setup_case(case)
        self.assertEqual(f.degree, case["degree"])
        self.assertIn("DEGREE_DROPPED_BY_GCD", f.warnings)
        self.assertEqual(f(ProjectivePoint.affine(k, -1)).chart()[1], k(-2))
        f = RationalMap(k, (k.approximate(-1+k.p**4, 4), 0, 1), (1, 1))
        self.assertEqual(f.status, POSSIBLE_CANCELLATION)
        self.assertIsNone(f.good_reduction)

    def test_T4_potential_good_reduction(self):
        for case in CASES["T4"]:
            with self.subTest(case=case["id"]):
                k, f = setup_case(case)
                self.assertTrue(f.conjugate(PGL2.zoom(k, 0, case["zoom"])).good_reduction)
        k = LocalField(3)
        f = parse_rational("p*z^3", k)
        for s in range(-4, 5):
            self.assertEqual(f.conjugate(PGL2.zoom(k, 0, -s)).resultant_valuation, 3*abs(1-2*s))

    def test_T5_odd_squares_and_lipschitz_regimes(self):
        case = CASES["T5"][0]
        k, f = setup_case(case)
        disk = ClosedDisk(k(1), 1)
        result = image(f, disk)
        self.assertEqual((result.kind, result.domain, result.d_W), ("DISK", ClosedDisk(k.one, 2), 2))
        self.assertEqual({x*x % 32 for x in range(1, 32, 2)}, {1, 9, 17, 25})
        for target in (1, 9, 17, 25):
            self.assertIsNotNone(image_witness(f, disk, ProjectivePoint.affine(k, target), 1))
        self.assertIsNone(image_witness(f, disk, ProjectivePoint.affine(k, 5), 1))
        for a, b in ((1, 3), (1, 7), (3, 7)):
            a, b = k(a), k(b)
            self.assertGreaterEqual((a*a-b*b).valuation, (a-b).valuation+1)
        self.assertLess((k("1/2")**2).valuation, k("1/2").valuation)
        for a in range(8):
            for b in range(8):
                self.assertGreaterEqual(k(a*a-b*b).valuation, k(a-b).valuation)

    def test_T6_disk_trichotomy_with_sigma(self):
        for case in CASES["T6"]:
            with self.subTest(case=case["id"]):
                k, f = setup_case(case)
                result = image(f, ClosedDisk(k(case["center"]), case["m"]))
                self.assertEqual(result.kind, case["image"])
                if "imageM" in case:
                    self.assertEqual(result.domain.m, case["imageM"])
                if "degreeW" in case:
                    self.assertEqual(result.d_W, case["degreeW"])
                if result.kind == "COMPLEMENT_OF_DISK":
                    self.assertEqual(result.domain.center, k.zero)
        k = LocalField(3)
        f = parse_rational("1/(z^2-p)", k)
        result = image(f, ClosedDisk(k.zero, 0))
        self.assertEqual(result.pole_valuations, (Fraction(1,2),)*2)
        self.assertEqual(newton_valuations((k.zero,k(3),k.one)), (inf,Fraction(1)))

    def test_T7_orbit_precision_certificate(self):
        case = CASES["T7"][0]
        k, f = setup_case(case)
        x = ProjectivePoint.affine(k, k.one / k(k.p))
        result = orbit(f, x, 3, output_precision=case["outputPrecision"])
        self.assertEqual(result.losses, tuple(case["losses"]))
        exact = orbit(f, x, 3)
        for a, b, loss in zip(result.points, exact.points, (0, *result.losses)):
            self.assertTrue(0 <= loss <= result.resultant_bound)
            delta = a.X*b.Y-a.Y*b.X
            self.assertGreaterEqual(delta.valuation, a.precision)
        self.assertGreaterEqual(result.points[-1].precision, result.input_precision-sum(result.losses))
        for a, b, loss in zip(result.points, result.points[1:], result.losses):
            raw = f.raw_value(a)
            self.assertEqual(b.precision, min(x.precision for x in raw)-loss)

    def test_T8_finite_towers_and_teichmuller(self):
        for case in CASES["T8"]:
            with self.subTest(case=case["id"]):
                k, f = setup_case(case)
                self.assertEqual(k.pi.valuation, 1)
                self.assertEqual(k(k.p).valuation, k.e)
                self.assertAlmostEqual(k.absolute(k.pi), k.p**(-1/k.e))
                for d in range(k.q):
                    x = k.representative(d, precision=6)
                    self.assertEqual(k.residue(x), d)
                    if d:
                        x = getattr(x,"center",x)
                        self.assertGreaterEqual((x**(k.q-1)-1).valuation, 6)
                        y = k.representative(k.residue(x**k.p), precision=6)
                        self.assertGreaterEqual((x**k.p-getattr(y,"center",y)).valuation,6)
                if case["id"] == "i_wild":
                    self.assertEqual((k.one+k.pi)**2,k(-1))
                if case["id"].startswith("sqrt"):
                    self.assertEqual(k.pi**2,k(k.p))
        k = LocalField(3,2,2,E=((0,3),0,1))
        self.assertEqual(k.pi**2, -3*k.alpha)
        with self.assertRaises(ValueError):
            LocalField(9)
        with self.assertRaises(ValueError):
            LocalField(3, f_K=2, g=(1,2,1))
        with self.assertRaises(ValueError):
            LocalField(2,2,E=(4,0,1))
        with self.assertRaises(ValueError):
            LocalField(2).representative(1, "balanced")
        self.assertEqual(LocalField(5).representative(4, "balanced").valuation, 0)

    def test_T9_eventually_periodic_lazy_source(self):
        for case in CASES["T9"]:
            k, f = setup_case(case)
            source=ElementSource(k,0,period=(1,),budget=8)
            self.assertEqual(source.exact(),f(ProjectivePoint.affine(k,0)).chart()[1])
            self.assertTrue((source.approximate(8)-source.exact()).is_approximate_zero)
        k = LocalField(3)
        f = parse_rational("z+1",k)
        source = ElementSource(k,0,digit=lambda j: 1,budget=5)
        self.assertEqual(orbit(f,source,3,output_precision=5).points[-1].precision,5)
        with self.assertRaisesRegex(PrecisionBudgetExceeded, "PRECISION_BUDGET_EXCEEDED"):
            orbit(f,source,3,output_precision=6)
        k5 = LocalField(5)
        teich = ElementSource(k5,0,period=(2,),budget=6)
        lifted = k5.representative(2,precision=6)
        self.assertTrue((teich.approximate(6)*(1-k5.p)-lifted).is_approximate_zero)
        exterior = ElementSource(k,-5,period=(1,),budget=3)
        result = orbit(f,exterior,2,output_precision=3)
        self.assertGreaterEqual(result.points[-1].precision,3)

    def test_T10_conjugacy_center_and_level_compatibility(self):
        k, f = setup_case(CASES["T10"][0])
        h = PGL2(k,1,1,0,1)
        G = functional_graph(f,2)
        H = functional_graph(f.conjugate(h),2)
        low = functional_graph(f,1)
        for i,x in enumerate(G.points):
            self.assertEqual(H.successors[class_index(h(x),2)], class_index(h(G.points[G.successors[i]]),2))
            self.assertEqual(low.successors[class_index(x,1)],class_index(G.points[G.successors[i]],1))
        f = parse_rational("z^2/p",k)
        g, h = f.conjugate(PGL2.zoom(k,0,1)), f.conjugate(PGL2.zoom(k,3,1))
        self.assertTrue(g.good_reduction and h.good_reduction)
        J = PGL2(k,1,-1,0,1)
        for x in functional_graph(g,2).points:
            self.assertEqual(h(J(x)).chordal_valuation(J(g(x))),inf)

    def test_T11_affine_cycles(self):
        for case in CASES["T11"]:
            k,f = setup_case(case)
            p = k.p
            for n in range(1,4):
                with self.subTest(case=case["id"],level=n):
                    graph = functional_graph(f,n)
                    step = (lambda x:x+1) if case["expression"]=="z+1" else (lambda x:x*x+1)
                    cycles = sorted(len(c) for c in graph.cycles if c[0]<p**n)
                    self.assertEqual(cycles,cycle_lengths(p,n,step))
                    if n > 1:
                        # Fan–Liao §2–3: the first-return map on the p lifts
                        # is t -> A*t+B mod p, with A the product of derivatives.
                        m = p**(n-1)
                        previous = functional_graph(f,n-1)
                        for cycle in previous.cycles:
                            a = cycle[0]
                            if a >= m:
                                continue
                            x, A = a, 1
                            for _ in cycle:
                                if case["expression"] != "z+1":
                                    A = (A*2*x) % p
                                x = step(x) % (m*p)
                            B = ((x-a)//m) % p
                            predicted = [len(cycle)*d for d in cycle_lengths(p,1,lambda t:A*t+B)]
                            actual = sorted(len(c) for c in graph.cycles
                                            if c[0]<m*p and c[0]%m in cycle)
                            self.assertEqual(actual,sorted(predicted))
                    if case["expression"]=="z+1":
                        self.assertEqual(cycles,[p**n])
                    if p==2 and case["expression"]=="z^2+1":
                        self.assertEqual(cycles,[2])

    def test_T12_general_hensel(self):
        k,f=setup_case(CASES["T12"][0])
        self.assertIsNone(cycle_hensel(f,ProjectivePoint.affine(k,0),1,4))
        self.assertIsNone(hensel((1,0,1),k.one,5))
        k=LocalField(2)
        w=hensel((-17,0,1),k.one,8)
        self.assertIsNotNone(w)
        self.assertEqual(w.uniqueness_radius_exponent,1)
        self.assertGreaterEqual((w.root.center**2-17).valuation,8)
        self.assertIsNone(hensel((-5,0,1),k.one,8))
        reciprocal_cycle=parse_rational("1/z^2",k)
        self.assertIsNotNone(cycle_hensel(reciprocal_cycle,ProjectivePoint(k,1,0),2,6))

    def test_cycle_hensel_normalizes_bad_reduction_iterate(self):
        k = LocalField(3)
        f = parse_rational("p*(z^2+1)/(z^2+p)", k)
        self.assertFalse(f.good_reduction)
        witness = cycle_hensel(f, ProjectivePoint.affine(k, 1), 2, 8)
        self.assertIsNotNone(witness)
        x = witness.root.center
        chart, result = f(f(ProjectivePoint.affine(k, x))).chart()
        self.assertEqual(chart, 0)
        self.assertGreaterEqual((result - x).valuation, 8)

    def test_constant_map_at_infinity(self):
        k = LocalField(3)
        f = RationalMap(k, (k.one,), ())
        self.assertEqual(f.degree, 0)
        self.assertEqual(f.resultant_valuation, 0)
        self.assertIn("CONSTANT", f.warnings)
        result = f(ProjectivePoint.affine(k, 2))
        self.assertEqual((result.X, result.Y), (k.one, k.zero))
        with self.assertRaises(ZeroDivisionError):
            RationalMap(k, (k.zero, k.one), ())

    def test_T13_annulus_recenter_and_orientation(self):
        for case in CASES["T13"]:
            k,f=setup_case(case)
            result=image(f,Annulus(k.zero,case["inner"],case["outer"]))
            self.assertEqual(result.domain,Annulus(k(case["imageCenter"]),case["imageInner"],case["imageOuter"]))
            self.assertEqual(result.orientation,-1 if case["id"]=="negative" else 1)
        k=LocalField(3)
        f=parse_rational("1+(z-2)/p",k)
        self.assertEqual(image(f,Annulus(k(2),3,1)).domain,Annulus(k.one,2,0))

    def test_T14_inversion_is_chordal_isometry(self):
        k,f=setup_case(CASES["T14"][0])
        iota = PGL2.inversion(k)
        points=functional_graph(f,2).points
        for x in points:
            self.assertEqual(iota(x).chordal_valuation(f(x)),inf)
            if x.X.valuation==x.Y.valuation==0:
                self.assertEqual(k.residue(iota(x).chart()[1]),pow(k.residue(x.chart()[1]),-1,k.p))
            for y in points:
                self.assertEqual(iota(x).rho(iota(y)),x.rho(y))

    def test_parser_latex_ascii_and_bounds(self):
        k=LocalField(5,2,2)
        a=parse_rational(r"\left(\frac{z^{p-1}-z}{p}\right)+\alpha_0\cdot\pi_{K}",k)
        b=parse_rational("(z^(p-1)-z)/p+alpha*pi_K",k)
        self.assertEqual((a.P,a.Q),(b.P,b.Q))
        roundtrip = parse_rational(a.to_expression(), k)
        self.assertEqual(a.degree, roundtrip.degree)
        self.assertEqual(a.resultant_valuation, roundtrip.resultant_valuation)
        for point in functional_graph(parse_rational("z+1", k), 1).points:
            self.assertEqual(a(point).chordal_valuation(roundtrip(point)), inf)
        self.assertEqual(parse_ast("2z").position,1)
        for formula in (r"\pi",r"\href{x}{z}","cab","z^999","z/(p-p)","z^(-1/2)",
                        "("*40+"z"+")"*40,"1"*5000,"1.2","z;1"):
            with self.subTest(formula=formula[:30]), self.assertRaises(ParseError):
                parse_rational(formula,k)
        f=parse_rational("1/z",k)
        self.assertFalse(f(ProjectivePoint.affine(k,0)).Y)
        self.assertEqual(parse_rational("z^2/z",k).degree,1)
        self.assertEqual(parse_rational("a*z+c",k,{"a":"2/5","c":"1/2"}).degree,1)

    def test_certified_arithmetic_and_exhaustion(self):
        k=LocalField(3,2)
        a,b=k.approximate(k.pi,5),k.approximate(k.pi**2,6)
        self.assertEqual((a+b).precision,5)
        self.assertEqual((a*b).precision,7)
        self.assertEqual((a/b).relative_precision,4)
        self.assertTrue((a-a).is_approximate_zero)
        self.assertEqual(ProjectivePoint(k,a,b).precision,4)
        self.assertEqual(ProjectivePoint(k,0,1).precision,inf)
        with self.assertRaisesRegex(PrecisionExhausted,"PRECISION_EXHAUSTED"):
            ProjectivePoint(k,a-a,b-b)
        with self.assertRaises(PrecisionExhausted):
            a/(b-b)

    def test_open_disks_and_transition_samples(self):
        k=LocalField(3)
        f=parse_rational("1/(p*z)",k)
        result=image(f,OpenDisk(k.zero,0))
        self.assertEqual((result.kind,result.domain.m,result.degree),("COMPLEMENT_OF_CLOSED_DISK",-1,1))
        f=parse_rational("z^2/(z-p)",k)
        self.assertEqual(image(f,OpenDisk(k.zero,0)).kind,"ALL_P1")
        f=parse_rational("z^2",k)
        self.assertEqual(image(f,OpenDisk(k(1),0)).kind,"OPEN_DISK")
        graph=transition_graph(parse_rational("p*z^2+z",k),1)
        self.assertGreater(len(graph.edges),len(graph.points))
        self.assertTrue(all(edge.weight>0 for edge in graph.edges))
        self.assertTrue(any(edge.scope=="K_CERTIFIED" for edge in graph.edges))

    def test_web_presets_match_shared_catalog(self):
        web_catalog = ROOT / "webapp/presets.json"
        self.assertTrue(web_catalog.is_file(), "missing webapp/presets.json")
        self.assertEqual(web_catalog.read_bytes(), (ROOT / "shared/presets.json").read_bytes())

    def test_shared_presets_and_cross_runtime_fixtures(self):
        self.assertEqual({p.get("contract") for p in PRESETS}-{None},set(CASES))
        for group in CASES.values():
            for case in group:
                if "successors" in case:
                    k,f=setup_case(case)
                    level=case.get("level",1)
                    self.assertEqual(functional_graph(f,level).successors,tuple(case["successors"]))
                    self.assertEqual([class_index(x,level) for x in orbit(f,0,3).points],case["orbitClasses"])
        singer = next(p for p in PRESETS if p["id"]=="singer_cycle")
        for p in singer["parametersByPrime"]:
            f=preset_map("singer_cycle",p=int(p))
            self.assertEqual(tuple(map(len,functional_graph(f,1).cycles)),(int(p)+1,))
        f=preset_map("singer_cycle",p=5,parameters={"a":"0"})
        self.assertEqual(f(ProjectivePoint(f.field,1,0)).chart()[1],f.field.zero)


class OptionalOracles(unittest.TestCase):
    @unittest.skipUnless(find_spec("cypari2"), "cypari2 no instalado")
    def test_pari_oracles_T1_T2_T4_T7_T12(self):
        from cypari2 import Pari
        pari = Pari()

        def resultant(P, Q, degree):
            rows = []
            for poly in (P, Q):
                coefficients = list(map(str, poly)) + ["0"] * (degree + 1 - len(poly))
                for shift in range(degree):
                    rows.append(["0"] * shift + coefficients[::-1] + ["0"] * (degree - 1 - shift))
            matrix = ";".join(",".join(row) for row in rows)
            return pari(f"[{matrix}]").matdet()

        with self.subTest(case="T1"):
            k = LocalField(5)
            f = parse_rational("1/(z^2+2*z)", k)
            M = PGL2(k, *CASES["T1"][0]["gamma"])
            d = f.degree
            determinant = resultant(*f.raw_conjugate(M), d)
            expected = M.determinant**(d**2+d) * f.resultant
            self.assertEqual(k(str(determinant)), expected)
            # Multiplier invariance in PARI via the 2-step return map at infinity and its conjugate
            f_inv = parse_rational("1/z", k)
            x_inf = ProjectivePoint(k, 1, 0)
            ret_inv = pari("my(h = 1/w); 1 / subst(h, w, subst(h, w, 1/u))")
            lam_inv = ret_inv.deriv("u").subst("u", 0)
            ret_inv_conj = pari("my(g = (1/(5*w - 1) + 1)/5); 1 / subst(g, w, subst(g, w, 1/u))")
            lam_inv_conj = ret_inv_conj.deriv("u").subst("u", 0)
            self.assertEqual(multiplier(f_inv, x_inf, 2), k(str(lam_inv)))
            self.assertEqual(multiplier(f_inv.conjugate(M), M(x_inf), 2), k(str(lam_inv_conj)))
            f_sq = parse_rational("1/z^2", k)
            ret_sq = pari("my(h = 1/w^2); 1 / subst(h, w, subst(h, w, 1/u))")
            lam_sq = ret_sq.deriv("u").subst("u", 0)
            ret_sq_conj = pari("my(g = (1/(5*w - 1)^2 + 1)/5); 1 / subst(g, w, subst(g, w, 1/u))")
            lam_sq_conj = ret_sq_conj.deriv("u").subst("u", 0)
            self.assertEqual(multiplier(f_sq, x_inf, 2), k(str(lam_sq)))
            self.assertEqual(multiplier(f_sq.conjugate(M), M(x_inf), 2), k(str(lam_sq_conj)))

        with self.subTest(case="T2"):
            k, f = setup_case(CASES["T2"][0])
            self.assertEqual(k(str(abs(resultant(f.P, f.Q, f.degree)))), f.resultant)
            affine = [pari.Polrev([pari(str(c)) for c in poly]) for poly in (f.P, f.Q)]
            affine_resultant = pari.polresultant(*affine)
            self.assertEqual(int(affine_resultant), 1)
            self.assertNotEqual(k(str(affine_resultant)), f.resultant)

        k = LocalField(3)
        f = parse_rational("p*z^3", k)
        for s in range(-4, 5):
            with self.subTest(case="T4", s=s):
                conjugate = f.conjugate(PGL2.zoom(k, 0, -s))
                valuation = int(resultant(conjugate.P, conjugate.Q, 3).valuation(3))
                self.assertEqual(valuation, 3 * abs(1 - 2*s))
                self.assertEqual(valuation, conjugate.resultant_valuation)

        with self.subTest(case="T4_ramified"):
            k_ram = LocalField(3, e=2, E=(-3, 0, 1))
            f_ram = parse_rational("p*z^3", k_ram)
            conj_ram = f_ram.conjugate(PGL2.zoom(k_ram, 0, -1))
            self.assertTrue(conj_ram.good_reduction)
            # Over Q(sqrt(3)), gamma(z) = pi*z gives f^gamma(w) = 3 * pi^(-2) * w^3 = w^3
            t = pari("Mod(t, t^2 - 3)")
            lead = 3 * t**(-2)
            self.assertEqual(int(pari.lift(lead)), 1)
            self.assertEqual(conj_ram.P, (k_ram.zero, k_ram.zero, k_ram.zero, k_ram.one))
            self.assertEqual(conj_ram.Q, (k_ram.one,))

        with self.subTest(case="T7"):
            k, f = setup_case(CASES["T7"][0])
            result = orbit(f, k("1/3"), 3)
            losses = []
            for point in result.points[:-1]:
                X, Y = map(pari, map(str, (point.X, point.Y)))
                losses.append(int(min((3*X*X + X*Y).valuation(3), (Y*Y).valuation(3))))
            self.assertEqual(tuple(losses), result.losses)

        with self.subTest(case="T12"):
            k = LocalField(2)
            witness = hensel((-17, 0, 1), k.one, 8)
            self.assertIsNotNone(witness)
            self.assertEqual(witness.root.precision, 8)
            center = pari(str(witness.root.center))
            # The square root can lose one digit at p=2. Use one extra
            # digit in the input to compare the full certified precision.
            for precision in (8, 9):
                root = pari(f"sqrt(17 + O(2^{precision}))")
                if (root - 1).valuation(2) < 2:
                    root = -root
                self.assertGreaterEqual((center - root).valuation(2), precision - 1)
            # Negative case: 5 is not a square in Q_2 (issquare(5 + O(2^4)) == 0)
            self.assertEqual(int(pari("issquare(5 + O(2^4))")), 0)
            self.assertIsNone(hensel((-5, 0, 1), k.one, 8))

    @unittest.skipUnless(find_spec("sage"), "SageMath no instalado")
    def test_sage_T1_T2(self):
        from sage.all import DynamicalSystem, ProjectiveSpace, QQ, matrix
        P=ProjectiveSpace(QQ,1)
        X,Y=P.coordinate_ring().gens()
        f=DynamicalSystem([Y*Y,2*X*Y+X*X],domain=P)
        gamma=matrix(QQ,[[1,1],[0,5]])
        g=f.conjugate(gamma.adjugate())
        k=LocalField(5)
        rational=parse_rational("1/(z^2+2*z)",k)
        conjugate=rational.conjugate(PGL2(k,1,1,0,5))
        for a in (0,1,2):
            cp=conjugate(ProjectivePoint.affine(k,a))
            result=g(P([a,1]))
            self.assertEqual(k(str(result[0]))*cp.Y,k(str(result[1]))*cp.X)
        bad=DynamicalSystem([5*X*X+X*Y,Y*Y],domain=P)
        self.assertEqual(bad.resultant().valuation(5),2)


if __name__ == "__main__":
    unittest.main()
