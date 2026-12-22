import {isPrime} from "../core/field.js";
import {LIMITS} from "../core/engines/bigint-engine.js";
import {parseAST} from "../core/latex-parser.js";
import {parsePeriodicStart} from "../core/dynamics.js";

export const DEFAULT_STATE=Object.freeze({
  mode:"dynamics",p:3,e:1,f_K:1,E:null,g:null,formula:"z^2+c",a:"1",b:"0",c:"1",
  level:1,precision:8,steps:14,start:"0",chartMode:"identity",center:"0",zoomPower:0,
  matrix:Object.freeze(["1","0","0","1"]),digitMode:"teichmuller",
  projection:"stereo",colorScheme:"sectors",density:"high",
  parameter:"1",parameterLevel:3,domainKind:"closed",domainCenter:"0",domainM:0,domainOuter:-1,
  selection:null,hover:null,step:0,playing:false,
});
const URL_KEYS=Object.keys(DEFAULT_STATE).filter(k=>!["selection","hover","step","playing"].includes(k));
const rational=/^[+-]?\d{1,128}(?:\/[+-]?\d{1,128})?$/;
const allowed=(value,options,fallback)=>options.includes(value)?value:fallback;
const int=(value,min,max,fallback)=>Number.isSafeInteger(value)&&value>=min&&value<=max?value:fallback;
const coefficient=value=>typeof value==="string"?rational.test(value):Number.isSafeInteger(value);
const fixed=(value,fallback)=>typeof value==="string"&&rational.test(value)&&!/^[-+]?0+$/.test(value.split("/")[1]??"1")?value:fallback;

function validate(source) {
  const state={...DEFAULT_STATE};
  if(!source || typeof source!=="object") return state;
  state.mode=allowed(source.mode,["dynamics","reduction","quadratic"],state.mode);
  const p=int(source.p,2,LIMITS.prime,state.p);
  state.p=isPrime(BigInt(p))?p:state.p;
  state.e=int(source.e,1,LIMITS.e,state.e);
  state.f_K=int(source.f_K,1,LIMITS.f_K,state.f_K);
  if(BigInt(state.p)**BigInt(state.f_K)>BigInt(LIMITS.residueSize)) state.f_K=1;
  if(Array.isArray(source.g)&&source.g.length===state.f_K+1&&
      source.g.every(c=>typeof c==="string"?/^-?\d+$/.test(c):Number.isSafeInteger(c))) state.g=source.g;
  if(Array.isArray(source.E)&&source.E.length===state.e+1&&source.E.every(c=>coefficient(c)||
      Array.isArray(c)&&c.length<=state.f_K&&c.every(coefficient))) state.E=source.E;
  try { parseAST(source.formula); state.formula=source.formula; } catch { /* Use the default formula. */ }
  for(const name of ["a","b","c"]) state[name]=fixed(source[name],state[name]);
  for(const name of ["center","start","domainCenter"]) {
    if(typeof source[name]!=="string" || source[name].length>256) continue;
    try {
      const value=source[name];
      const validStart=name==="start"&&(["∞","inf"].includes(value) ||
        parsePeriodicStart(value,BigInt(state.p)**BigInt(state.f_K)));
      if(!validStart) parseAST(value,{maxBytes:256});
      state[name]=source[name];
    } catch { /* Keep the default expression. */ }
  }
  state.level=int(source.level,1,8,state.level);
  state.steps=int(source.steps,0,LIMITS.steps,state.steps);
  state.precision=int(source.precision,1,LIMITS.precision,state.precision);
  state.chartMode=allowed(source.chartMode,["identity","zoom","inversion","invertedZoom","matrix"],state.chartMode);
  state.zoomPower=int(source.zoomPower,-30,30,state.zoomPower);
  if(Array.isArray(source.matrix)&&source.matrix.length===4) {
    state.matrix=source.matrix.map((x,i)=>{
      try { parseAST(x,{maxBytes:256}); return x; } catch { return state.matrix[i]; }
    });
  }
  state.digitMode=allowed(source.digitMode,["teichmuller","naive","balanced"],state.digitMode);
  if(state.digitMode==="balanced"&&(state.p===2||state.f_K!==1)) state.digitMode="teichmuller";
  state.projection=allowed(source.projection,["stereo","holder"],state.projection);
  state.colorScheme=allowed(source.colorScheme,["sectors","regions","rainbow_inf","classic"],state.colorScheme);
  state.density=allowed(source.density,["medium","high","ultra"],state.density);
  state.parameterLevel=int(source.parameterLevel,1,LIMITS.parameterLevel,state.parameterLevel);
  if(typeof source.parameter==="string"&&/^[+-]?\d{1,128}$/.test(source.parameter)) state.parameter=source.parameter;
  state.domainKind=allowed(source.domainKind,["closed","open","annulus"],state.domainKind);
  state.domainM=int(source.domainM,-30,30,state.domainM);
  state.domainOuter=int(source.domainOuter,-30,30,state.domainOuter);
  return state;
}

function parseExactURLPayload(raw) {
  JSON.parse(raw);
  const token=/[\t\n\r ]+|[{}\[\]:,]|"(?:[^"\\]|\\[\s\S])*"|\b(?:true|false|null)\b|(-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?)/y;
  let normalized="";
  while (token.lastIndex<raw.length) {
    const match=token.exec(raw);
    if (!match) throw new SyntaxError("invalid JSON token");
    const number=match[1];
    if (number!==undefined) {
      if (/[.eE]/.test(number)) throw new RangeError("floating-point literal not allowed");
      const value=Number(number);
      normalized+=value===0?"0":Number.isSafeInteger(value)&&String(value)===number?number:JSON.stringify(number);
    } else {
      normalized+=match[0];
    }
  }
  return JSON.parse(normalized);
}

export function fromURL(url) {
  const raw=url.searchParams.get("lab");
  if (!raw || raw.length>8500) return {...DEFAULT_STATE};
  try {
    const data=parseExactURLPayload(raw);
    return data.v===1?validate(data):{...DEFAULT_STATE};
  } catch { return {...DEFAULT_STATE}; }
}

export function toURL(state,base) {
  const url=new URL(base), value={v:1};
  for(const name of URL_KEYS) if(JSON.stringify(state[name])!==JSON.stringify(DEFAULT_STATE[name])) value[name]=state[name];
  if(Object.keys(value).length>1) url.searchParams.set("lab",JSON.stringify(value));
  else url.searchParams.delete("lab");
  return url;
}

export class Store {
  constructor(initial) { this.state=initial; this.listeners=new Set(); }
  subscribe(listener) { this.listeners.add(listener); return ()=>this.listeners.delete(listener); }
  update(patch) {
    const next={...this.state,...patch};
    if (Object.hasOwn(patch,"p") && patch.p!==this.state.p && !Object.hasOwn(patch,"parameter")) next.parameter="0";
    if (!Object.keys(next).some(key=>next[key]!==this.state[key])) return;
    const previous=this.state;
    this.state=next;
    for(const listener of this.listeners) listener(this.state,previous);
  }
}
