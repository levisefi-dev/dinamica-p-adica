export class Camera2D {
  constructor() { this.x=0; this.y=0; this.zoom=1; this.limit=1.2; this.ySign=1; this.fit(1,1); }
  configure({limit=1.2,ySign=1}={}) {
    this.limit=limit; this.ySign=ySign;
    this.fit(this.width,this.height);
  }
  fit(width,height) {
    this.width=width; this.height=height;
    this.base=(Math.min(width,height)*0.485)/this.limit;
  }
  get scale() { return this.base*this.zoom; }
  worldToScreen(x,y) {
    return {
      x:this.width/2+(x-this.x)*this.scale,
      y:this.height/2+this.ySign*(y-this.y)*this.scale,
    };
  }
  screenToWorld(x,y) {
    return {
      x:this.x+(x-this.width/2)/this.scale,
      y:this.y+this.ySign*(y-this.height/2)/this.scale,
    };
  }
  panByScreenDelta(dx,dy) {
    this.x-=dx/this.scale;
    this.y-=this.ySign*dy/this.scale;
  }
  zoomAtScreen(factor,x,y) {
    const before=this.screenToWorld(x,y);
    this.zoom=Math.min(96,Math.max(0.45,this.zoom*factor));
    const after=this.screenToWorld(x,y);
    this.x+=before.x-after.x;
    this.y+=before.y-after.y;
  }
  reset(mode="all",r0=0.25) {
    this.x=0; this.y=0;
    this.zoom=mode==="ok" && this.limit>2?this.limit/(1.0+r0+0.55):1;
  }
}
