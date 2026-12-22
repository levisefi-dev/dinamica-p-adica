import {PrecisionExhausted,ProjectivePoint,inverseMod,mod} from "./field.js";
import {classIndex} from "./dynamics.js";

function primitiveOrder(p) {
  const phi=p-1, factors=[];
  let n=phi;
  for(let d=2;d*d<=n;d++) {
    if(n%d===0) { factors.push(d); while(n%d===0) n=Math.floor(n/d); }
  }
  if(n>1) factors.push(n);
  let g=1;
  if(p>=3) {
    for(let cand=2;cand<p;cand++) {
      let ok=true;
      for(const f of factors) {
        let res=1n, b=BigInt(cand), e=BigInt(Math.floor(phi/f)), m=BigInt(p);
        while(e>0n) { if(e&1n) res=(res*b)%m; e>>=1n; if(e>0n) b=(b*b)%m; }
        if(res===1n) { ok=false; break; }
      }
      if(ok) { g=cand; break; }
    }
  }
  const order=[];
  let cur=1;
  for(let k=0;k<phi;k++) {
    order.push(cur);
    cur=(cur*g)%p;
  }
  return order;
}

function chooseDepths(q,density) {
  const cap=density==="medium"?220:density==="ultra"?1350:560;
  // Base points ~ q * q^baseDepth + (q-1) * q^infDepth
  let baseDepth=1;
  while(baseDepth<4 && (2*q-1)*Math.pow(q,baseDepth+1)<=cap) baseDepth++;
  let infDepth=baseDepth;
  if(density!=="medium" && infDepth<4 && q*Math.pow(q,baseDepth)+(q-1)*Math.pow(q,infDepth+1)<=cap*1.25)
    infDepth++;
  const includeShell2=density==="ultra" && q<=11;
  return {baseDepth,infDepth,includeShell2,maxBalls:density==="ultra"?1800:density==="medium"?320:820};
}

function enumerateCodes(order,depth,limit) {
  const out=[];
  const rec=(lvl,prefix,a,b)=>{
    if(out.length>=limit) return;
    const mid=0.5*(a+b);
    if(lvl===depth) { out.push({digits:prefix,v:mid}); return; }
    rec(lvl+1,prefix.concat(0),a,mid);
    const step=(b-mid)/order.length;
    for(let k=0;k<order.length;k++)
      rec(lvl+1,prefix.concat(order[k]),mid+k*step,mid+(k+1)*step);
  };
  rec(0,[],0,1);
  return out;
}

function valuationP(x,p,maxV) {
  if(x===0n) return maxV;
  let v=0;
  while(v<maxV && x%p===0n) { x/=p; v++; }
  return v;
}

function fastBaseFlow(f,steps,level,precision,digitMode,density) {
  const k=f.field, pNum=Number(k.p), p=k.p;
  const order=pNum>=3?primitiveOrder(pNum):[1];
  const {baseDepth,infDepth,includeShell2,maxBalls}=chooseDepths(pNum,density);
  const flowSteps=Math.min(steps,24);
  const embedDepth=Math.min(8,Math.max(4,precision));
  const resBound=Number.isFinite(f.resultantValuation)?f.resultantValuation:0;
  const workPrec=Math.min(36,Math.max(embedDepth+2,precision)+Math.min(flowSteps,10)*resBound);
  const M=p**BigInt(workPrec);
  const half=p/2n;

  // Precompute integer representatives modulo M for digit extraction & seed construction
  const seedReps=new Array(pNum).fill(0n);
  const extractReps=new Array(pNum).fill(0n);
  for(let d=0;d<pNum;d++) {
    if(digitMode==="balanced" && pNum>=3) {
      const bal=BigInt(d)>half?BigInt(d)-p:BigInt(d);
      seedReps[d]=bal;
      extractReps[d]=bal;
    } else if(digitMode==="teichmuller" && d>0) {
      const lift=k.representative(BigInt(d),"teichmuller",workPrec);
      const val=lift.center??lift;
      const frac=val.coefficients[0]?.coefficients[0];
      const intVal=frac?mod(frac.n*inverseMod(frac.d,M),M):0n;
      seedReps[d]=intVal;
      extractReps[d]=intVal;
    } else {
      seedReps[d]=BigInt(d);
      extractReps[d]=BigInt(d);
    }
  }

  // Convert normalized integral polynomials P, Q to integers mod M
  const deg=f.degree;
  const polyMod=poly=>{
    const out=new Array(deg+1).fill(0n);
    for(let i=0;i<=deg;i++) {
      const c=poly[i];
      if(!c || c.zero) continue;
      const frac=c.coefficients[0]?.coefficients[0];
      if(!frac || frac.zero) continue;
      out[i]=mod(frac.n*inverseMod(frac.d,M),M);
    }
    return out;
  };
  const P=polyMod(f.P), Q=polyMod(f.Q);

  // Sample seeds across all 3 regions (center, unit, inf)
  const diskCodes=enumerateCodes(order,baseDepth,Math.max(16,Math.floor(maxBalls/(2*pNum))));
  const infCodes=infDepth===baseDepth?diskCodes:enumerateCodes(order,infDepth,Math.max(16,Math.floor(maxBalls/(pNum))));
  const seedX=[], seedY=[], regions=[], sectors=[], colorV=[], classIds=[];

  const fromDigits=(digits,startPow)=>{
    let val=0n, pow=p**BigInt(startPow);
    for(let i=0;i<digits.length;i++) { val=mod(val+seedReps[digits[i]]*pow,M); pow*=p; }
    return val;
  };
  const modLevel=p**BigInt(Math.min(level,workPrec));
  const pushSeed=(X,Y,region,sector,v)=>{
    if(seedX.length>=maxBalls) return;
    seedX.push(mod(X,M)); seedY.push(mod(Y,M));
    regions.push(region); sectors.push(sector); colorV.push(v);
    // Compute classId at `level` when level fits cleanly
    if(level<=6 && (pNum+1)*Math.pow(pNum,level-1)<=250) {
      const yUnit=Y%p!==0n;
      if(yUnit) {
        const u=mod(X*inverseMod(mod(Y,modLevel),modLevel),modLevel);
        classIds.push(Number(u));
      } else {
        const w=mod(Y*inverseMod(mod(X,modLevel),modLevel),modLevel);
        classIds.push(Number(modLevel+w/p));
      }
    } else classIds.push(null);
  };

  // 1. Center: p Z_p
  for(const c of diskCodes) pushSeed(fromDigits(c.digits,1),1n,"center",-1,c.v);
  // 2. Unit ring: Z_p^*
  for(let s=0;s<order.length;s++) {
    const d0=seedReps[order[s]];
    for(const c of diskCodes) pushSeed(mod(d0+fromDigits(c.digits,1),M),1n,"unit",s,c.v);
  }
  // 3. Exterior forest: v_p(w) = 1
  for(let s=0;s<order.length;s++) {
    const a1=mod(seedReps[order[s]]*p,M);
    for(const c of infCodes) pushSeed(1n,mod(a1+fromDigits(c.digits,2),M),"inf",s,c.v);
  }
  // 4. Optional shell 2 for ultra density: v_p(w) = 2
  if(includeShell2) {
    const p2=p*p, shell2=enumerateCodes(order,Math.max(1,baseDepth-1),Math.max(8,Math.floor(maxBalls/(3*pNum))));
    for(let s=0;s<order.length;s++) {
      const a2=mod(seedReps[order[s]]*p2,M);
      for(const c of shell2) pushSeed(1n,mod(a2+fromDigits(c.digits,3),M),"inf",s,c.v);
    }
  }

  const nPts=seedX.length, totalSteps=flowSteps+1;
  const charts=new Array(totalSteps*nPts).fill(2);
  const digits=new Array(totalSteps*nPts*embedDepth).fill(0);
  const remPrecs=new Array(nPts).fill(workPrec);
  const curX=seedX.slice(), curY=seedY.slice();

  const evalHomog=(poly,X,Y,modulus)=>{
    let acc=0n, yPow=1n;
    for(let i=deg;i>=0;i--) {
      acc=mod(acc*X+poly[i]*yPow,modulus);
      if(i>0) yPow=mod(yPow*Y,modulus);
    }
    return acc;
  };

  for(let s=0;s<totalSteps;s++) {
    const stepOff=s*nPts;
    for(let i=0;i<nPts;i++) {
      const rem=remPrecs[i];
      if(rem<1) { charts[stepOff+i]=2; continue; }
      const X=curX[i], Y=curY[i];
      const yUnit=Y%p!==0n;
      const chart=yUnit?0:1;
      charts[stepOff+i]=chart;
      const nDig=Math.min(embedDepth,rem);
      const modDig=p**BigInt(nDig);
      let val=chart===0?mod(X*inverseMod(mod(Y,modDig),modDig),modDig):
        mod(Y*inverseMod(mod(X,modDig),modDig),modDig);
      const digBase=(stepOff+i)*embedDepth;
      for(let j=0;j<nDig;j++) {
        const d=Number(mod(val,p));
        digits[digBase+j]=d;
        val=(val-extractReps[d])/p;
        if(val<0n) val=mod(val,p**BigInt(Math.max(1,nDig-j)));
      }
      if(s<flowSteps) {
        const stepMod=p**BigInt(rem);
        const nx=evalHomog(P,X,Y,stepMod), ny=evalHomog(Q,X,Y,stepMod);
        const vx=valuationP(nx,p,rem), vy=valuationP(ny,p,rem);
        const vmin=vx<vy?vx:vy;
        if(vmin>=rem) {
          remPrecs[i]=0;
        } else if(vmin>0) {
          const div=p**BigInt(vmin), nextRem=rem-vmin, nextMod=p**BigInt(nextRem);
          curX[i]=mod(nx/div,nextMod);
          curY[i]=mod(ny/div,nextMod);
          remPrecs[i]=nextRem;
        } else {
          curX[i]=nx; curY[i]=ny;
        }
      }
    }
  }

  return {nPts,steps:totalSteps,embedDepth,regions,sectors,colorV,classIds,charts,digits};
}

function extensionFlow(f,steps,level,precision,digitMode,density) {
  const k=f.field, qNum=Number(k.q);
  const flowSteps=Math.min(steps,14);
  const embedDepth=Math.min(5,Math.max(3,precision));
  const maxBalls=density==="medium"?75:density==="ultra"?220:130;
  const order=Array.from({length:qNum-1},(_,i)=>i+1);
  const resBound=Number.isFinite(f.resultantValuation)?f.resultantValuation:0;
  const workPrec=Math.min(18,embedDepth+Math.min(flowSteps,6)*resBound);

  const reps=Array.from({length:qNum},(_,d)=>k.representative(BigInt(d),"naive"));
  const points=[], regions=[], sectors=[], colorV=[], classIds=[];
  const canIndex=(k.q+1n)*k.q**BigInt(Math.max(0,level-1))<=250n;

  const pushPt=(pt,region,sector,v)=>{
    if(points.length>=maxBalls) return;
    points.push(new ProjectivePoint(k,pt.X,pt.Y,workPrec));
    regions.push(region); sectors.push(sector); colorV.push(v);
    classIds.push(canIndex?Number(classIndex(pt,level)):null);
  };

  // Sample 1-2 layers cleanly across center, unit, inf
  const subCount=Math.min(qNum,Math.max(2,Math.floor(maxBalls/(2*qNum))));
  const subDigits=Array.from({length:subCount},(_,i)=>Math.floor(i*qNum/subCount));
  for(let j=0;j<subDigits.length;j++) {
    const d1=subDigits[j];
    pushPt(ProjectivePoint.affine(k,reps[d1].mul(k.pi)),"center",-1,(j+0.5)/subDigits.length);
  }
  for(let s=0;s<order.length && points.length<maxBalls;s++) {
    const d0=order[s];
    for(let j=0;j<subDigits.length;j++) {
      const d1=subDigits[j];
      pushPt(ProjectivePoint.affine(k,reps[d0].add(reps[d1].mul(k.pi))),"unit",s,(j+0.5)/subDigits.length);
    }
  }
  for(let s=0;s<order.length && points.length<maxBalls;s++) {
    const d1=order[s];
    for(let j=0;j<subDigits.length;j++) {
      const d2=subDigits[j];
      const w=reps[d1].mul(k.pi).add(reps[d2].mul(k.pi.pow(2)));
      pushPt(new ProjectivePoint(k,k.one,w),"inf",s,(j+0.5)/subDigits.length);
    }
  }

  const nPts=points.length, totalSteps=flowSteps+1;
  const charts=new Array(totalSteps*nPts).fill(2);
  const digits=new Array(totalSteps*nPts*embedDepth).fill(0);
  const cur=points.slice();

  for(let s=0;s<totalSteps;s++) {
    const stepOff=s*nPts;
    for(let i=0;i<nPts;i++) {
      const pt=cur[i];
      if(!pt) continue;
      const [chart,val]=pt.chart();
      charts[stepOff+i]=chart;
      const nDig=Math.min(embedDepth,val.precision);
      const digBase=(stepOff+i)*embedDepth;
      let j=0;
      for(const d of k.digits(val,nDig,digitMode)) digits[digBase+(j++)]=Number(d);
      if(s<flowSteps) {
        try {
          const [X,Y]=f.rawValue(pt);
          cur[i]=new ProjectivePoint(k,X,Y);
        } catch(error) {
          if(error instanceof PrecisionExhausted) cur[i]=null;
          else throw error;
        }
      }
    }
  }

  return {nPts,steps:totalSteps,embedDepth,regions,sectors,colorV,classIds,charts,digits};
}

export function computeCertifiedFlow(f,{steps=6,level=1,precision=8,digitMode="teichmuller",density="high"}={}) {
  if(!f.exact) return null;
  if(f.field.e===1 && f.field.f_K===1) return fastBaseFlow(f,steps,level,precision,digitMode,density);
  return extensionFlow(f,steps,level,precision,digitMode,density);
}
