import {isPrime} from "../core/field.js";

const TAU=2*Math.PI;

/**
 * Disjoint self-similar discs encode the q+1 projective residue directions,
 * then q children per ball. Exponential Euclidean separation at the first
 * differing digit gives a Hölder homeomorphism onto the image.
 */
export class VisualModel {
  constructor(q,{depth=8,representatives="teichmuller"}={}) {
    if (q<2 || !Number.isSafeInteger(q)) throw new RangeError("invalid alphabet size");
    Object.assign(this,{q,depth,representatives});
    this.ratio=Math.min(0.28,Math.sin(Math.PI/q)*0.29);
    this.rootRadius=Math.sin(Math.PI/(q+1))*0.30;
  }
  supportedPrimes(p) { return Number.isSafeInteger(p) && isPrime(BigInt(p)); }
  embedPoint(point) {
    if (typeof point.chart==="function") {
      const [chart,value]=point.chart(), n=Math.min(this.depth,value.precision);
      point={chart,digits:[...point.field.digits(value,n,this.representatives)].map(Number)};
    }
    const {q,ratio}=this, {digits,chart}=point;
    const branch=chart?q:digits[0]??0, angle=TAU*branch/(q+1)-Math.PI/2;
    let x=0.83*Math.cos(angle),y=0.83*Math.sin(angle),radius=this.rootRadius;
    for (let i=1;i<digits.length;i++) {
      const t=TAU*digits[i]/q+angle+i*0.73;
      x+=radius*0.60*Math.cos(t);
      y+=radius*0.60*Math.sin(t);
      radius*=ratio;
    }
    return {x,y,radius,branch};
  }
  buildBackdrop(level=2,max=450) {
    const result=[];
    const visit=(chart,digits)=>{
      const position=this.embedPoint({chart,digits});
      result.push({...position,level:digits.length});
      if(digits.length>=level || result.length+this.q>max) return;
      for(let i=0;i<this.q;i++) visit(chart,[...digits,i]);
    };
    for(let d=0;d<=this.q;d++) visit(d===this.q?1:0,[d===this.q?0:d]);
    return result;
  }
  sampleDomain(points) { return points.map(point=>({...this.embedPoint(point),id:point.classId})); }
  interpolate(a,b,t) { return {x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t}; }
  hitTest(index,x,y) { return index.nearest(x,y); }
}
