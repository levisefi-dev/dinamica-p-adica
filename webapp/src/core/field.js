/** Exact local towers with BigInt fractions. Valuations and array indices are bounded integers. */
export const INF = Infinity;
export const mod = (a, m) => (a % m + m) % m;

export class PrecisionExhausted extends Error {
  constructor() { super("PRECISION_EXHAUSTED"); this.code = this.message; }
}

export function gcdInteger(a, b) {
  while (b) [a, b] = [b, a % b];
  return a < 0n ? -a : a;
}

export function inverseMod(a, m) {
  let [u, v, x, y] = [mod(a, m), m, 1n, 0n];
  while (v) {
    const q = u / v;
    [u, v, x, y] = [v, u % v, y, x - q * y];
  }
  if (u !== 1n) throw new RangeError("nonunit modular denominator");
  return mod(x, m);
}

export class Fraction {
  constructor(n, d = 1n) {
    if (n instanceof Fraction) return n;
    if (typeof n === "string") {
      if (!/^[+-]?\d+(?:\/[+-]?\d+)?$/.test(n)) throw new TypeError("expected rational string");
      const parts = n.split("/");
      [n, d] = [BigInt(parts[0]), parts[1] === undefined ? 1n : BigInt(parts[1])];
    }
    if (typeof n === "number" && !Number.isSafeInteger(n)) throw new TypeError("unsafe integer");
    if (typeof d === "number" && !Number.isSafeInteger(d)) throw new TypeError("unsafe integer");
    if (!["bigint","number"].includes(typeof n) || !["bigint","number"].includes(typeof d))
      throw new TypeError("expected rational coefficients");
    n = BigInt(n); d = BigInt(d);
    if (!d) throw new RangeError("zero denominator");
    const g = gcdInteger(n, d) * (d < 0n ? -1n : 1n);
    this.n = n / g; this.d = d / g;
  }

  get zero() { return this.n === 0n; }
  add(b) { return new Fraction(this.n * b.d + b.n * this.d, this.d * b.d); }
  neg() { return new Fraction(-this.n, this.d); }
  sub(b) { return this.add(b.neg()); }
  mul(b) { return new Fraction(this.n * b.n, this.d * b.d); }
  div(b) { return new Fraction(this.n * b.d, this.d * b.n); }
  cmp(b) {
    const delta = this.n * b.d - b.n * this.d;
    return delta < 0n ? -1 : delta === 0n ? 0 : 1;
  }
  toString() { return this.d === 1n ? String(this.n) : `${this.n}/${this.d}`; }
}

const ZERO = new Fraction(0n);
const ONE = new Fraction(1n);
const integer = value => new Fraction(value);

export function trim(poly) {
  let end = poly.length;
  while (end && poly[end - 1].zero) end--;
  return poly.slice(0, end);
}

export function addPoly(a, b) {
  return trim(Array.from({length: Math.max(a.length, b.length)}, (_, i) =>
    a[i] === undefined ? b[i] : b[i] === undefined ? a[i] : a[i].add(b[i])));
}

export const scalePoly = (p, c) => trim(p.map(x => x.mul(c)));
export const negPoly = p => p.map(x => x.neg());

export function mulPoly(a, b) {
  if (!a.length || !b.length) return [];
  const result = Array(a.length + b.length - 1);
  for (const [i, x] of a.entries()) {
    for (const [j, y] of b.entries()) {
      const t = x.mul(y);
      result[i + j] = result[i + j] === undefined ? t : result[i + j].add(t);
    }
  }
  return trim(result);
}

export function divmodPoly(a, b, zero) {
  if (!b.length) throw new RangeError("zero divisor");
  a = a.slice();
  const q = Array(Math.max(0, a.length - b.length + 1)).fill(zero);
  while (a.length >= b.length) {
    const j = a.length - b.length;
    const c = a.at(-1).div(b.at(-1));
    q[j] = c;
    for (const [i, x] of b.entries()) a[i + j] = a[i + j].sub(x.mul(c));
    a = trim(a);
  }
  return [trim(q), a];
}

function invPoly(a, modulus, zero, one) {
  let [r, s, t, u] = [modulus, a, [], [one]];
  while (s.length) {
    const [q, rem] = divmodPoly(r, s, zero);
    [r, s, t, u] = [s, rem, u, addPoly(t, negPoly(mulPoly(q, u)))];
  }
  if (r.length !== 1) throw new RangeError("zero divisor");
  return scalePoly(t, one.div(r[0]));
}

export function isPrime(p) {
  if (typeof p !== "bigint" || p < 2n) return false;
  if (p % 2n === 0n) return p === 2n;
  for (let d = 3n; d*d <= p; d += 2n) if (p % d === 0n) return false;
  return true;
}

function factors(n) {
  const result = [];
  for (let d = 2n; d*d <= n; d++) {
    if (n % d) continue;
    result.push(d);
    while (n % d === 0n) n /= d;
  }
  if (n > 1n) result.push(n);
  return result;
}

function reduceMod(a, g, p) {
  a = a.map(x => mod(x, p));
  while (a.length >= g.length) {
    const c = a.pop(), k = a.length - g.length + 1;
    for (let j = 0; j < g.length-1; j++) a[k+j] = mod(a[k+j]-c*g[j], p);
  }
  while (a.length && a.at(-1) === 0n) a.pop();
  return a;
}

function mulMod(a, b, g, p) {
  if (!a.length || !b.length) return [];
  const result = Array(a.length+b.length-1).fill(0n);
  for (const [i, x] of a.entries()) for (const [j, y] of b.entries()) result[i+j] += x*y;
  return reduceMod(result, g, p);
}

function powMod(a, n, g, p) {
  let result = [1n];
  while (n) {
    if (n & 1n) result = mulMod(result, a, g, p);
    n >>= 1n;
    if (n) a = mulMod(a, a, g, p);
  }
  return result;
}

const equalVector = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

function irreducible(g, p) {
  const degree = BigInt(g.length-1), x = reduceMod([0n,1n],g,p);
  if (!equalVector(powMod(x, p**degree, g, p), x)) return false;
  for (const ell of factors(degree)) {
    const y = powMod(x,p**(degree/ell),g,p);
    let a = g, b = reduceMod(Array.from({length: Math.max(x.length,y.length)},
      (_,i) => (y[i] ?? 0n) - (x[i] ?? 0n)),g,p);
    while (b.length) {
      const inv = inverseMod(b.at(-1),p);
      b = b.map(c => mod(c*inv,p));
      [a,b] = [b,reduceMod(a,b,p)];
    }
    if (a.length !== 1) return false;
  }
  return true;
}

export function conwayPolynomial(p, degree) {
  const order = p**BigInt(degree)-1n, divisors = factors(order), lower = [];
  for (let d=1; d<degree; d++) if (degree%d===0) lower.push([d,conwayPolynomial(p,d)]);
  for (let i=1n; i<=order; i++) {
    const g = Array.from({length:degree}, (_,j) =>
      mod((i / p**BigInt(j) % p) * ((degree-j)%2 ? -1n : 1n), p)).concat(1n);
    if (!g[0] || !irreducible(g,p)) continue;
    const x = reduceMod([0n,1n],g,p);
    if (divisors.some(d => equalVector(powMod(x,order/d,g,p),[1n]))) continue;
    let compatible = true;
    for (const [d, h] of lower) {
      const u = powMod(x,order/(p**BigInt(d)-1n),g,p);
      let value = [];
      for (const c of h.slice().reverse()) {
        value = mulMod(value,u,g,p);
        value[0] = (value[0] ?? 0n)+c;
        value = reduceMod(value,g,p);
      }
      if (value.length) { compatible=false; break; }
    }
    if (compatible) return g;
  }
  throw new Error("Conway polynomial search failed");
}

function vp(a, p) {
  if (a.zero) return INF;
  let [n,d,v] = [a.n,a.d,0];
  while (n%p === 0n) { n/=p; v++; }
  while (d%p === 0n) { d/=p; v--; }
  return v;
}

class Unramified {
  constructor(field, coefficients) { this.field=field; this.coefficients=coefficients; }
  get zero() { return !this.coefficients.length; }
  get valuation() { return Math.min(INF,...this.coefficients.map(c => vp(c,this.field.p))); }
  neg() { return this.field.k0(negPoly(this.coefficients)); }
  add(b) { return this.field.k0(addPoly(this.coefficients,this.field.k0(b).coefficients)); }
  sub(b) { return this.add(this.field.k0(b).neg()); }
  mul(b) { return this.field.k0(mulPoly(this.coefficients,this.field.k0(b).coefficients)); }
  div(b) { return this.mul(this.field.k0(invPoly(this.field.k0(b).coefficients,this.field.g,ZERO,ONE))); }
  eq(b) { return this.sub(b).zero; }
}

export class LocalField {
  constructor(p, {e=1, f_K=1, g=null, E=null}={}) {
    p = integer(p);
    if (p.d!==1n || !isPrime(p.n) || !Number.isSafeInteger(e) || !Number.isSafeInteger(f_K) || Math.min(e,f_K)<1)
      throw new RangeError("p debe ser primo y e y f_K deben ser positivos");
    this.p=p.n; this.e=e; this.f_K=f_K; this.q=p.n**BigInt(f_K);
    g ??= conwayPolynomial(this.p,f_K);
    this.g=g.map(integer);
    if (g.length!==f_K+1 || this.g.some(c=>c.d!==1n) || this.g.at(-1).n!==1n ||
        !irreducible(this.g.map(c=>mod(c.n,this.p)),this.p))
      throw new RangeError("g debe ser mónico e irreducible módulo p");
    this.E=(E ?? [-this.p,...Array(e-1).fill(0n),1n]).map(c=>this.k0(c));
    if (this.E.length!==e+1 || !this.E.at(-1).eq(this.k0(1n)) || this.E[0].valuation!==1 ||
        this.E.slice(1,-1).some(c=>c.valuation<1)) throw new RangeError("E debe ser mónico de Eisenstein");
    this.zero=this.element(0n); this.one=this.element(1n);
    this.pi=this.fromCoefficients([0n,1n]); this.alpha=this.element(this.k0([0n,1n]));
    this.teich=new Map();
  }

  k0(x) {
    if (x instanceof Unramified) {
      if (x.field !== this) throw new TypeError("different fields");
      return x;
    }
    return new Unramified(this,divmodPoly(trim((Array.isArray(x)?x:[x]).map(integer)),this.g,ZERO)[1]);
  }

  fromCoefficients(coefficients) {
    return new ExactElement(this,divmodPoly(trim(coefficients.map(c=>this.k0(c))),this.E,this.k0(0n))[1]);
  }

  element(x) {
    if (x instanceof ExactElement) {
      if (x.field !== this) throw new TypeError("different fields");
      return x;
    }
    return new ExactElement(this,trim([this.k0(x)]));
  }

  approximate(x,N) { return new Approximate(this.element(x),N); }
  absolute(x) {
    if (x instanceof Approximate && x.zero) throw new PrecisionExhausted();
    return Number(this.p)**(-x.valuation/this.e);
  }

  residue(x) {
    if (x instanceof Approximate) {
      if (x.precision<1) throw new PrecisionExhausted();
      x=x.center;
    }
    x=this.element(x);
    if (x.valuation<0) throw new RangeError("residue requires an integral element");
    return (x.coefficients[0]?.coefficients ?? []).reduce((a,c,i)=>
      a+mod(c.n*inverseMod(c.d,this.p),this.p)*this.p**BigInt(i),0n);
  }

  representative(index, mode="teichmuller", precision=null) {
    index=BigInt(index);
    if (index<0n || index>=this.q) throw new RangeError("digit outside residue field");
    if (mode==="balanced") {
      if (this.p===2n || this.f_K!==1) throw new RangeError("balanced digits require odd p and f_K=1");
      return this.element(index>this.p/2n ? index-this.p : index);
    }
    const naive=Array.from({length:this.f_K},(_,i)=>index/this.p**BigInt(i)%this.p);
    if (mode==="naive") return this.element(naive);
    if (mode!=="teichmuller") throw new RangeError("unknown digit mode");
    if (index<2n || (this.p>2n && index===this.p-1n)) return this.element(index>1n?-1n:index);
    const order=this.q-1n;
    if (precision===null) {
      const exact=this.element(naive);
      if (exact.pow(order).eq(this.one)) return exact;
      throw new RangeError("this Teichmüller lift lies in the completion; request a certified precision");
    }
    if (!Number.isSafeInteger(precision)) throw new TypeError("absolute precision must be a safe integer");
    if (precision<1) return this.approximate(this.zero,precision);
    const target=Math.ceil(precision/this.e), key=`${index}:${target}`;
    if (!this.teich.has(key)) {
      const gInt=this.g.map(c=>c.n);
      let x=naive, k=1;
      while (k<target) {
        k=Math.min(target,k*2);
        const M=this.p**BigInt(k), gMod=gInt.map(c=>mod(c,M));
        // The error is already zero modulo the previous power of p, so
        // replacing the inverse derivative by x / order preserves this lift.
        const delta=powMod(x,order,gMod,M);
        delta[0]=mod(delta[0]-1n,M);
        const scale=inverseMod(order,M);
        const correction=mulMod(x,delta,gMod,M);
        x=reduceMod(Array.from({length:Math.max(x.length,correction.length)},
          (_,i)=>(x[i]??0n)-scale*(correction[i]??0n)),gMod,M);
      }
      this.teich.set(key,this.element(x));
    }
    return this.approximate(this.teich.get(key),precision);
  }

  *digits(x,n,mode="teichmuller") {
    if (n<0 || x.precision<n) throw new PrecisionExhausted();
    x=x instanceof Approximate?x.center:this.element(x);
    for (let j=0;j<n;j++) {
      const d=this.residue(x);
      yield d;
      const lift=this.representative(d,mode,n-j);
      x=x.sub(lift instanceof Approximate?lift.center:lift).div(this.pi);
    }
  }
}

export class ExactElement {
  constructor(field, coefficients) { this.field=field; this.coefficients=coefficients; }
  get zero() { return !this.coefficients.length; }
  get precision() { return INF; }
  get valuation() { return Math.min(INF,...this.coefficients.map((c,i)=>this.field.e*c.valuation+i)); }
  neg() { return this.field.fromCoefficients(negPoly(this.coefficients)); }
  add(b) {
    if (b instanceof Approximate) return b.add(this);
    return this.field.fromCoefficients(addPoly(this.coefficients,this.field.element(b).coefficients));
  }
  sub(b) { return this.add(b instanceof Approximate?b.neg():this.field.element(b).neg()); }
  mul(b) {
    if (b instanceof Approximate) return b.mul(this);
    return this.field.fromCoefficients(mulPoly(this.coefficients,this.field.element(b).coefficients));
  }
  div(b) {
    if (b instanceof Approximate) return b.divideInto(this);
    const k=this.field;
    return this.mul(k.fromCoefficients(invPoly(k.element(b).coefficients,k.E,k.k0(0n),k.k0(1n))));
  }
  eq(b) {
    if (b instanceof Approximate) throw new PrecisionExhausted();
    return this.sub(b).zero;
  }
  pow(n) {
    n=BigInt(n);
    if (n<0n) return this.field.one.div(this).pow(-n);
    let result=this.field.one, base=this;
    while (n) {
      if (n&1n) result=result.mul(base);
      n>>=1n;
      if (n) base=base.mul(base);
    }
    return result;
  }
  toString() {
    return this.coefficients.flatMap((c,i)=>c.coefficients.flatMap((a,j)=>a.zero?[]:[
      `${a}${j?`*alpha^${j}`:""}${i?`*pi_K^${i}`:""}`
    ])).join(" + ") || "0";
  }
}

export class Approximate {
  constructor(center, N) {
    if (!Number.isSafeInteger(N)) throw new TypeError("absolute precision must be a safe integer");
    const {field:k}=center;
    this.field=k; this.precision=N;
    this.center=k.fromCoefficients(center.coefficients.map((c,i)=>{
      const cutoff=Math.ceil((N-i)/k.e);
      return c.coefficients.map(a=>{
        const v=vp(a,k.p);
        if (v>=cutoff) return ZERO;
        const scale=v>=0?new Fraction(k.p**BigInt(v)):new Fraction(1n,k.p**BigInt(-v));
        const u=a.div(scale), m=k.p**BigInt(cutoff-v);
        return new Fraction(mod(u.n*inverseMod(u.d,m),m)).mul(scale);
      });
    }));
  }
  get zero() { return this.center.zero; }
  get valuation() { return Math.min(this.center.valuation,this.precision); }
  get relativePrecision() { return this.precision-this.valuation; }
  _operand(b) {
    if (b instanceof Approximate && b.field===this.field) return b;
    return this.field.element(b);
  }
  neg() { return new Approximate(this.center.neg(),this.precision); }
  add(b) {
    b=this._operand(b);
    return new Approximate(this.center.add(b.center ?? b),Math.min(this.precision,b.precision));
  }
  sub(b) { return this.add(this._operand(b).neg()); }
  mul(b) {
    b=this._operand(b);
    if (b.valuation===INF) return this.field.zero;
    return new Approximate(this.center.mul(b.center ?? b),
      Math.min(this.precision+b.valuation,b.precision+this.valuation));
  }
  div(b) {
    b=this._operand(b);
    if (b instanceof Approximate && b.zero) throw new PrecisionExhausted();
    return new Approximate(this.center.div(b.center ?? b),
      this.valuation-b.valuation+Math.min(this.relativePrecision,b.precision-b.valuation));
  }
  divideInto(a) {
    if (this.zero) throw new PrecisionExhausted();
    a=this.field.element(a);
    return a.zero?a:new Approximate(a.div(this.center),a.valuation-this.valuation+this.relativePrecision);
  }
  toString() { return `${this.zero?"":`${this.center} + `}O(pi_K^${this.precision})`; }
}

export class ProjectivePoint {
  constructor(field,X,Y,precision=INF) {
    const coordinate=x=>{
      if (x instanceof Approximate) {
        field.element(x.center);
        return precision<x.precision?field.approximate(x.center,precision):x;
      }
      return precision===INF?field.element(x):field.approximate(x,precision);
    };
    X=coordinate(X); Y=coordinate(Y);
    const v=Math.min(...[X,Y].filter(x=>!x.zero).map(x=>x.valuation));
    if (v===INF && X.precision===INF && Y.precision===INF) throw new RangeError("invalid projective pair [0:0]");
    if (Math.min(X.precision,Y.precision)<=v) throw new PrecisionExhausted();
    const scale=field.pi.pow(v);
    this.X=X.div(scale); this.Y=Y.div(scale); this.field=field;
  }
  static affine(k,x) { return new ProjectivePoint(k,x,k.one); }
  get precision() { return Math.min(this.X.precision,this.Y.precision); }
  chordalValuation(y) {
    const cross=this.X.mul(y.Y).sub(this.Y.mul(y.X));
    if (cross instanceof Approximate && cross.zero) throw new PrecisionExhausted();
    return cross.valuation;
  }
  rho(y) { return Number(this.field.p)**(-this.chordalValuation(y)/this.field.e); }
  chart() { return this.Y.valuation===0?[0,this.X.div(this.Y)]:[1,this.Y.div(this.X)]; }
}

export class Residue {
  constructor(field,index) { this.field=field; this.index=BigInt(index); }
  get zero() { return this.index===0n; }
  _coerce(c) {
    if (!(c instanceof Residue) || c.field!==this.field) throw new TypeError("different residue fields");
    return c;
  }
  _coefficients() {
    const {p,f_K}=this.field;
    return Array.from({length:f_K},(_,i)=>this.index/p**BigInt(i)%p);
  }
  _reduce(a) {
    const {p,g}=this.field;
    return new Residue(this.field,reduceMod(a,g.map(c=>c.n),p).reduce((n,c,i)=>n+c*p**BigInt(i),0n));
  }
  add(b) { return this._reduce(this._coefficients().map((c,i)=>c+this._coerce(b)._coefficients()[i])); }
  neg() { return this._reduce(this._coefficients().map(c=>-c)); }
  sub(b) { return this.add(b.neg()); }
  mul(b) {
    const {p,g}=this.field;
    return this._reduce(mulMod(this._coefficients(),this._coerce(b)._coefficients(),g.map(c=>c.n),p));
  }
  div(b) {
    this._coerce(b);
    if (b.zero) throw new RangeError("zero divisor");
    const {p,q,g}=this.field;
    return this.mul(this._reduce(powMod(b._coefficients(),q-2n,g.map(c=>c.n),p)));
  }
}
