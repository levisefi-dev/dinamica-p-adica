import {RationalMap,addPoly,mulPoly,negPoly,trim} from "./algebra.js";

const symbols=new Set(["z","p","a","b","c","alpha","alpha_0","pi_K"]);
const commands=new Map([
  ["\\frac","frac"],["\\cdot","*"],["\\times","*"],["\\left",""],["\\right",""],
  ["\\pi_K","pi_K"],["\\pi_{K}","pi_K"],["\\pi","pi"],
  ["\\alpha","alpha"],["\\alpha_0","alpha"],["\\alpha_{0}","alpha"],
]);
const integer=/^\d+$/;
const strength=new Map([["+",10],["-",10],["*",20],["/",20],["^",30]]);
const valid=new Set([...symbols,"frac","(",")","{","}",...strength.keys()]);

export class ParseError extends Error {}

function bytes(s) {
  let n=0;
  for (const c of s) {
    const code=c.codePointAt(0);
    n+=code<128?1:code<2048?2:code<65536?3:4;
  }
  return n;
}

/** Sums < products and juxtaposition < unary sign < right-associative power. */
export function parseAST(source,{maxBytes=4096,maxDepth=32}={}) {
  if (typeof source!=="string" || source.length>maxBytes || bytes(source)>maxBytes) throw new ParseError("límite de bytes");
  const tokens=[], tokenPattern=/\\[A-Za-z]+(?:_\{K\}|_K|_\{0\}|_0)?|[A-Za-z_][A-Za-z_0-9]*|[0-9]+|\s+|./guy;
  while (tokenPattern.lastIndex<source.length) {
    const position=tokenPattern.lastIndex;
    const match=tokenPattern.exec(source);
    if (!match) throw new ParseError(`token inválido en ${position}`);
    const raw=match[0];
    if (/^\s/.test(raw)) continue;
    const token=raw.startsWith("\\")?commands.get(raw):raw==="frac"?undefined:raw;
    if (token==="pi") throw new ParseError(`pi ambiguo en ${position}. Escribe pi_K`);
    if (token==="") continue;
    if (token===undefined || !(valid.has(token)||integer.test(token))) throw new ParseError(`token inválido en ${position}`);
    tokens.push({token,position});
  }
  tokens.push({token:"",position:source.length});
  let cursor=0;
  const node=(operator,position,...args)=>({operator,position,args});
  const group=(depth,required)=>{
    const {token,position}=tokens[cursor++];
    if ((token!=="(" && token!=="{") || (required && required!==token)) throw new ParseError(`se esperaba un grupo en ${position}`);
    const result=expression(0,depth+1);
    if (tokens[cursor++].token!==(token==="("?")":"}")) throw new ParseError(`grupo sin cerrar en ${position}`);
    return result;
  };
  function expression(binding,depth) {
    if (depth>maxDepth) throw new ParseError("límite de profundidad");
    const {token,position}=tokens[cursor];
    let left;
    if (token==="(" || token==="{") left=group(depth);
    else {
      cursor++;
      if (token==="+" || token==="-") left=node(`u${token}`,position,expression(25,depth+1));
      else if (token==="frac") left=node("/",position,group(depth,"{"),group(depth,"{"));
      else if (symbols.has(token) || integer.test(token)) left=node("literal",position,token);
      else throw new ParseError(`token inesperado en ${position}`);
    }
    while (true) {
      const next=tokens[cursor];
      const implicit=symbols.has(next.token) || ["(","{","frac"].includes(next.token) || integer.test(next.token);
      const op=implicit?"*":next.token, power=strength.get(op)??-1;
      if (power<binding) return left;
      if (!implicit) cursor++;
      left=node(op,next.position,left,expression(power+Number(op!=="^"),depth+1));
    }
  }
  const result=expression(0,0);
  if (tokens[cursor].token) throw new ParseError(`token inesperado en ${tokens[cursor].position}`);
  return result;
}

export function parseRational(source,k,parameters={},limits={}) {
  const {maxDegree=64,maxExponent=64,maxBits=8192,maxDepth=32,maxBytes=4096}=limits;
  const environment=new Map([["p",k.element(k.p)],["pi_K",k.pi],["alpha",k.alpha],["alpha_0",k.alpha]]);
  for (const [name,x] of Object.entries(parameters)) {
    if (!["a","b","c"].includes(name) || String(x).length>maxBytes) throw new ParseError("parámetro inválido");
    environment.set(name,k.element(x));
  }
  const one=[k.one];
  function checked(P,Q) {
    if (!Q.length) throw new ParseError("denominador idénticamente nulo");
    if (Math.max(P.length,Q.length)>maxDegree+1) throw new ParseError("límite de grado");
    for (const x of P.concat(Q)) for (const c of x.coefficients) for (const a of c.coefficients)
      if (a.n.toString(2).replace("-","").length>maxBits || a.d.toString(2).length>maxBits)
        throw new ParseError("límite del tamaño de coeficientes");
    return [P,Q];
  }
  function multiply(P,Q) {
    if (P.length && Q.length && P.length+Q.length-2>maxDegree) throw new ParseError("límite de grado");
    return mulPoly(P,Q);
  }
  function compile({operator:op,args,position},depth=0) {
    if (depth>maxDepth) throw new ParseError("límite de profundidad");
    if (op==="literal") {
      const [name]=args;
      if (name==="z") return [[k.zero,k.one],one];
      const value=integer.test(name)?k.element(BigInt(name)):environment.get(name);
      if (value===undefined) throw new ParseError(`parámetro ${name} sin valor en ${position}`);
      return checked(trim([value]),one);
    }
    let [P,Q]=compile(args[0],depth+1);
    if (op==="u-" || op==="u+") return [op==="u-"?negPoly(P):P,Q];
    const [R,S]=compile(args[1],depth+1);
    if (op==="^") {
      if (R.length>1 || S.length>1) throw new ParseError("el exponente debe ser un entero constante");
      const x=(R[0]??k.zero).div(S[0]);
      if (x.zero) return [one,one];
      const a=x.coefficients[0].coefficients;
      if (x.coefficients.length!==1 || a.length!==1 || a[0].d!==1n ||
          a[0].n>BigInt(maxExponent) || a[0].n<-BigInt(maxExponent)) throw new ParseError("exponente fuera del límite entero");
      let n=a[0].n;
      if (n<0n) { [P,Q]=[Q,P]; n=-n; }
      let A=one,B=one;
      while (n-- > 0n) [A,B]=checked(multiply(A,P),multiply(B,Q));
      return [A,B];
    }
    if (op==="*") return checked(multiply(P,R),multiply(Q,S));
    if (op==="/") return checked(multiply(P,S),multiply(Q,R));
    const right=multiply(Q,R);
    return checked(addPoly(multiply(P,S),op==="-"?negPoly(right):right),multiply(Q,S));
  }
  return new RationalMap(k,...compile(parseAST(source,{maxBytes,maxDepth})));
}
