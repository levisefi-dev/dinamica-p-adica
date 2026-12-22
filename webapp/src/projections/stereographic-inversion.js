import {isPrime,mod} from "../core/field.js";

const TAU=2*Math.PI;

const MAGMA_STOPS=[
  [0.0,[0,0,4]],[0.14,[24,15,62]],[0.28,[69,16,119]],[0.42,[114,31,129]],
  [0.56,[182,54,121]],[0.70,[241,96,93]],[0.85,[254,176,120]],[1.0,[252,253,191]],
];

const OCEAN_STOPS=[
  [0.0,[0,12,32]],[0.20,[0,38,92]],[0.40,[0,82,115]],
  [0.60,[22,132,148]],[0.80,[110,190,212]],[1.0,[238,248,255]],
];

export const COLOR_SCHEMES=Object.freeze({
  sectors:{
    id:"sectors",
    name:"Regiones + lóbulos",
    legend:[
      ["#ffb703","|z|_K < 1 · Disco en 0"],
      ["linear-gradient(90deg,#ff4d6d,#ffd166,#4ade80,#38bdf8,#a855f7)","|z|_K = 1 · Unidades"],
      ["linear-gradient(90deg,#34d399,#22d3ee,#60a5fa,#a78bfa)","|z|_K > 1 · Bosque ∞ (por lóbulo)"],
    ],
  },
  regions:{
    id:"regions",
    name:"3 Regiones (|z|<1, =1, >1)",
    legend:[
      ["#ffaa1d","|z|_K < 1 · Disco en 0"],
      ["#ff3d9a","|z|_K = 1 · Anillo unitario"],
      ["#1de9c4","|z|_K > 1 · Bosque ∞"],
    ],
  },
  rainbow_inf:{
    id:"rainbow_inf",
    name:"Arcoíris por clase en ∞",
    legend:[
      ["#ffe599","|z|_K < 1 · Centro 0"],
      ["linear-gradient(90deg,#ff4d6d,#ffd166,#4ade80,#38bdf8,#a855f7)","|z|_K = 1 · Unidades"],
      ["linear-gradient(90deg,#ff8fa3,#ffe066,#6ee7b7,#7dd3fc,#d8b4fe)","|z|_K > 1 · Bosque ∞"],
    ],
  },
  classic:{
    id:"classic",
    name:"Clásico Q_p.py",
    legend:[
      ["#ff9f68","|z|_K < 1 · Centro (magma)"],
      ["linear-gradient(90deg,#ff4d6d,#ffd166,#4ade80,#38bdf8,#a855f7)","|z|_K = 1 · Unidades (hsv)"],
      ["#60c8e8","|z|_K > 1 · Bosque ∞ (ocean)"],
    ],
  },
});

function sampleStops(stops,t) {
  const u=t<0?0:t>1?1:t;
  for(let i=0;i<stops.length-1;i++) {
    const [t0,c0]=stops[i],[t1,c1]=stops[i+1];
    if(u>=t0 && u<=t1) {
      const f=(u-t0)/(t1-t0);
      return [
        Math.round(c0[0]+(c1[0]-c0[0])*f),
        Math.round(c0[1]+(c1[1]-c0[1])*f),
        Math.round(c0[2]+(c1[2]-c0[2])*f),
      ];
    }
  }
  return stops.at(-1)[1].slice();
}

export function hsvToRgb(h,s,v) {
  const hh=((h%1)+1)%1, i=Math.floor(hh*6), f=hh*6-i;
  const p=v*(1-s), q=v*(1-f*s), t=v*(1-(1-f)*s);
  const [r,g,b]=i%6===0?[v,t,p]:i%6===1?[q,v,p]:i%6===2?[p,v,t]:i%6===3?[p,q,v]:i%6===4?[t,p,v]:[v,p,q];
  return [Math.round(r*255),Math.round(g*255),Math.round(b*255)];
}

function rgbToHsv(r,g,b) {
  const rn=r/255,gn=g/255,bn=b/255, max=Math.max(rn,gn,bn), min=Math.min(rn,gn,bn), d=max-min;
  let h=0;
  if(d) {
    if(max===rn) h=((gn-bn)/d)%6;
    else if(max===gn) h=(bn-rn)/d+2;
    else h=(rn-gn)/d+4;
    h/=6; if(h<0) h+=1;
  }
  return [h,max?d/max:0,max];
}

function boostRgb(rgb,minVal) {
  const [h,s,v]=rgbToHsv(rgb[0],rgb[1],rgb[2]);
  return hsvToRgb(h,s,Math.max(v,minVal));
}

export function rgbCss(rgb,alpha) {
  return alpha===undefined?`rgb(${rgb[0]},${rgb[1]},${rgb[2]})`:`rgba(${rgb[0]},${rgb[1]},${rgb[2]},${alpha.toFixed(3)})`;
}

export function colorForBall(schemeId,region,sectorIdx,q,v) {
  const sc=COLOR_SCHEMES[schemeId]?schemeId:"sectors";
  const units=Math.max(q-1,1), denom=Math.max(q-2,1);
  const kFrac=sectorIdx>=0?sectorIdx/units:0;
  const kSpan=sectorIdx>=0?sectorIdx/denom:0.5;
  const vv=v<0?0:v>1?1:v;

  if(sc==="regions") {
    if(region==="center") return hsvToRgb(0.105,0.90,0.72+0.28*vv);
    if(region==="unit") return hsvToRgb(0.915,0.80,0.72+0.28*vv);
    return hsvToRgb(0.47,0.86,0.68+0.32*vv);
  }
  if(sc==="rainbow_inf") {
    if(region==="center") return hsvToRgb(0.125,0.42,0.78+0.22*vv);
    if(region==="unit") return hsvToRgb(kFrac,0.88,0.66+0.34*vv);
    if(sectorIdx<0) return hsvToRgb(0.55,0.35,0.72+0.26*vv);
    return hsvToRgb(kFrac,0.62,0.78+0.22*vv);
  }
  if(sc==="classic") {
    if(region==="center") return boostRgb(sampleStops(MAGMA_STOPS,0.32+0.65*vv),0.62);
    if(region==="unit") return hsvToRgb(kFrac,0.85,0.62+0.38*vv);
    const vCol=Math.min(0.98,0.55*(0.28+0.68*kSpan)+0.45*(0.35+0.63*vv));
    return boostRgb(sampleStops(OCEAN_STOPS,vCol),0.66);
  }
  if(region==="center") return hsvToRgb(0.095+0.03*vv,0.88,0.76+0.24*vv);
  if(region==="unit") return hsvToRgb(kFrac,0.90,0.68+0.32*vv);
  if(sectorIdx<0) return hsvToRgb(0.56,0.55,0.68+0.28*vv);
  return hsvToRgb((145+160*kSpan)/360,0.78,0.72+0.28*vv);
}

export function colorForBackdrop(schemeId,region,sectorIdx,q,v) {
  const sc=COLOR_SCHEMES[schemeId]?schemeId:"sectors";
  const units=Math.max(q-1,1);
  const kFrac=sectorIdx>=0?sectorIdx/units:0;
  const vv=v<0?0:v>1?1:v;
  if(sc==="classic") {
    if(region==="center") return sampleStops(MAGMA_STOPS,0.20+0.78*vv);
    if(region==="unit") return hsvToRgb(kFrac,0.80,0.50+0.50*vv);
    return sampleStops(OCEAN_STOPS,0.22+0.76*vv);
  }
  return colorForBall(sc,region,sectorIdx,q,0.35+0.65*vv);
}

function modPowNum(base,exp,modulus) {
  let res=1n, b=mod(BigInt(base),BigInt(modulus)), e=BigInt(exp), m=BigInt(modulus);
  while(e>0n) {
    if(e&1n) res=(res*b)%m;
    e>>=1n;
    if(e>0n) b=(b*b)%m;
  }
  return Number(res);
}

export function findPrimitiveRoot(p) {
  const phi=p-1, factors=[];
  let n=phi;
  for(let d=2;d*d<=n;d++) {
    if(n%d===0) { factors.push(d); while(n%d===0) n=Math.floor(n/d); }
  }
  if(n>1) factors.push(n);
  for(let g=2;g<p;g++) {
    if(factors.every(f=>modPowNum(g,Math.floor(phi/f),p)!==1)) return g;
  }
  return 1;
}

/**
 * Stereographic fractal embedding with exact geometric circle inversion (z -> 1/z)
 * mapping the central ball pi_K O_K onto the exterior forest around infinity.
 * Preserves the classic Q_p geometry for odd primes (f_K = 1) and generalizes
 * cleanly to any finite residue field F_q (q = p^{f_K} >= 2, including p = 2).
 */
export class StereographicInversionModel {
  constructor(q,{p=null,f_K=1,depth=10,representatives="teichmuller"}={}) {
    if(q<2 || !Number.isSafeInteger(q)) throw new RangeError("invalid residue field size");
    this.q=q;
    this.p=p??q;
    this.f_K=f_K;
    this.depth=depth;
    this.representatives=representatives;
    this.isPrimeBase=this.f_K===1 && this.p===this.q && this.p>=3;

    const units=q-1;
    const sinVal=units>=2?Math.sin(Math.PI/units):1.0;
    this.factor=units>=2 && sinVal<0.5?1.0/sinVal:2.0;
    this.scale=1.0/(this.factor+1.05);
    this.r0=this.isPrimeBase && this.p===5?0.38:0.25;
    this.limit=this.isPrimeBase && this.p===5?9.05:8.2;

    this.teichRe=new Map();
    this.teichIm=new Map();
    this.sectorOf=new Map();
    this.residueOrder=[];
    this.balancedLabel=new Map();

    if(this.isPrimeBase) {
      const half=Math.floor(this.p/2), g=findPrimitiveRoot(this.p);
      for(let k=0;k<units;k++) {
        const std=modPowNum(g,k,this.p);
        const bal=std>half?std-this.p:std;
        const angle=TAU*k/units;
        const re=Math.cos(angle), im=Math.sin(angle);
        this.teichRe.set(std,re); this.teichIm.set(std,im);
        this.sectorOf.set(std,k);
        this.residueOrder.push(std);
        this.balancedLabel.set(std,bal);
      }
    } else {
      for(let k=0;k<units;k++) {
        const std=k+1;
        const angle=TAU*k/units;
        const re=Math.cos(angle), im=Math.sin(angle);
        this.teichRe.set(std,re); this.teichIm.set(std,im);
        this.sectorOf.set(std,k);
        this.residueOrder.push(std);
        this.balancedLabel.set(std,std);
      }
    }

    this.defaultBgDepth=q<=2?6:q===3?5:q<=5?4:q<=9?3:2;
  }

  supportedPrimes(p) { return Number.isSafeInteger(p) && isPrime(BigInt(p)); }

  embedPoint(point) {
    if(typeof point.chart==="function") {
      const [chart,value]=point.chart(), n=Math.min(this.depth,value.precision);
      point={chart,digits:[...point.field.digits(value,n,this.representatives)].map(Number),
        precision:point.precision};
    }
    const {chart,digits=[]}=point;
    const anchorR=1.15*this.limit;
    const d0=digits[0]??0;

    if(!chart) {
      const region=d0===0?"center":"unit";
      let x=region==="unit"?(this.teichRe.get(d0)??0):0;
      let y=region==="unit"?(this.teichIm.get(d0)??0):0;
      let r=this.r0;
      for(let i=1;i<digits.length;i++) {
        const rSub=r*this.scale, rho=rSub*this.factor, d=digits[i];
        if(d!==0) {
          x+=rho*(this.teichRe.get(d)??0);
          y+=rho*(this.teichIm.get(d)??0);
        }
        r=rSub;
      }
      return {x,y,radius:r,atInf:false,region,branch:d0};
    }

    // Exterior chart [1 : w] with v_K(w) >= 1 (digits[0] === 0):
    // embed w in the central disk and apply exact complex inversion z -> 1/z.
    let zwRe=0, zwIm=0, rw=this.r0;
    for(let i=1;i<digits.length;i++) {
      const rSub=rw*this.scale, rho=rSub*this.factor, d=digits[i];
      if(d!==0) {
        zwRe+=rho*(this.teichRe.get(d)??0);
        zwIm+=rho*(this.teichIm.get(d)??0);
      }
      rw=rSub;
    }
    const norm2=zwRe*zwRe+zwIm*zwIm;
    if(norm2<1e-18) return {x:anchorR,y:0,radius:0,atInf:true,region:"inf",branch:this.q};
    const ix=zwRe/norm2, iy=-zwIm/norm2, ir=rw/norm2;
    const absInv=Math.hypot(ix,iy);
    if(absInv>1.25*this.limit) {
      const s=anchorR/absInv;
      return {x:ix*s,y:iy*s,radius:0,atInf:true,region:"inf",branch:this.q};
    }
    return {x:ix,y:iy,radius:ir,atInf:false,region:"inf",branch:this.q};
  }

  buildBackdrop({depth=this.defaultBgDepth,colorScheme="sectors",maxCircles=4200}={}) {
    const q=this.q, circles=[];
    const maxR=1.35*this.limit;
    const infCap=q<=3?6:q<=5?5:q<=9?4:3;
    const infDepth=Math.min(infCap,depth+1);

    const generateDisk=(dMax,cx0,cy0,r0,colorFn,layer,invert,trackLobe)=>{
      const rec=(curr,cx,cy,r,v0,v1,lobeIdx,fromRoot)=>{
        if(curr===0 || circles.length>=maxCircles) return;
        const rSub=r*this.scale, rho=rSub*this.factor, mid=0.5*(v0+v1);
        const rgb=colorFn(mid,lobeIdx);
        if(!invert) {
          circles.push({x:cx,y:cy,radius:rSub,rgb,layer});
        } else {
          const d2=cx*cx+cy*cy, denom=d2-rSub*rSub;
          if(Math.abs(denom)>1e-6) {
            const icx=cx/denom, icy=-cy/denom, ir=Math.abs(rSub/denom);
            const distMin=Math.abs(Math.hypot(icx,icy)-ir);
            if(ir<40 && distMin<maxR) circles.push({x:icx,y:icy,radius:ir,rgb,layer});
          }
        }
        if(curr===1 || circles.length>=maxCircles) return;
        rec(curr-1,cx,cy,rSub,v0,mid,lobeIdx,fromRoot+1);
        const units=this.residueOrder.length, step=(v1-mid)/units;
        for(let k=0;k<units;k++) {
          const d=this.residueOrder[k];
          const nx=cx+rho*this.teichRe.get(d), ny=cy+rho*this.teichIm.get(d);
          const nextLobe=trackLobe && fromRoot===0?k:lobeIdx;
          rec(curr-1,nx,ny,rSub,mid+k*step,mid+(k+1)*step,nextLobe,fromRoot+1);
        }
      };
      rec(dMax,cx0,cy0,r0,0,1,-1,0);
    };

    generateDisk(depth,0,0,this.r0,v=>colorForBackdrop(colorScheme,"center",-1,q,v),"center",false,false);
    for(let k=0;k<this.residueOrder.length;k++) {
      const d=this.residueOrder[k];
      generateDisk(depth,this.teichRe.get(d),this.teichIm.get(d),this.r0,
        v=>colorForBackdrop(colorScheme,"unit",k,q,v),"unit",false,false);
    }
    generateDisk(infDepth,0,0,this.r0,
      (v,lobeIdx)=>colorForBackdrop(colorScheme,"inf",lobeIdx,q,v),"inf",true,true);
    return circles;
  }

  getLabelAnchors(colorScheme="sectors") {
    const q=this.q, labels=[{
      x:0,
      y:this.isPrimeBase && this.p===5?-0.51:-this.r0-0.30,
      text:"0",
      color:rgbCss(colorForBall(colorScheme,"center",-1,q,0.85)),
    }];
    if(this.residueOrder.length>24) return labels;

    for(let k=0;k<this.residueOrder.length;k++) {
      const d=this.residueOrder[k], bal=this.balancedLabel.get(d);
      const unitColor=rgbCss(colorForBall(colorScheme,"unit",k,q,0.85));
      if(this.isPrimeBase && this.p===5) {
        let lx=this.teichRe.get(d), ly=this.teichIm.get(d);
        let txt=bal>0?`+${bal}`:`−${Math.abs(bal)}`;
        if(bal===1 || bal===-1) ly=-this.r0-0.34;
        else if(bal===2) { ly=1+this.r0+0.32; txt="+2 (+i)"; }
        else if(bal===-2) { ly=-1-this.r0-0.32; txt="−2 (−i)"; }
        labels.push({x:lx,y:ly,text:txt,color:unitColor});
      } else {
        const dist=1+this.r0+0.30;
        const txt=this.isPrimeBase?(bal>0?`+${bal}`:`−${Math.abs(bal)}`):String(d);
        labels.push({x:this.teichRe.get(d)*dist,y:this.teichIm.get(d)*dist,text:txt,color:unitColor});
      }
    }

    const lobeR=this.isPrimeBase && this.p===5?2.18:3.05;
    const sym=this.f_K===1?"p":"π";
    for(let k=0;k<this.residueOrder.length;k++) {
      const d=this.residueOrder[k], bal=this.balancedLabel.get(d);
      const lx=this.teichRe.get(d)*lobeR, ly=-this.teichIm.get(d)*lobeR;
      const absA=Math.abs(bal), sign=bal<0?"−":"";
      const txt=absA===1?`${sign}1/${sym}`:`${sign}1/(${absA}${sym})`;
      labels.push({x:lx,y:ly,text:txt,color:rgbCss(colorForBall(colorScheme,"inf",k,q,0.90))});
    }
    return labels;
  }

  interpolate(x0,y0,x1,y1,u) {
    const abs0=Math.hypot(x0,y0), abs1=Math.hypot(x1,y1);
    if(abs0>2.2 && abs1>2.2) {
      const th0=Math.atan2(y0,x0), th1=Math.atan2(y1,x1);
      let dth=((th1-th0+Math.PI)%TAU+TAU)%TAU-Math.PI;
      if(Math.abs(Math.abs(dth)-Math.PI)<1e-3) dth=-Math.PI;
      const r=Math.exp((1-u)*Math.log(abs0)+u*Math.log(abs1));
      const th=th0+u*dth;
      return [r*Math.cos(th),r*Math.sin(th)];
    }
    const dx=x1-x0, dy=y1-y0, dist=Math.hypot(dx,dy);
    if(dist>=0.8) {
      const mx=0.5*(x0+x1)-0.14*dy, my=0.5*(y0+y1)+0.14*dx, om=1-u;
      return [om*om*x0+2*om*u*mx+u*u*x1,om*om*y0+2*om*u*my+u*u*y1];
    }
    return [x0+u*dx,y0+u*dy];
  }

  sampleDomain(points,colorScheme="sectors") {
    return points.map(point=>{
      const emb=this.embedPoint(point);
      const sectorIdx=emb.region==="center"?-1:
        emb.region==="unit"?(this.sectorOf.get(point.digits?.[0]??0)??0):
          (this.sectorOf.get(point.digits?.[1]??0)??-1);
      const rgb=colorForBall(colorScheme,emb.region,sectorIdx,this.q,0.82);
      return {...emb,id:point.classId,color:rgbCss(rgb),rgb};
    });
  }
}
