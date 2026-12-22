import {Camera2D} from "./camera2d.js";
import {downloadBlob} from "./download.js";

class ScreenIndex {
  constructor(cell=24) { this.cell=cell; this.cells=new Map(); }
  add(point) {
    const key=`${Math.floor(point.x/this.cell)},${Math.floor(point.y/this.cell)}`;
    if (!this.cells.has(key)) this.cells.set(key,[]);
    this.cells.get(key).push(point);
  }
  nearest(x,y) {
    const i=Math.floor(x/this.cell), j=Math.floor(y/this.cell);
    let min=16**2, best=null;
    for (let a=i-1;a<=i+1;a++) for (let b=j-1;b<=j+1;b++) {
      for (const p of this.cells.get(`${a},${b}`)??[]) {
        const d=(x-p.x)**2+(y-p.y)**2;
        if(d<min) { min=d; best=p; }
      }
    }
    return best?.id??null;
  }
}

export class DynamicsRenderer {
  constructor(canvas,{onHover=()=>{},onSelect=()=>{},onStep=()=>{}}={}) {
    Object.assign(this,{canvas,onHover,onSelect,onStep,camera:new Camera2D(),playing:false,dirty:false,
      frameId:null,step:0,scene:{backdrop:[],vertices:[],orbit:[]},index:new ScreenIndex(),pointers:new Map()});
    this.context=canvas.getContext("2d");
    this.observer=new ResizeObserver(()=>this.resize());
    this.observer.observe(canvas);
    this.bindPointers();
    this.resize();
  }
  resize() {
    const {width,height}=this.canvas.getBoundingClientRect();
    this.pixelRatio=Math.min(window.devicePixelRatio||1,2);
    this.canvas.width=Math.max(1,Math.round(width*this.pixelRatio));
    this.canvas.height=Math.max(1,Math.round(height*this.pixelRatio));
    this.camera.fit(width,height);
    this.invalidate();
  }
  setScene(scene) { this.scene=scene; this.invalidate(); }
  setSelection(id) { this.selected=id; this.invalidate(); }
  setStep(step) { this.step=step; this.invalidate(); }
  setPlaying(playing) {
    if (this.playing===playing) return;
    this.playing=playing; this.time=null;
    if (playing) this.queue();
    else if (!this.dirty && this.frameId!==null) {
      cancelAnimationFrame(this.frameId); this.frameId=null;
    }
  }
  invalidate() { this.dirty=true; this.queue(); }
  queue() {
    if (this.frameId===null) this.frameId=requestAnimationFrame(time=>this.frame(time));
  }
  frame(time) {
    this.frameId=null;
    if (this.playing && this.time===null) this.time=time;
    if (this.playing && time-this.time>=460) {
      this.time=time; this.onStep(); this.dirty=true;
    }
    if (this.dirty) { this.dirty=false; this.draw(); }
    if (this.pendingHover) {
      const {x,y}=this.pendingHover;
      this.pendingHover=null;
      this.onHover(this.index.nearest(x,y));
    }
    if (this.playing||this.dirty) this.queue();
  }
  draw(g=this.context,r=this.pixelRatio) {
    const c=this.camera, {backdrop,vertices,orbit}=this.scene;
    const sx=c.width/2-c.x*c.scale, sy=c.height/2-c.y*c.scale;
    g.setTransform(r,0,0,r,0,0);
    g.clearRect(0,0,c.width,c.height);
    for (let level=1;level<=2;level++) {
      g.beginPath();
      for (const p of backdrop) {
        if (p.level!==level) continue;
        const x=sx+p.x*c.scale,y=sy+p.y*c.scale,size=Math.max(1.5,p.radius*c.scale);
        g.moveTo(x+size,y); g.arc(x,y,size,0,2*Math.PI);
      }
      g.fillStyle=level===1?"#102b32":"#17414a";
      g.strokeStyle=level===1?"#24505b":"#255561";
      g.lineWidth=1; g.fill(); g.stroke();
    }
    const index=new ScreenIndex(), batches=new Map();
    let highlight=null;
    for (const p of vertices) {
      const x=sx+p.x*c.scale,y=sy+p.y*c.scale,color=p.color??"#7edac9";
      index.add({id:p.id,x,y});
      if (p.id===this.selected) highlight={x,y};
      if(!batches.has(color)) batches.set(color,[]);
      batches.get(color).push(x,y);
    }
    if (g===this.context) this.index=index;
    for(const [color,positions] of batches) {
      g.beginPath();
      for(let i=0;i<positions.length;i+=2) {
        const x=positions[i],y=positions[i+1];
        g.moveTo(x+3,y); g.arc(x,y,3,0,2*Math.PI);
      }
      g.fillStyle=color; g.fill();
    }
    if (orbit.length) {
      const n=Math.min(this.step,orbit.length-1);
      g.beginPath();
      for (let i=0;i<=n;i++) {
        const p=orbit[i], x=sx+p.x*c.scale,y=sy+p.y*c.scale;
        if (i) g.lineTo(x,y); else g.moveTo(x,y);
      }
      g.strokeStyle="#f4bb78"; g.lineWidth=1.8; g.stroke();
      const p=orbit[n];
      this.marker(g,sx+p.x*c.scale,sy+p.y*c.scale,5,"#f7bd76");
    }
    if (highlight) this.marker(g,highlight.x,highlight.y,7,"#f7f0e2");
  }
  marker(g,x,y,r,color) {
    g.beginPath(); g.arc(x,y,r,0,2*Math.PI);
    g.strokeStyle=color; g.lineWidth=2; g.stroke();
  }
  exportPNG() {
    const canvas=this.canvas.ownerDocument.createElement("canvas"), scale=2;
    const {width,height}=this.camera;
    canvas.width=Math.max(1,Math.round(width*scale));
    canvas.height=Math.max(1,Math.round(height*scale));
    const g=canvas.getContext("2d");
    this.draw(g,scale);
    g.globalCompositeOperation="destination-over";
    g.fillStyle="#0e2028";
    g.fillRect(0,0,width,height);
    return new Promise((resolve,reject)=>canvas.toBlob(blob=>{
      if (!blob) { reject(new Error("No se pudo generar el PNG.")); return; }
      downloadBlob(blob,"fractal-p-adico.png");
      resolve();
    },"image/png"));
  }
  bindPointers() {
    const el=this.canvas, pos=event=>{
      const r=el.getBoundingClientRect();
      return {x:event.clientX-r.left,y:event.clientY-r.top};
    };
    const midpoint=()=>{
      const [a,b]=this.pointers.values();
      if (!b) return null;
      return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.hypot(a.x-b.x,a.y-b.y)};
    };
    el.addEventListener("wheel",event=>{
      event.preventDefault();
      const p=pos(event);
      this.camera.zoomAtScreen(Math.exp(-Math.max(-250,Math.min(250,event.deltaY))*0.002),p.x,p.y);
      this.invalidate();
    },{passive:false});
    el.addEventListener("pointerdown",event=>{
      if (this.pointers.size>=2) return;
      el.setPointerCapture(event.pointerId);
      const p=pos(event);
      this.pointers.set(event.pointerId,{...p,startX:p.x,startY:p.y});
      if(this.pointers.size===1) this.dragged=false;
      else this.dragged=true;
    });
    el.addEventListener("pointermove",event=>{
      const p=pos(event), previous=this.pointers.get(event.pointerId);
      if (!previous) { this.pendingHover=p; this.queue(); return; }
      this.dragged ||= Math.hypot(p.x-previous.startX,p.y-previous.startY)>4;
      const before=midpoint();
      this.pointers.set(event.pointerId,{...previous,...p});
      const after=midpoint();
      if (before&&after) {
        this.camera.panByScreenDelta(after.x-before.x,after.y-before.y);
        if(before.d>0 && after.d>0) this.camera.zoomAtScreen(after.d/before.d,after.x,after.y);
      } else if (this.dragged) this.camera.panByScreenDelta(p.x-previous.x,p.y-previous.y);
      if(this.dragged) this.invalidate();
    });
    const end=event=>{
      if (!this.pointers.delete(event.pointerId)) return;
      if (event.type==="pointerup" && !this.dragged) {
        const p=pos(event); this.onSelect(this.index.nearest(p.x,p.y));
      }
    };
    for (const type of ["pointerup","pointercancel","lostpointercapture"]) el.addEventListener(type,end);
    el.addEventListener("pointerleave",()=>{this.pendingHover=null; this.onHover(null);});
  }
}
