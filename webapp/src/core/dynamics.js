import {Approximate, Fraction, INF, PrecisionExhausted, ProjectivePoint, Residue, mod} from "./field.js";
import {PGL2, RationalMap, addPoly, compose, derivative, divmodPoly, evaluate, homogeneousCompose,
  mulPoly, negPoly, padded, polynomialGcd, scalePoly, trim} from "./algebra.js";

export const GEOMETRIC="GEOMETRIC_CP";
export const K_CERTIFIED="K_CERTIFIED";

export class PrecisionBudgetExceeded extends Error {
  constructor() { super("PRECISION_BUDGET_EXCEEDED"); this.code=this.message; }
}
export class UnsupportedDomain extends Error {}

export class ElementSource {
  constructor(field,v,{digit=null,prefix=[],period=[],mode="teichmuller",budget=null}={}) {
    if (!Number.isSafeInteger(v) || (budget!==null && (!Number.isSafeInteger(budget) || budget<0)))
      throw new RangeError("invalid valuation bound or digit budget");
    if (digit!==null && (typeof digit!=="function" || prefix.length || period.length))
      throw new TypeError("choose a total digit rule or a prefix and period");
    Object.assign(this,{field,v,rule:digit,prefix:[...prefix],period:[...period],mode,budget,cache:new Map()});
  }
  digit(j) {
    if (!Number.isSafeInteger(j)) throw new TypeError("digit index must be an integer");
    const i=j-this.v;
    if (i<0) return 0n;
    if (this.budget!==null && i>=this.budget) throw new PrecisionBudgetExceeded();
    if (!this.cache.has(i)) {
      const value=BigInt(this.rule?this.rule(j):this.prefix[i]??this.period[(i-this.prefix.length)%this.period.length]??0n);
      if (value<0n || value>=this.field.q) throw new RangeError("invalid residue digit");
      this.cache.set(i,value);
    }
    return this.cache.get(i);
  }
  exact() {
    if (this.rule) throw new TypeError("a digit callback provides certified approximations");
    const {field:k,prefix,period}=this;
    const sum=indices=>indices.reduceRight((a,d)=>a.mul(k.pi).add(k.representative(d,this.mode)),k.zero);
    let x=sum(prefix);
    if (period.length) x=x.add(k.pi.pow(prefix.length).mul(sum(period)).div(k.one.sub(k.pi.pow(period.length))));
    return k.pi.pow(this.v).mul(x);
  }
  approximate(N) {
    if (this.budget!==null && N-this.v>this.budget) throw new PrecisionBudgetExceeded();
    const k=this.field;
    let result=k.zero;
    for (let j=this.v;j<N;j++) {
      const r=k.representative(this.digit(j),this.mode,N-j);
      result=result.add((r.center??r).mul(k.pi.pow(j)));
    }
    return k.approximate(result,N);
  }
}

export function parsePeriodicStart(source,q) {
  if (!source.startsWith("periodic:")) return null;
  const match=source.length<=256 && /^periodic:([+-]?\d+):([\d,]*):([\d,]*)$/.exec(source);
  if (!match || Math.abs(Number(match[1]))>30 || (!match[2] && !match[3]))
    throw new RangeError("Usa periodic:v:prefijo:período, con v entre −30 y 30 y dígitos separados por comas.");
  const digits=list=>list?list.split(",").map(d=>{
    if (!d || BigInt(d)>=q) throw new RangeError("Cada dígito debe ser un índice entre 0 y q−1.");
    return BigInt(d);
  }):[];
  return {v:Number(match[1]),prefix:digits(match[2]),period:digits(match[3])};
}

export function orbit(f,start,steps,{outputPrecision=null,startChart=null}={}) {
  if (!f.exact || !Number.isSafeInteger(steps) || steps<0 ||
      (outputPrecision!==null && (!Number.isSafeInteger(outputPrecision)||outputPrecision<1)))
    throw new RangeError("an exact map, nonnegative length and positive precision are required");
  function run(point) {
    if (startChart) point=startChart.apply(point);
    const points=[point], losses=[];
    for (let i=0;i<steps;i++) {
      const [X,Y]=f.rawValue(point), v=Math.min(X.valuation,Y.valuation);
      point=new ProjectivePoint(f.field,X,Y);
      if (v<0 || v>f.resultantValuation) throw new Error("resultant bound violated");
      points.push(point); losses.push(v);
    }
    return {points,losses,resultantBound:f.resultantValuation,inputPrecision:points[0].precision};
  }
  if (!(start instanceof ElementSource)) {
    let point=start instanceof ProjectivePoint?start:ProjectivePoint.affine(f.field,start);
    if (outputPrecision!==null) {
      const N=outputPrecision+steps*f.resultantValuation;
      if (point.precision>N) point=new ProjectivePoint(f.field,point.X,point.Y,N);
    }
    const result=run(point);
    if (outputPrecision!==null && result.points.at(-1).precision<outputPrecision) throw new PrecisionExhausted();
    return result;
  }
  if (outputPrecision===null) return run(ProjectivePoint.affine(f.field,start.exact()));
  const target=outputPrecision+2*Math.min(0,start.v);
  // A normalized projective matrix can consume up to v(det) extra digits.
  const ceiling=outputPrecision+steps*f.resultantValuation+(startChart?.determinant.valuation??0);
  const available=start.budget===null?INF:start.v+start.budget;
  let N=start.v<0?Math.max(target,start.v+1):target;
  while (N<=Math.min(ceiling,available)) {
    let missing;
    try {
      const x=start.approximate(N);
      const point=x.valuation<0&&!x.zero?new ProjectivePoint(f.field,1n,f.field.one.div(x)):ProjectivePoint.affine(f.field,x);
      const result=run(point);
      missing=outputPrecision-result.points.at(-1).precision;
      if (missing<=0) return result;
    } catch (error) {
      if (!(error instanceof PrecisionExhausted)) throw error;
      missing=Math.max(1,N-target);
    }
    const next=Math.min(N+Math.max(1,missing),ceiling,available);
    if (next<=N) break;
    N=next;
  }
  throw new PrecisionBudgetExceeded();
}

export class DomainObject {}
export class Point extends DomainObject {
  constructor(point) { super(); this.point=point; }
}
export class ClosedDisk extends DomainObject {
  constructor(center,m) {
    super();
    if (!Number.isSafeInteger(m)) throw new RangeError("closed disc requires an integral radius exponent");
    Object.assign(this,{center,m});
  }
}
export class OpenDisk extends ClosedDisk {}
export class Annulus extends DomainObject {
  constructor(center,inner,outer) {
    super();
    inner=new Fraction(inner); outer=new Fraction(outer);
    if (inner.cmp(outer)<=0) throw new RangeError("annulus radii must satisfy 0 < r_inner < r_outer");
    Object.assign(this,{center,inner,outer});
  }
}

const gauss=poly=>poly.reduce((v,c)=>Math.min(v,c.valuation),INF);
const wdeg=poly=>{
  const v=gauss(poly);
  return poly.findLastIndex(c=>c.valuation===v);
};
const localPolys=(f,a,scale)=>[f.P,f.Q].map(poly=>compose(poly,[f.field.element(a),scale]));

export function newtonValuations(poly) {
  const hull=[];
  for (const [i,c] of poly.entries()) {
    if (c.zero) continue;
    const v=c.valuation;
    while (hull.length>=2) {
      const [[a,u],[b,w]]=hull.slice(-2);
      if (BigInt(w-u)*BigInt(i-b)<BigInt(v-w)*BigInt(b-a)) break;
      hull.pop();
    }
    hull.push([i,v]);
  }
  if (!hull.length) throw new RangeError("Newton polygon of zero polynomial");
  const roots=Array(hull[0][0]).fill(INF);
  for (let h=1;h<hull.length;h++) {
    const [[i,v],[j,w]]=hull.slice(h-1,h+1);
    roots.push(...Array(j-i).fill(new Fraction(v-w,j-i)));
  }
  return roots;
}

function normalizeImage(k,P,Q) {
  const qv=gauss(Q), i=Q.findIndex(c=>c.valuation===qv);
  const center=(P[i]??k.zero).div(Q[i]);
  const R=addPoly(P,negPoly(scalePoly(Q,center))), sv=gauss(R)-qv;
  const reduce=poly=>trim(poly.map(c=>new Residue(k,k.residue(c))));
  const S=reduce(scalePoly(R,k.pi.pow(-sv-qv))), T=reduce(scalePoly(Q,k.pi.pow(-qv)));
  const zero=new Residue(k,0n), G=polynomialGcd(S,T,zero,new Residue(k,1n));
  return {U:divmodPoly(S,G,zero)[0],V:divmodPoly(T,G,zero)[0],G,sigma:PGL2.zoom(k,center,sv),center,sv};
}

export function diskImage(f,disk) {
  if (!f.exact) throw new TypeError("domain images require exact coefficients");
  const k=f.field;
  if (!f.degree) return {kind:"POINT",domain:new Point(f.apply(ProjectivePoint.affine(k,disk.center))),degree:0,scope:K_CERTIFIED};
  const [P,Q]=localPolys(f,disk.center,k.pi.pow(disk.m));
  const closed=!(disk instanceof OpenDisk);
  const poles=newtonValuations(Q).filter(v=>v===INF || v.cmp(new Fraction(0))>=Number(!closed))
    .map(v=>v===INF?INF:v.add(new Fraction(disk.m)));
  const {U,V,G,sigma,center,sv}=normalizeImage(k,P,Q);
  const common={sigma,poleValuations:poles,scope:GEOMETRIC,holes:G};
  if (closed && !poles.length) {
    const value=(P[0]??k.zero).div(Q[0]), M=addPoly(P,negPoly(scalePoly(Q,value)));
    return {...common,kind:"DISK",domain:new ClosedDisk(value,gauss(M)-gauss(Q)),degree:wdeg(M),d_W:wdeg(M)};
  }
  if (closed) {
    const res=U.length>V.length?null:U.length===V.length?U.at(-1).div(V.at(-1)):new Residue(k,0n);
    const fiber=res?addPoly(U,negPoly(scalePoly(V,res))):V;
    if (G.length>1 || fiber.length>1) return {...common,kind:"ALL_P1",domain:null,degree:null};
    if (!res) throw new Error("an omitted infinity direction contradicts poles in the disc");
    const missing=center.add(k.pi.pow(sv).mul(k.representative(res.index,"naive")));
    return {...common,kind:"COMPLEMENT_OF_DISK",domain:new OpenDisk(missing,sv),degree:Math.max(U.length,V.length)-1};
  }
  if (G[0].zero) return {...common,kind:"ALL_P1",domain:null,degree:null};
  if (V[0].zero) return {...common,kind:"COMPLEMENT_OF_CLOSED_DISK",domain:new ClosedDisk(center,sv),degree:V.findIndex(c=>!c.zero)};
  const w=U[0].div(V[0]), fiber=addPoly(U,negPoly(scalePoly(V,w)));
  return {...common,kind:"OPEN_DISK",domain:new OpenDisk((P[0]??k.zero).div(Q[0]),sv),
    degree:fiber.findIndex(c=>!c.zero)};
}

function dominant(poly,outer,inner) {
  const value=(i,r)=>new Fraction(poly[i].valuation).add(new Fraction(i).mul(r));
  const indices=poly.flatMap((c,i)=>c.zero?[]:[i]);
  const middle=outer.add(inner).div(new Fraction(2));
  const best=indices.reduce((a,b)=>value(a,middle).cmp(value(b,middle))<=0?a:b);
  if (indices.some(i=>[outer,inner].some(r=>value(best,r).cmp(value(i,r))>0))) throw new UnsupportedDomain("ANNULUS_NEWTON_BREAK");
  return best;
}

export function annulusImage(f,domain) {
  if (!f.exact) throw new TypeError("domain images require exact coefficients");
  const k=f.field;
  if (!f.degree) return {kind:"POINT",domain:new Point(f.apply(ProjectivePoint.affine(k,domain.center))),degree:0,scope:K_CERTIFIED};
  let [P,Q]=localPolys(f,domain.center,k.one), center=k.zero;
  const {inner,outer}=domain,j=dominant(Q,outer,inner);
  for (;;) {
    const i=dominant(P,outer,inner),c=P[i].div(Q[j]),exponent=i-j;
    if (exponent) {
      const radii=[outer,inner].map(r=>r.mul(new Fraction(exponent)).add(new Fraction(c.valuation))).sort((a,b)=>a.cmp(b));
      return {kind:"ANNULUS",domain:new Annulus(center,radii[1],radii[0]),degree:Math.abs(exponent),
        orientation:Math.sign(exponent),scope:GEOMETRIC};
    }
    center=center.add(c);
    P=addPoly(P,negPoly(scalePoly(Q,c)));
  }
}

export function image(f,domain) {
  if (domain instanceof Point) return {kind:"POINT",domain:new Point(f.apply(domain.point)),degree:1,scope:K_CERTIFIED};
  if (domain instanceof ClosedDisk) return diskImage(f,domain);
  if (domain instanceof Annulus) return annulusImage(f,domain);
  throw new UnsupportedDomain("unknown domain");
}

export function hensel(poly,a,precision) {
  const k=a.field;
  poly=trim(poly.map(c=>k.element(c)));
  if (a.valuation<0 || gauss(poly)<0) throw new RangeError("Hensel requires an integral polynomial and seed");
  const gprime=derivative(poly), v=evaluate(gprime,a).valuation;
  let error=evaluate(poly,a).valuation;
  if (v===INF || error<=2*v) return null;
  const errorExponent=error-v;
  while (error-v<precision) {
    a=a.sub(evaluate(poly,a).div(evaluate(gprime,a)));
    a=k.approximate(a,precision).center;
    error=evaluate(poly,a).valuation;
  }
  return {root:k.approximate(a,precision),uniquenessRadiusExponent:v,errorExponent};
}

export function imageWitness(f,disk,target,seed,precision=12) {
  const k=f.field,scale=k.pi.pow(disk.m),[P,Q]=localPolys(f,disk.center,scale);
  let poly=addPoly(scalePoly(P,target.Y),negPoly(scalePoly(Q,target.X)));
  if (!poly.length) return null;
  poly=scalePoly(poly,k.pi.pow(-gauss(poly)));
  const t=k.element(seed).sub(disk.center).div(scale);
  if (t.valuation<Number(disk instanceof OpenDisk)) return null;
  const witness=hensel(poly,t,Math.max(1,precision-disk.m));
  return witness?{root:k.element(disk.center).add(scale.mul(witness.root)),
    uniquenessRadiusExponent:disk.m+witness.uniquenessRadiusExponent,errorExponent:disk.m+witness.errorExponent}:null;
}

function localDerivative(f,point,target) {
  const [i,x]=point.chart(), [j]=target.chart();
  let [P,Q]=[f.P,f.Q];
  if (i) [P,Q]=[P,Q].map(poly=>padded(poly,f.degree,f.field).reverse());
  if (j) [P,Q]=[Q,P];
  const u=evaluate(P,x), v=evaluate(Q,x);
  return evaluate(derivative(P),x).mul(v).sub(u.mul(evaluate(derivative(Q),x))).div(v.mul(v));
}

export function multiplier(f,point,period) {
  if (!f.exact || !Number.isSafeInteger(period) || period<1) throw new TypeError("expected exact map and positive period");
  const start=point;
  let result=f.field.one;
  for (let i=0;i<period;i++) {
    const target=f.apply(point);
    result=result.mul(localDerivative(f,point,target));
    point=target;
  }
  if (point.chordalValuation(start)!==INF) throw new RangeError("period does not close");
  return result;
}

export function cycleHensel(f,point,period,precision) {
  if (!f.exact || !Number.isSafeInteger(period) || period<1) throw new TypeError("expected exact map and positive period");
  const k=f.field,[i,a]=point.chart();
  let X=[k.zero,k.one],Y=[k.one];
  if (i) [X,Y]=[Y,X];
  for (let j=0;j<period;j++) {
    [X,Y]=[f.P,f.Q].map(poly=>homogeneousCompose(poly,f.degree,X,Y,k));
    const scale=k.pi.pow(-Math.min(gauss(X),gauss(Y)));
    [X,Y]=[X,Y].map(poly=>scalePoly(poly,scale));
  }
  if (i) [X,Y]=[Y,X];
  if (evaluate(Y,a).valuation!==0) return null;
  const poly=addPoly(X,negPoly(mulPoly([k.zero,k.one],Y)));
  return poly.length?hensel(poly,a,precision):null;
}

export function projectiveClasses(k,level,maxVertices=10000) {
  if (!Number.isSafeInteger(level)||level<1||level>64||
      (k.q+1n)*k.q**BigInt(level-1)>BigInt(maxVertices)) throw new RangeError("GRAPH_VERTEX_BUDGET_EXCEEDED");
  const reps=Array.from({length:Number(k.q)},(_,d)=>k.representative(BigInt(d),"naive"));
  let values=[k.zero], exterior=values;
  for (let i=0;i<level;i++) {
    const scale=k.pi.pow(i);
    values=reps.flatMap(r=>{
      const digit=r.mul(scale);
      return values.map(a=>a.add(digit));
    });
    if (i===level-2) exterior=values;
  }
  return values.map(a=>ProjectivePoint.affine(k,a)).concat(exterior.map(a=>new ProjectivePoint(k,1n,k.pi.mul(a))));
}

export function classIndex(point,level) {
  const [chart,x]=point.chart(),q=point.field.q;
  let index=0n,scale=1n;
  for (const digit of point.field.digits(x,level,"naive")) {
    index+=digit*scale;
    scale*=q;
  }
  return chart?scale+index/q:index;
}

export function decompose(successors) {
  const incoming=Array.from(successors,()=>[]);
  successors.forEach((j,i)=>incoming[j].push(i));
  const counts=incoming.map(a=>a.length), order=[];
  counts.forEach((count,i)=>{if (!count) order.push(i);});
  for (let head=0;head<order.length;head++) {
    const j=successors[order[head]];
    if (!--counts[j]) order.push(j);
  }
  const cycles=[], depths=counts.map(()=>0), components=counts.map(()=>-1);
  for (let i=0;i<counts.length;i++) {
    if (!counts[i] || components[i]>=0) continue;
    const cycle=[];
    for (let j=i;components[j]<0;j=successors[j]) {
      cycle.push(j);
      components[j]=cycles.length;
    }
    cycles.push(cycle);
  }
  for (let i=order.length-1;i>=0;i--) {
    const v=order[i],j=successors[v];
    depths[v]=depths[j]+1; components[v]=components[j];
  }
  return {cycles,depths,components,incoming};
}

export function functionalGraph(f,level,maxVertices=10000) {
  if (!f.goodReduction) throw new RangeError("functional graph requires good reduction");
  const points=projectiveClasses(f.field,level,maxVertices);
  const successors=points.map(x=>Number(classIndex(f.apply(x),level)));
  const structure=decompose(successors), componentHeights=structure.cycles.map(()=>0);
  structure.components.forEach((component,i)=>{
    componentHeights[component]=Math.max(componentHeights[component],structure.depths[i]);
  });
  const k=f.field;
  const cycleMultipliers=structure.cycles.map(cycle=>cycle.reduce((lambda,i)=>{
    const x=points[i], derivative=localDerivative(f,x,f.apply(x));
    return lambda.mul(new Residue(k,k.residue(derivative)));
  },new Residue(k,1n)).index);
  return {points,successors,...structure,componentHeights,cycleMultipliers};
}

function intersectionSample(k,point,level,result) {
  const {kind,domain}=result;
  if (kind==="ALL_P1") return point;
  if (kind==="POINT") return point.chordalValuation(domain.point)>=level?domain.point:null;
  const a=k.element(domain.center),m=domain.m,c=ProjectivePoint.affine(k,a),[index,value]=point.chart();
  if (kind==="DISK") {
    if (!index) {
      const distance=value.sub(a).valuation;
      return distance<Math.min(level,m)?null:distance>=m?point:c;
    }
    if (a.valuation>=m) {
      if (value.valuation<=-m) return point;
      return level<=-m && value.valuation>=level?new ProjectivePoint(k,1n,k.pi.pow(level)):null;
    }
    if (a.valuation>=0) return null;
    const shift=m-2*a.valuation,distance=value.sub(k.one.div(a)).valuation;
    return distance<Math.min(level,shift)?null:distance>=shift?point:c;
  }
  if (kind!=="COMPLEMENT_OF_DISK") throw new UnsupportedDomain(kind);
  if (point.Y.zero || point.X.div(point.Y).sub(a).valuation<=m) return point;
  if (!index) return level<=m?ProjectivePoint.affine(k,value.add(k.pi.pow(level))):null;
  if (value.valuation>=level) return new ProjectivePoint(k,1n,0n);
  const radius=level-2*value.valuation;
  return radius<=m?ProjectivePoint.affine(k,point.X.div(point.Y).add(k.pi.pow(radius))):null;
}

export function transitionGraph(f,level,{maxVertices=250,maxEdges=20000}={}) {
  const k=f.field,points=projectiveClasses(k,level,maxVertices),edges=[],images=[];
  for (const [source,point] of points.entries()) {
    const [chart,a]=point.chart();
    const local=chart && f.degree?new RationalMap(k,...[f.P,f.Q].map(poly=>padded(poly,f.degree,k).reverse())):f;
    const disk=new ClosedDisk(a,level),result=diskImage(local,disk);
    images.push(result);
    const [P,Q]=localPolys(local,a,k.pi.pow(level));
    for (const [target,pt] of points.entries()) {
      const sample=intersectionSample(k,pt,level,result);
      if (!sample) continue;
      const equation=addPoly(scalePoly(P,sample.Y),negPoly(scalePoly(Q,sample.X)));
      const weight=equation.length?wdeg(equation):0;
      let witness=equation.length?imageWitness(local,disk,sample,a):null;
      const exactSeed=equation.length && evaluate(equation,k.zero).zero;
      if (witness && chart) witness={...witness,root:PGL2.inversion(k).apply(ProjectivePoint.affine(k,witness.root))};
      edges.push({source,target,weight,scope:witness||exactSeed||!equation.length?K_CERTIFIED:GEOMETRIC,sample,witness});
      if (edges.length>maxEdges) throw new RangeError("GRAPH_EDGE_BUDGET_EXCEEDED");
    }
  }
  return {points,edges,images};
}

export function quadraticCycle(p,level,c,{maxSteps=250000}={}) {
  const m=p**BigInt(level), next=z=>mod(z*z+c,m);
  let power=1,period=1,tortoise=0n,hare=next(0n),cost=1;
  const step=z=>{
    if (++cost>maxSteps) throw new RangeError("CYCLE_BUDGET_EXCEEDED");
    return next(z);
  };
  while (tortoise!==hare) {
    if (period===power) { tortoise=hare; power*=2; period=0; }
    hare=step(hare); period++;
  }
  let tail=0;
  tortoise=0n; hare=0n;
  for (let i=0;i<period;i++) hare=step(hare);
  while (tortoise!==hare) { tortoise=step(tortoise); hare=step(hare); tail++; }
  // Modulo p^(2*level+1), a zero residue gives only a valuation lower
  // bound. If it is the derivative, the strict Hensel inequality remains
  // uncertified. Otherwise the bound suffices whenever 2*v <= 2*level.
  const a=tortoise, precision=2*level+1, testModulus=p**BigInt(precision);
  let z=a,lambda=1n;
  for (let i=0;i<period;i++) {
    lambda=mod(lambda*2n*z,testModulus);
    z=mod(z*z+c,testModulus);
  }
  const valuation=x=>{
    if (!x) return precision;
    let v=0;
    while (x%p===0n) { x/=p; v++; }
    return v;
  };
  const derivativeV=valuation(mod(lambda-1n,testModulus));
  const errorV=valuation(mod(z-a,testModulus));
  return {period,tail,representative:a,multiplier:lambda%m,
    hensel:errorV<=2*derivativeV?"HENSEL_NOT_CERTIFIED":errorV-derivativeV>=level?
      "HENSEL_CERTIFIED":"HENSEL_NEARBY"};
}
