const SVG="http://www.w3.org/2000/svg";
const TAU=2*Math.PI;

function element(tag,attrs={},text=null) {
  const node=document.createElementNS(SVG,tag);
  for (const [name,value] of Object.entries(attrs)) node.setAttribute(name,value);
  if (text!==null) node.textContent=text;
  return node;
}

export function cycleBackboneLayout(graph) {
  const {cycles,points,incoming,depths}=graph;
  const size=points.length, positions=Array(size), counts=Array(size).fill(1);
  // Count each subtree in one reverse traversal of its incoming edges.
  const order=cycles.flat();
  for (let i=0;i<order.length;i++) for(const child of incoming[order[i]])
    if(depths[child]>0) order.push(child);
  for (let i=order.length-1;i>=0;i--) {
    const v=order[i];
    if(depths[v]>0) counts[graph.successors[v]]+=counts[v];
  }
  const cols=Math.min(3,Math.ceil(Math.sqrt(cycles.length))), width=cols*250, height=Math.ceil(cycles.length/cols)*240;
  cycles.forEach((cycle,component)=>{
    const x=(component%cols)*250+125,y=Math.floor(component/cols)*240+120;
    const span=TAU/cycle.length, radius=cycle.length===1?0:Math.min(53,19+2*cycle.length);
    const stack=[];
    cycle.forEach((v,i)=>{
      const angle=-Math.PI/2+i*span;
      positions[v]={x:x+radius*Math.cos(angle),y:y+radius*Math.sin(angle),cycle:true};
      stack.push({v,start:angle-span*0.44,end:angle+span*0.44});
    });
    while(stack.length) {
      const {v,start,end}=stack.pop();
      const children=incoming[v].filter(i=>depths[i]>0);
      let a=start;
      for(const child of children) {
        const b=a+(end-start)*counts[child]/(counts[v]-1),theta=(a+b)*0.5;
        const r=radius+(105-radius)*(1-0.70**depths[child]);
        positions[child]={x:x+r*Math.cos(theta),y:y+r*Math.sin(theta),cycle:false};
        stack.push({v:child,start:a,end:b}); a=b;
      }
    }
  });
  return {width,height,positions};
}

export function transitionLayout(graph) {
  // Iterative Kosaraju keeps long chains off the call stack.
  const n=graph.points.length, out=Array.from({length:n},()=>[]), incoming=out.map(()=>[]);
  for(const {source,target} of graph.edges) { out[source].push(target); incoming[target].push(source); }
  const seen=new Uint8Array(n),order=[];
  for(let v=0;v<n;v++) {
    if(seen[v]) continue;
    const stack=[[v,0]]; seen[v]=1;
    while(stack.length) {
      const top=stack.at(-1), next=out[top[0]][top[1]++];
      if(next===undefined) {order.push(top[0]);stack.pop();}
      else if(!seen[next]) {seen[next]=1;stack.push([next,0]);}
    }
  }
  const components=[], ids=new Int32Array(n).fill(-1);
  for(let i=order.length-1;i>=0;i--) {
    const root=order[i];
    if(ids[root]>=0) continue;
    const stack=[root], group=[]; ids[root]=components.length;
    while(stack.length) {
      const v=stack.pop();group.push(v);
      for(const u of incoming[v]) if(ids[u]<0) {ids[u]=ids[v];stack.push(u);}
    }
    components.push(group);
  }
  const positions=Array(n),cols=Math.min(4,Math.ceil(Math.sqrt(components.length)));
  components.forEach((component,i)=>{
    const x=(i%cols)*180+90,y=Math.floor(i/cols)*155+77;
    const r=component.length===1?0:58;
    component.forEach((v,j)=>{
      const a=TAU*j/component.length-Math.PI/2;
      positions[v]={x:x+r*Math.cos(a),y:y+r*Math.sin(a),cycle:component.length>1 || out[v].includes(v)};
    });
  });
  return {width:cols*180,height:Math.ceil(components.length/cols)*155,positions};
}

export class FunctionalGraphSVG {
  constructor(svg,{onHover,onSelect}) {
    Object.assign(this,{svg,onHover,onSelect,nodes:[],selected:null});
    svg.addEventListener("pointerover",event=>{
      const id=event.target.closest("[data-point]")?.dataset.point;
      if (id!==undefined) this.onHover(Number(id));
    });
    svg.addEventListener("pointerleave",()=>this.onHover(null));
    svg.addEventListener("focusin",event=>{
      const id=event.target.closest("[data-point]")?.dataset.point;
      if (id!==undefined) this.onHover(Number(id));
    });
    svg.addEventListener("click",event=>this.choose(event));
    svg.addEventListener("keydown",event=>{if(["Enter"," "].includes(event.key)) this.choose(event);});
  }
  choose(event) {
    const id=event.target.closest("[data-point]")?.dataset.point;
    if (id!==undefined) {event.preventDefault();this.onSelect(Number(id));}
  }
  setGraph(graph) {
    this.svg.replaceChildren(); this.nodes=[]; this.selected=null;
    if (!graph) return;
    const bad=Boolean(graph.edges), layout=bad?transitionLayout(graph):cycleBackboneLayout(graph);
    const {positions,width,height}=layout;
    this.svg.setAttribute("viewBox",`0 0 ${width} ${height}`);
    this.svg.append(element("title",{},"Grafo sobre clases proyectivas"));
    this.svg.append(element("rect",{width,height,fill:"#0e2028"}));
    const defs=element("defs");
    const colors=["#689194","#d2a268","#78d7c2"];
    colors.forEach((color,i)=>{
      const marker=element("marker",{id:`edge-arrow-${i}`,viewBox:"0 0 7 7",refX:6,refY:3.5,markerWidth:5,markerHeight:5,orient:"auto"});
      marker.append(element("path",{d:"M 0 0 L 7 3.5 L 0 7 z",fill:color}));
      defs.append(marker);
    });
    this.svg.append(defs);
    const edges=bad?graph.edges:graph.successors.map((target,source)=>({source,target}));
    const edgeLayer=element("g",{fill:"none","stroke-width":1.25});
    for (const {source,target,weight,scope,sample} of edges) {
      const a=positions[source],b=positions[target], dx=b.x-a.x,dy=b.y-a.y;
      const d=Math.hypot(dx,dy);
      const path=source===target?`M${a.x-4} ${a.y-5} C${a.x-21} ${a.y-29}, ${a.x+21} ${a.y-29}, ${a.x+4} ${a.y-6}`:
        `M${a.x} ${a.y} Q${(a.x+b.x)/2-dy*0.13} ${(a.y+b.y)/2+dx*0.13} ${b.x-dx*7/Math.max(1,d)} ${b.y-dy*7/Math.max(1,d)}`;
      const color=scope==="GEOMETRIC_CP"?1:scope==="K_CERTIFIED"||a.cycle&&b.cycle?2:0;
      const line=element("path",{d:path,stroke:colors[color],"marker-end":`url(#edge-arrow-${color})`});
      if (scope) {
        if(color===1) line.setAttribute("stroke-dasharray","3 2");
        line.append(element("title",{},`${source} → ${target} · peso ${weight} en ${sample} · ${scope==="K_CERTIFIED"?"testigo en K":"geométrica (ℂₚ)"}`));
      }
      edgeLayer.append(line);
    }
    this.svg.append(edgeLayer);
    const layer=element("g");
    positions.forEach(({x,y,cycle},id)=>{
      const label=graph.points[id].label;
      const g=element("g",{"data-point":id,tabindex:0,role:"button","aria-label":label});
      const dot=element("circle",{cx:x,cy:y,r:cycle?5.8:4.2,fill:cycle?"#78d7c2":"#8ca4ac",stroke:"#0e2028","stroke-width":1.5});
      g.append(dot,element("title",{},label));
      if (graph.points.length<=24) g.append(element("text",{x:x+8,y:y-8,fill:"#e5eeea","font-size":10,"font-family":"monospace"},label.length<=20?label:String(id)));
      this.nodes.push(dot); layer.append(g);
    });
    this.svg.append(layer);
  }
  select(id) {
    this.nodes[this.selected]?.setAttribute("stroke","#0e2028");
    this.selected=id;
    this.nodes[id]?.setAttribute("stroke","#ffbd72");
  }
  export() {
    if(!this.nodes.length) return;
    const svg=this.svg.cloneNode(true);
    svg.setAttribute("xmlns",SVG);
    const url=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)],{type:"image/svg+xml"}));
    const link=document.createElement("a");link.href=url;link.download="grafo-p-adico.svg";link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
}
