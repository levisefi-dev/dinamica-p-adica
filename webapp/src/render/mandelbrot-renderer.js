import {DynamicsRenderer} from "./dynamics-renderer.js";
import {VisualModel} from "../projections/fractal-model.js";

export function uniformResidue(modulus,random=globalThis.crypto) {
  if (modulus<1n) throw new RangeError("invalid sampling modulus");
  if (modulus===1n) return 0n;
  const bits=(modulus-1n).toString(2).length;
  const bytes=new Uint8Array(Math.ceil(bits/8)),mask=(1n<<BigInt(bits))-1n;
  let value;
  do {
    random.getRandomValues(bytes);
    value=0n;
    for(const byte of bytes) value=(value<<8n)|BigInt(byte);
    value&=mask;
  } while(value>=modulus);
  return value;
}

export class QuadraticRenderer {
  constructor(canvas,onSelect) {
    this.renderer=new DynamicsRenderer(canvas,{onSelect:id=>{
      if (id!==null) onSelect(this.samples[id].c);
    }});
    this.samples=[];
  }
  setSamples(p,level,samples,selected) {
    this.samples=samples;
    const model=new VisualModel(p), view=samples.map(({c,period,error},id)=>{
      const digits=Array.from({length:level},(_,i)=>Number(c/BigInt(p)**BigInt(i)%BigInt(p)));
      const color=error?"#85949b":period===1?"#85deca":period===2?"#f4bb78":period===3?"#c1a4e8":"#8daefa";
      return {...model.embedPoint({chart:0,digits}),id,color};
    });
    this.renderer.setScene({backdrop:model.buildBackdrop(),vertices:view,orbit:[]});
    this.renderer.setSelection(samples.findIndex(x=>x.c===selected));
  }
}
