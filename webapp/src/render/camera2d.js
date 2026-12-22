export class Camera2D {
  constructor() { this.x=0; this.y=0; this.zoom=1; this.fit(1,1); }
  fit(width,height) {
    this.width=width; this.height=height;
    this.base=Math.min(width,height)*0.41;
  }
  get scale() { return this.base*this.zoom; }
  worldToScreen(x,y) { return {x:this.width/2+(x-this.x)*this.scale,y:this.height/2+(y-this.y)*this.scale}; }
  screenToWorld(x,y) { return {x:this.x+(x-this.width/2)/this.scale,y:this.y+(y-this.height/2)/this.scale}; }
  panByScreenDelta(dx,dy) { this.x-=dx/this.scale; this.y-=dy/this.scale; }
  zoomAtScreen(factor,x,y) {
    const before=this.screenToWorld(x,y);
    this.zoom=Math.min(96,Math.max(0.55,this.zoom*factor));
    const after=this.screenToWorld(x,y);
    this.x+=before.x-after.x; this.y+=before.y-after.y;
  }
  reset() { this.x=0; this.y=0; this.zoom=1; }
}
