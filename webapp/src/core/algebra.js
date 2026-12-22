import {Approximate, INF, PrecisionExhausted, ProjectivePoint, addPoly, divmodPoly,
  mulPoly, negPoly, scalePoly, trim} from "./field.js";

export const POSSIBLE_CANCELLATION = "POSSIBLE_CANCELLATION_AT_PRECISION_N";

export function polynomialGcd(a,b,zero,one) {
  while (b.length) [a,b]=[b,divmodPoly(a,b,zero)[1]];
  return a.length?scalePoly(a,one.div(a.at(-1))):[];
}

export function evaluate(poly,x) {
  let value=x.field.zero;
  for (let i=poly.length-1;i>=0;i--) value=value.mul(x).add(poly[i]);
  return value;
}

export function derivative(poly) {
  return trim(poly.slice(1).map((c,i)=>c.mul(BigInt(i+1))));
}

export function compose(poly,x) {
  let value=[];
  for (let i=poly.length-1;i>=0;i--) value=addPoly(mulPoly(value,x),[poly[i]]);
  return value;
}

export function homogeneousValue(poly,degree,X,Y) {
  let value=X.field.zero, power=X.field.one;
  for (let i=degree;i>=0;i--) {
    value=value.mul(X);
    if (i<poly.length) value=value.add(poly[i].mul(power));
    if (i) power=power.mul(Y);
  }
  return value;
}

export function homogeneousCompose(poly,degree,X,Y,k) {
  let value=[], power=[k.one];
  for (let i=degree;i>=0;i--) {
    value=mulPoly(value,X);
    if (i<poly.length) value=addPoly(value,scalePoly(power,poly[i]));
    if (i) power=mulPoly(power,Y);
  }
  return value;
}

export function homogeneousResultant(P,Q,d,k) {
  const rows=[];
  for (const poly of [P,Q]) {
    const descending=Array.from({length:d+1},(_,i)=>poly[d-i]??k.zero);
    for (let i=0;i<d;i++) rows.push([...Array(i).fill(k.zero),...descending,...Array(d-1-i).fill(k.zero)]);
  }
  let determinant=k.one;
  for (let j=0;j<rows.length;j++) {
    let pivot=j;
    while (pivot<rows.length && rows[pivot][j].zero) pivot++;
    if (pivot===rows.length) return k.zero;
    if (pivot!==j) {
      [rows[j],rows[pivot]]=[rows[pivot],rows[j]];
      determinant=determinant.neg();
    }
    const diagonal=rows[j][j];
    determinant=determinant.mul(diagonal);
    for (let i=j+1;i<rows.length;i++) {
      if (rows[i][j].zero) continue;
      const factor=rows[i][j].div(diagonal);
      for (let l=j+1;l<rows.length;l++) rows[i][l]=rows[i][l].sub(factor.mul(rows[j][l]));
    }
  }
  return determinant;
}

export class PGL2 {
  constructor(k,a,b,c,d) {
    const entries=[a,b,c,d].map(x=>k.element(x));
    [a,b,c,d]=entries;
    if (a.mul(d).eq(b.mul(c))) throw new RangeError("singular projective matrix");
    const scale=k.pi.pow(Math.min(...entries.map(x=>x.valuation)));
    [this.a,this.b,this.c,this.d]=entries.map(x=>x.div(scale));
    this.field=k;
  }
  get determinant() { return this.a.mul(this.d).sub(this.b.mul(this.c)); }
  static zoom(k,a,m) { return new PGL2(k,1n,k.element(a).neg(),0n,k.pi.pow(m)); }
  static inversion(k) { return new PGL2(k,0n,1n,1n,0n); }
  inverse() { return new PGL2(this.field,this.d,this.b.neg(),this.c.neg(),this.a); }
  compose(M) {
    const {a,b,c,d,field}=this;
    return new PGL2(field,a.mul(M.a).add(b.mul(M.c)),a.mul(M.b).add(b.mul(M.d)),
      c.mul(M.a).add(d.mul(M.c)),c.mul(M.b).add(d.mul(M.d)));
  }
  apply(point) {
    const {X,Y}=point;
    return new ProjectivePoint(this.field,this.a.mul(X).add(this.b.mul(Y)),this.c.mul(X).add(this.d.mul(Y)));
  }
}

export class RationalMap {
  constructor(k,P,Q=[k.one]) {
    this.field=k; this.warnings=[]; this.status="CERTIFIED";
    const coefficients=poly=>{
      const values=poly.map(c=>{
        if (!(c instanceof Approximate)) return k.element(c);
        k.element(c.center);
        return c;
      });
      let end=values.length;
      while (end && values[end-1].precision===INF && values[end-1].zero) end--;
      return values.slice(0,end);
    };
    P=coefficients(P); Q=coefficients(Q);
    if (!Q.length && P.length>1) throw new RangeError("zero denominator polynomial");
    if (!Q.length && !P.length) throw new RangeError("zero homogeneous lift");
    this.exact=!P.concat(Q).some(c=>c instanceof Approximate);
    if (this.exact) {
      const before=Math.max(P.length,Q.length), divisor=polynomialGcd(P,Q,k.zero,k.one);
      P=divmodPoly(P,divisor,k.zero)[0]; Q=divmodPoly(Q,divisor,k.zero)[0];
      if (Math.max(P.length,Q.length)<before) this.warnings.push("DEGREE_DROPPED_BY_GCD");
    }
    this.degree=Math.max(P.length,Q.length)-1;
    const all=P.concat(Q), v=Math.min(...all.filter(c=>!c.zero).map(c=>c.valuation));
    const N=Math.min(...all.map(c=>c.precision))-v;
    if (v===INF || N<=0) throw new PrecisionExhausted();
    const factor=k.pi.pow(v);
    this.P=P.map(c=>c.div(factor)); this.Q=Q.map(c=>c.div(factor));
    const centers=poly=>trim(poly.map(c=>c.center??c));
    const res=homogeneousResultant(centers(this.P),centers(this.Q),this.degree,k);
    this.resultant=this.exact?res:k.approximate(res,N);
    this.resultantValuation=this.resultant.valuation;
    if (!this.exact && (res.valuation>=N || !centers(this.Q).length)) {
      this.status=POSSIBLE_CANCELLATION;
      this.warnings.push(this.status);
    } else if (this.degree<=1) this.warnings.push(this.degree?"MOBIUS":"CONSTANT");
    if (this.status==="CERTIFIED" && this.resultantValuation>0) this.warnings.push("BAD_REDUCTION");
  }
  toExpression() {
    if (!this.exact || !this.Q.length) throw new RangeError("serialization requires a finite rational expression");
    const show=poly=>poly.flatMap((c,i)=>c.zero?[]:[`(${c})*z^${i}`]).join("+")||"0";
    return `(${show(this.P)})/(${show(this.Q)})`;
  }
  get goodReduction() { return this.status==="CERTIFIED"?this.resultantValuation===0:null; }
  rawValue(point) {
    if (this.status!=="CERTIFIED") throw new PrecisionExhausted();
    return [this.P,this.Q].map(poly=>homogeneousValue(poly,this.degree,point.X,point.Y));
  }
  apply(point) { return new ProjectivePoint(this.field,...this.rawValue(point)); }
  rawConjugate(M) {
    if (!this.exact) throw new TypeError("conjugation requires exact coefficients");
    this.field.element(M.a);
    const X=[M.b.neg(),M.d], Y=[M.a,M.c.neg()];
    const [U,V]=[this.P,this.Q].map(poly=>homogeneousCompose(poly,this.degree,X,Y,this.field));
    return [addPoly(scalePoly(U,M.a),scalePoly(V,M.b)),addPoly(scalePoly(U,M.c),scalePoly(V,M.d))];
  }
  conjugate(M) { return new RationalMap(this.field,...this.rawConjugate(M)); }
}

export function padded(poly,degree,k) {
  return [...poly,...Array(degree+1-poly.length).fill(k.zero)];
}

export {addPoly, divmodPoly, mulPoly, negPoly, scalePoly, trim};
