import {INF,LocalField,PrecisionExhausted,ProjectivePoint,Residue,mod} from "../field.js";
import {PGL2,divmodPoly,polynomialGcd,trim} from "../algebra.js";
import {parseRational} from "../latex-parser.js";
import {Annulus,ClosedDisk,ElementSource,OpenDisk,classIndex,functionalGraph,image,orbit,parsePeriodicStart,
  quadraticCycle,transitionGraph} from "../dynamics.js";
import {computeCertifiedFlow} from "../flow.js";
import {MathEngine} from "./interface.js";

export const LIMITS=Object.freeze({
  prime:97,e:8,f_K:6,residueSize:1024,precision:24,steps:80,degree:24,vertices:250,parameterLevel:12,
});

function integerIn(value,min,max,message) {
  if (!Number.isSafeInteger(value)||value<min||value>max) throw new RangeError(message);
  return value;
}

function makeField({p,e=1,f_K=1,g,E}) {
  p=integerIn(p,2,LIMITS.prime,"PRIME_BUDGET_EXCEEDED");
  integerIn(e,1,LIMITS.e,"RAMIFICATION_BUDGET_EXCEEDED");
  integerIn(f_K,1,LIMITS.f_K,"RESIDUE_DEGREE_BUDGET_EXCEEDED");
  if (BigInt(p)**BigInt(f_K)>BigInt(LIMITS.residueSize)) throw new RangeError("RESIDUE_SIZE_BUDGET_EXCEEDED");
  return new LocalField(p,{e,f_K,g,E});
}

function element(k,source) {
  if (source?.coefficients) return k.fromCoefficients(source.coefficients);
  const value=parseRational(String(source),k,{}, {maxDegree:0,maxExponent:48,maxBytes:256});
  if (value.degree!==0) throw new RangeError("Se esperaba un elemento constante del cuerpo.");
  return (value.P[0]??k.zero).div(value.Q[0]);
}

function pointLabel(point) {
  const [chart,value]=point.chart();
  if (!chart) return String(value);
  return value.zero && value.precision===INF?"∞":`1/(${value})`;
}

function exactPayload(value) {
  return {coefficients:value.coefficients.map(row=>row.coefficients.map(String))};
}

function pointView(point,level,depth,digitMode) {
  const [chart,x]=point.chart();
  const precision=point.precision;
  const digits=[...point.field.digits(x,Math.min(depth,x.precision),digitMode)].map(Number);
  return {chart,digits,precision,label:pointLabel(point),
    classId:precision>=level?Number(classIndex(point,level)):null};
}

function graphView(graph,level,mode,viewIsometry) {
  const {points,images,...data}=graph;
  const sourceSummary=data.edges?points.map(()=>({total:0,witnessed:0})):null;
  for(const edge of data.edges??[]) {
    const counts=sourceSummary[edge.source];
    counts.total++;
    if(edge.scope==="K_CERTIFIED") counts.witnessed++;
  }
  return {...data,sourceSummary,
    edges:data.edges?.map(({source,target,weight,scope,sample})=>({source,target,weight,scope,sample:pointLabel(sample)})),
    imageKinds:images?.map(result=>result.kind),
    points:points.map(point=>{
      const original=viewIsometry.apply(point);
      return {...pointView(point,level,level,mode),originalLabel:pointLabel(original),start:[exactPayload(original.X),exactPayload(original.Y)]};
    }),
  };
}

function makeGamma(k,chart={}) {
  const {mode="identity",center="0",m=0,matrix}=chart;
  if (mode==="matrix") {
    if (!Array.isArray(matrix)||matrix.length!==4) throw new RangeError("invalid projective matrix");
    return new PGL2(k,...matrix.map(x=>element(k,x)));
  }
  if (mode==="inversion") return PGL2.inversion(k);
  if (mode==="zoom"||mode==="invertedZoom") {
    const zoom=PGL2.zoom(k,element(k,center),integerIn(m,-30,30,"CHART_EXPONENT_BUDGET_EXCEEDED"));
    return mode==="zoom"?zoom:PGL2.inversion(k).compose(zoom);
  }
  return new PGL2(k,1n,0n,0n,1n);
}

function formatPoly(poly) {
  const terms=poly.flatMap((c,i)=>c.zero?[]:[i===0?String(c):`(${c})·z${i===1?"":`^${i}`}`]);
  return terms.reverse().join(" + ")||"0";
}

function reduction(f) {
  const k=f.field,zero=new Residue(k,0n),one=new Residue(k,1n);
  const reduce=P=>trim(P.map(c=>new Residue(k,k.residue(c))));
  const P=reduce(f.P),Q=reduce(f.Q),g=polynomialGcd(P,Q,zero,one);
  const show=R=>formatPoly(R.map(c=>k.representative(c.index,"naive")));
  const A=divmodPoly(P,g,zero)[0],B=divmodPoly(Q,g,zero)[0];
  return {numerator:show(A),denominator:show(B),gcd:show(g),
    degree:Math.max(A.length,B.length)-1,infinityHole:Math.max(P.length,Q.length)-1<f.degree};
}

function describe(f) {
  return {degree:f.degree,resultant:String(f.resultant),resultantValuation:f.resultantValuation,
    reduction:reduction(f),numerator:formatPoly(f.P),denominator:formatPoly(f.Q),warnings:f.warnings,good:f.goodReduction};
}

function experiment(payload) {
  const {field,expression,parameters,chart,start="0",startProjective=null,domain=null,digitMode="teichmuller",flow=null}=payload;
  const level=integerIn(payload.level,1,8,"LEVEL_BUDGET_EXCEEDED");
  const precision=integerIn(payload.precision,1,LIMITS.precision,"PRECISION_BUDGET_EXCEEDED");
  const steps=integerIn(payload.steps,0,LIMITS.steps,"ORBIT_STEP_BUDGET_EXCEEDED");
  const k=makeField(field), gamma=makeGamma(k,chart);
  const f=parseRational(expression,k,parameters,{maxDegree:LIMITS.degree}), view=f.conjugate(gamma);
  const depth=Math.max(level,Math.min(10,precision));
  const source=start.trim(), periodic=startProjective?null:parsePeriodicStart(source,k.q);
  const point=periodic?new ElementSource(k,periodic.v,{...periodic,mode:digitMode}):
    startProjective?new ProjectivePoint(k,...startProjective.map(x=>element(k,x))):
      source==="inf" || source==="∞"?new ProjectivePoint(k,1n,0n):ProjectivePoint.affine(k,element(k,source));
  let itinerary;
  try {
    const result=orbit(view,periodic?point:gamma.apply(point),steps,
      {outputPrecision:Math.max(precision,level),startChart:periodic?gamma:null});
    itinerary={...result,points:result.points.map(x=>pointView(x,level,depth,digitMode))};
  } catch (error) {
    if (!(error instanceof PrecisionExhausted)) throw error;
    itinerary={points:[],losses:[],error:error.message};
  }
  let graph=null,graphError=null;
  try {
    const result=view.goodReduction?functionalGraph(view,level,LIMITS.vertices):transitionGraph(view,level,{maxVertices:LIMITS.vertices});
    graph=graphView(result,level,digitMode,gamma.inverse());
  } catch (error) {
    if (!error.message.startsWith("GRAPH_")) throw error;
    graphError=error.message;
  }
  let domainResult=null;
  if (domain) {
    const a=element(k,domain.center);
    const m=integerIn(domain.m,-30,30,"DOMAIN_RADIUS_BUDGET_EXCEEDED");
    const input=domain.kind==="annulus"?new Annulus(a,m,integerIn(domain.outer,-30,30,"DOMAIN_RADIUS_BUDGET_EXCEEDED")):
      domain.kind==="open"?new OpenDisk(a,m):new ClosedDisk(a,m);
    const result=image(view,input);
    const output=result.domain;
    domainResult={kind:result.kind,degree:result.degree,scope:result.scope,
      center:output?.point?pointLabel(output.point):String(output?.center??""),
      m:output?.m,inner:output?.inner?.toString(),outer:output?.outer?.toString(),
      poleValuations:result.poleValuations?.map(String)};
  }
  const flowResult=flow?computeCertifiedFlow(view,{
    steps,level,precision,digitMode,density:flow.density??"high",
  }):null;
  return {field:{p:k.p,e:k.e,f_K:k.f_K,q:k.q},original:describe(f),view:describe(view),
    graph,graphError,itinerary,domain:domainResult,flow:flowResult,gamma:[gamma.a,gamma.b,gamma.c,gamma.d].map(String)};
}

export class BigIntEngine extends MathEngine {
  constructor() { super(); this.cycles=new Map(); }
  execute(operation,payload) {
    if (operation==="experiment") return experiment(payload);
    if (operation!=="quadratic") return super.execute(operation,payload);
    const k=makeField({p:payload.p});
    const level=integerIn(payload.level,1,LIMITS.parameterLevel,"LEVEL_BUDGET_EXCEEDED");
    const m=k.p**BigInt(level), c=BigInt(payload.c);
    const classify=value=>{
      const key=`${k.p}:${level}:${value}`;
      if (!this.cycles.has(key)) {
        if (this.cycles.size>=128) this.cycles.delete(this.cycles.keys().next().value);
        try { this.cycles.set(key,quadraticCycle(k.p,level,value,{maxSteps:12000})); }
        catch(error) {
          if (error.message!=="CYCLE_BUDGET_EXCEEDED") throw error;
          this.cycles.set(key,{error:error.message});
        }
      }
      return {c:value,...this.cycles.get(key)};
    };
    const selectedResidue=mod(c,m);
    const candidates=new Set([0n,selectedResidue]);
    const count=Math.min(48,Number(m<48n?m:48n));
    for (let i=0;i<count;i++) candidates.add(BigInt(i)*m/BigInt(count));
    return {modulus:m,selected:classify(c),selectedResidue,samples:[...candidates].map(classify)};
  }
}
