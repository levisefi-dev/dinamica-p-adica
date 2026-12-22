import {Camera2D} from "./camera2d.js";
import {downloadBlob} from "./download.js";
import {rgbCss} from "../projections/stereographic-inversion.js";

function smoothstep(s) {
  const u=s<0?0:s>1?1:s;
  return u*u*(3-2*u);
}

function timeToStep(t,nIters,dwell=0.14) {
  if(nIters<=0) return {k:0,u:0,moving:false};
  const tc=t<0?0:t>nIters?nIters:t;
  if(tc>=nIters) return {k:nIters-1,u:1,moving:false};
  const k=Math.floor(tc), frac=tc-k;
  if(frac<=dwell) return {k,u:0,moving:false};
  return {k,u:smoothstep((frac-dwell)/(1-dwell)),moving:true};
}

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
      bgDirty:true,frameId:null,step:0,animTime:0,lastFrameTime:null,selected:null,
      layers:{backdrop:true,trails:true,labels:true},
      scene:{mode:"holder",backdrop:[],vertices:[],orbit:[],flow:null,labels:[],limit:1.2,r0:0.25,interpolate:null},
      index:new ScreenIndex(),pointers:new Map()});
    this.context=canvas.getContext("2d");
    this.bgCanvas=canvas.ownerDocument?.createElement?.("canvas")??null;
    this.bgContext=this.bgCanvas?.getContext?.("2d")??null;
    this.observer=new ResizeObserver(()=>this.resize());
    this.observer.observe(canvas);
    this.bindPointers();
    this.resize();
  }
  resize() {
    const {width,height}=this.canvas.getBoundingClientRect();
    this.pixelRatio=Math.min(window.devicePixelRatio||1,2);
    const pw=Math.max(1,Math.round(width*this.pixelRatio));
    const ph=Math.max(1,Math.round(height*this.pixelRatio));
    this.canvas.width=pw; this.canvas.height=ph;
    if(this.bgCanvas) { this.bgCanvas.width=pw; this.bgCanvas.height=ph; }
    this.camera.fit(width,height);
    this.bgDirty=true;
    this.invalidate();
  }
  setScene(scene,{resetView=false}={}) {
    const modeChanged=scene.mode!==this.scene.mode || scene.limit!==this.scene.limit;
    this.scene={mode:"holder",backdrop:[],vertices:[],orbit:[],flow:null,labels:[],limit:1.2,r0:0.25,interpolate:null,...scene};
    if(modeChanged || resetView) {
      this.camera.configure({limit:this.scene.limit??1.2,ySign:this.scene.mode==="stereo"?-1:1});
      this.camera.reset("all",this.scene.r0??0.25);
    }
    this.bgDirty=true;
    this.invalidate();
  }
  setLayers(patch) {
    if(patch.backdrop!==undefined && patch.backdrop!==this.layers.backdrop) this.bgDirty=true;
    this.layers={...this.layers,...patch};
    this.invalidate();
  }
  resetCamera(mode="all") {
    this.camera.reset(mode,this.scene.r0??0.25);
    this.bgDirty=true;
    this.invalidate();
  }
  setSelection(id) { this.selected=id; this.invalidate(); }
  setStep(step) {
    this.step=step;
    if(!this.playing) this.animTime=step;
    this.invalidate();
  }
  setPlaying(playing) {
    if (this.playing===playing) return;
    this.playing=playing; this.lastFrameTime=null;
    if (playing) {
      this.animTime=this.step;
      this.queue();
    } else {
      this.animTime=this.step;
      if (!this.dirty && this.frameId!==null) {
        cancelAnimationFrame(this.frameId); this.frameId=null;
      }
    }
  }
  invalidate() { this.dirty=true; this.queue(); }
  queue() {
    if (this.frameId===null) this.frameId=requestAnimationFrame(time=>this.frame(time));
  }
  frame(time) {
    this.frameId=null;
    if (this.playing) {
      if (this.lastFrameTime===null) this.lastFrameTime=time;
      const dt=Math.min(0.08,Math.max(0,(time-this.lastFrameTime)/1000));
      this.lastFrameTime=time;
      const maxSteps=Math.max(0,(this.scene.flow?.steps??this.scene.orbit.length)-1);
      if(maxSteps>0) {
        const prevStep=Math.floor(this.animTime);
        this.animTime+=dt*0.95;
        if(this.animTime>maxSteps+0.45) this.animTime=0;
        const clamped=Math.min(maxSteps,Math.floor(this.animTime));
        if(clamped!==prevStep) this.onStep(clamped);
        this.dirty=true;
      }
    }
    if (this.dirty) { this.dirty=false; this.draw(); }
    if (this.pendingHover) {
      const {x,y}=this.pendingHover;
      this.pendingHover=null;
      this.onHover(this.index.nearest(x,y));
    }
    if (this.playing||this.dirty) this.queue();
  }
  rebuildBackdrop(g=this.bgContext,r=this.pixelRatio) {
    if(!g) return;
    const c=this.camera, {backdrop,mode}=this.scene;
    const scale=c.scale, sx0=c.width/2-c.x*scale, sy0=c.height/2-c.ySign*c.y*scale;
    g.setTransform(r,0,0,r,0,0);
    g.fillStyle=mode==="stereo"?"#050a0e":"#0e2028";
    g.fillRect(0,0,c.width,c.height);
    if(!this.layers.backdrop) { if(g===this.bgContext) this.bgDirty=false; return; }
    if(mode==="stereo") {
      g.lineWidth=0.9;
      for(let i=0;i<backdrop.length;i++) {
        const p=backdrop[i];
        const sx=sx0+p.x*scale, sy=sy0+c.ySign*p.y*scale, sr=p.radius*scale;
        if(sr<0.45) continue;
        if(sx+sr<-4 || sx-sr>c.width+4 || sy+sr<-4 || sy-sr>c.height+4) continue;
        g.strokeStyle=rgbCss(p.rgb,p.layer==="inf"?0.26:0.34);
        g.beginPath(); g.arc(sx,sy,sr,0,2*Math.PI); g.stroke();
      }
    } else {
      for(let level=1;level<=2;level++) {
        g.beginPath();
        for(const p of backdrop) {
          if(p.level!==level) continue;
          const x=sx0+p.x*scale, y=sy0+c.ySign*p.y*scale, size=Math.max(1.5,p.radius*scale);
          g.moveTo(x+size,y); g.arc(x,y,size,0,2*Math.PI);
        }
        g.fillStyle=level===1?"#102b32":"#17414a";
        g.strokeStyle=level===1?"#24505b":"#255561";
        g.lineWidth=1; g.fill(); g.stroke();
      }
    }
    if(g===this.bgContext) this.bgDirty=false;
  }
  draw(g=this.context,r=this.pixelRatio) {
    const c=this.camera, {mode,vertices,orbit,flow,labels,interpolate}=this.scene;
    const scale=c.scale, sx0=c.width/2-c.x*scale, sy0=c.height/2-c.ySign*c.y*scale;
    if(g===this.context && this.bgCanvas && this.bgContext) {
      if(this.bgDirty) this.rebuildBackdrop(this.bgContext,r);
      g.setTransform(1,0,0,1,0,0);
      g.drawImage(this.bgCanvas,0,0);
      g.setTransform(r,0,0,r,0,0);
    } else {
      this.rebuildBackdrop(g,r);
    }

    const toX=wx=>sx0+wx*scale, toY=wy=>sy0+c.ySign*wy*scale;
    const lerp=interpolate??((x0,y0,x1,y1,u)=>[x0+(x1-x0)*u,y0+(y1-y0)*u]);

    // Region & infinity lobe labels (stereographic mode)
    if(mode==="stereo" && this.layers.labels && labels.length) {
      g.font="600 11px Inter, system-ui, sans-serif";
      g.textAlign="center"; g.textBaseline="middle";
      g.globalAlpha=0.82;
      for(const lb of labels) {
        const sx=toX(lb.x), sy=toY(lb.y);
        if(sx<-40||sx>c.width+40||sy<-20||sy>c.height+20) continue;
        g.fillStyle=lb.color;
        g.fillText(lb.text,sx,sy);
      }
      g.globalAlpha=1;
    }

    const index=new ScreenIndex();
    let highlight=null;

    // Simultaneous multi-ball flow swarm (when available)
    if(flow && flow.nPts>0) {
      const nPts=flow.nPts, nIters=Math.max(0,flow.steps-1);
      const tVal=this.playing?this.animTime:Math.min(this.step,nIters);
      const {k,u,moving}=timeToStep(tVal,nIters,0.14);
      const off0=k*nPts, off1=Math.min(nIters,k+1)*nPts;
      const denseScale=nPts>1400?0.78:nPts>700?0.88:1.0;

      // 1. Curved motion trails during animation
      if(this.layers.trails && moving && u>0.015) {
        const tailSteps=nPts>1200?4:6, uSpan=0.28;
        g.lineCap="round"; g.lineWidth=nPts>1200?0.95:1.25;
        for(let i=0;i<nPts;i++) {
          if(flow.exhausted[off0+i] || flow.exhausted[off1+i]) continue;
          const inf0=flow.atInf[off0+i]===1, inf1=flow.atInf[off1+i]===1;
          if(inf0 && inf1) continue;
          const alpha=inf0?u:inf1?1-u:1;
          if(alpha<0.04) continue;
          const x0=flow.re[off0+i], y0=flow.im[off0+i], x1=flow.re[off1+i], y1=flow.im[off1+i];
          if(Math.hypot(x1-x0,y1-y0)<0.05) continue;
          const uStart=Math.max(0,u-uSpan), rgb=flow.rgb[i];
          let [wx,wy]=lerp(x0,y0,x1,y1,uStart);
          let px=toX(wx), py=toY(wy);
          for(let s=1;s<=tailSteps;s++) {
            const us=uStart+((u-uStart)*s)/tailSteps;
            [wx,wy]=lerp(x0,y0,x1,y1,us);
            const sx=toX(wx), sy=toY(wy);
            if(Math.hypot(sx-px,sy-py)<260) {
              g.strokeStyle=rgbCss(rgb,0.34*alpha*Math.pow(s/tailSteps,1.5));
              g.beginPath(); g.moveTo(px,py); g.lineTo(sx,sy); g.stroke();
            }
            px=sx; py=sy;
          }
        }
      }

      // 2. Glowing particles, halos and scaled rings
      for(let i=0;i<nPts;i++) {
        if(flow.exhausted[off0+i]) continue;
        const inf0=flow.atInf[off0+i]===1, inf1=flow.atInf[off1+i]===1 || flow.exhausted[off1+i]===1;
        const alpha=inf0&&inf1?0:inf0?u:inf1?1-u:1;
        if(alpha<0.025) continue;
        const x0=flow.re[off0+i], y0=flow.im[off0+i], x1=flow.re[off1+i], y1=flow.im[off1+i];
        const [wx,wy]=u===0?[x0,y0]:u===1?[x1,y1]:lerp(x0,y0,x1,y1,u);
        const r0=flow.rad[off0+i], r1=flow.rad[off1+i];
        const wr=r0>1e-6&&r1>1e-6?Math.exp((1-u)*Math.log(r0)+u*Math.log(r1)):(1-u)*r0+u*r1;
        const sx=toX(wx), sy=toY(wy);
        if(sx<-40||sx>c.width+40||sy<-40||sy>c.height+40) continue;
        const cid=flow.classIds[i];
        if(cid!==null) index.add({id:cid,x:sx,y:sy});
        const sr=wr*scale, rgb=flow.rgb[i], coreRgb=flow.coreRgb[i];
        const dim=this.selected!==null && cid!==this.selected?0.50:1.0;

        if(mode==="stereo" && sr>=3.2 && sr<=80) {
          g.strokeStyle=rgbCss(rgb,0.68*alpha*dim);
          g.lineWidth=0.9;
          g.beginPath(); g.arc(sx,sy,sr,0,2*Math.PI); g.stroke();
        }
        const coreR=Math.max(1.5,Math.min(4.2,(1.15+Math.sqrt(Math.max(wr,0))*3.8)*denseScale));
        g.fillStyle=rgbCss(rgb,0.24*alpha*dim);
        g.beginPath(); g.arc(sx,sy,coreR*2.05,0,2*Math.PI); g.fill();
        g.fillStyle=rgbCss(coreRgb,0.92*alpha*dim);
        g.beginPath(); g.arc(sx,sy,coreR,0,2*Math.PI); g.fill();
      }
    }

    // Graph-class representative vertices (always indexed for selection)
    const batches=new Map();
    for (const p of vertices) {
      if(p.atInf) continue;
      const x=toX(p.x), y=toY(p.y), color=p.color??"#7edac9";
      index.add({id:p.id,x,y});
      if (p.id===this.selected) highlight={x,y};
      if(!flow || flow.nPts===0) {
        if(!batches.has(color)) batches.set(color,[]);
        batches.get(color).push(x,y);
      }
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

    // Highlighted certified orbit of the selected/initial point
    if (orbit.length) {
      const n=Math.min(this.step,orbit.length-1);
      g.save();
      g.strokeStyle="rgba(255, 214, 102, 0.88)";
      g.lineWidth=2.0;
      g.setLineDash([5,4]);
      for (let i=0;i<n;i++) {
        const a=orbit[i], b=orbit[i+1];
        if(a.atInf && b.atInf) continue;
        g.beginPath();
        for(let j=0;j<=14;j++) {
          const [wx,wy]=lerp(a.x,a.y,b.x,b.y,j/14);
          const sx=toX(wx), sy=toY(wy);
          if(j) g.lineTo(sx,sy); else g.moveTo(sx,sy);
        }
        g.stroke();
      }
      g.setLineDash([]);
      for(let i=0;i<=n;i++) {
        const p=orbit[i];
        if(p.atInf) continue;
        const sx=toX(p.x), sy=toY(p.y);
        g.fillStyle=i===0?"#ffffff":"#ffd166";
        g.strokeStyle="#000000"; g.lineWidth=1.4;
        g.beginPath(); g.arc(sx,sy,i===0?4.8:i===n?4.4:3.2,0,2*Math.PI);
        g.fill(); g.stroke();
      }
      g.restore();
    }
    if (highlight) this.marker(g,highlight.x,highlight.y,8,"#f7f0e2");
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
      this.bgDirty=true;
      this.invalidate();
    },{passive:false});
    el.addEventListener("pointerdown",event=>{
      if (this.pointers.size>=2) return;
      el.setPointerCapture(event.pointerId);
      const p=pos(event);
      this.pointers.set(event.pointerId,{...p,startX:p.x,startY:p.y});
      this.dragged=this.pointers.size!==1;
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
      if(this.dragged) { this.bgDirty=true; this.invalidate(); }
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
