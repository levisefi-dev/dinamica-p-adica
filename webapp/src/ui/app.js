import {isPrime} from "../core/field.js";
import {LIMITS} from "../core/engines/bigint-engine.js";
import {encodeExact,PROTOCOL_VERSION} from "../core/engines/interface.js";
import {parsePeriodicStart} from "../core/dynamics.js";
import {parseAST} from "../core/latex-parser.js";
import {ProjectiveChart} from "../projections/chart.js";
import {VisualModel} from "../projections/fractal-model.js";
import {COLOR_SCHEMES,StereographicInversionModel,colorForBall} from "../projections/stereographic-inversion.js";
import {DynamicsRenderer} from "../render/dynamics-renderer.js";
import {downloadBlob} from "../render/download.js";
import {FunctionalGraphSVG} from "../render/functional-graph-svg.js";
import {QuadraticRenderer,uniformResidue} from "../render/mandelbrot-renderer.js";
import {MathWorkerClient} from "../workers/client.js";
import {loadKatex,previewMath} from "./latex-ui.js";
import {composeWithInversion,parseExactJsonList,readDomain,readInteger,readMatrix} from "./inputs.js";
import {loadPresets} from "./presets.js";
import {DEFAULT_STATE,Store,fromURL,toURL} from "./store.js";

const modeTitles={dynamics:"Dinámica",reduction:"Buena reducción",quadratic:"Ciclos z²+c mod pᵏ"};
const imageNames={DISK:"Disco cerrado",OPEN_DISK:"Disco abierto",COMPLEMENT_OF_DISK:"Complemento de un disco abierto",
  COMPLEMENT_OF_CLOSED_DISK:"Complemento de un disco cerrado",ALL_P1:"Toda la recta proyectiva",
  ANNULUS:"Anillo",POINT:"Punto"};
const formatStatus={GRAPH_VERTEX_BUDGET_EXCEEDED:"El nivel supera el límite de 250 vértices.",
  GRAPH_EDGE_BUDGET_EXCEEDED:"La transición supera el presupuesto de aristas.",
  ANNULUS_NEWTON_BREAK:"El polígono de Newton cambia de pendiente dentro del anillo.",
  PRECISION_EXHAUSTED:"Precisión agotada al normalizar el punto.",
  PRECISION_BUDGET_EXCEEDED:"La serie no alcanza la precisión solicitada con el presupuesto disponible.",
  CYCLE_BUDGET_EXCEEDED:"Ciclo fuera del presupuesto de cálculo.",
  COMPUTATION_TIME_BUDGET_EXCEEDED:"El cálculo superó el tiempo disponible."};

function textFor(code) { return formatStatus[code]??code; }

export function mountApp(root=document) {
  const by=id=>root.getElementById(id), pick=selector=>[...root.querySelectorAll(selector)];
  const store=new Store(fromURL(new URL(location.href))), worker=new MathWorkerClient();
  const hover=id=>store.update({hover:id});
  let data=null, presets=[], orbitStart=null, experiment=null;
  const choose=id=>{
    if(id===null || !data?.graph?.points[id]) return;
    orbitStart=data.graph.points[id].start;
    const start=data.graph.points[id].originalLabel;
    store.update({selection:id,start,step:0,playing:false});
    by("start").value=start;
    calculate();
  };
  const dynamics=new DynamicsRenderer(by("fractal"),{onHover:hover,onSelect:choose,onStep:nextStep=>{
    const length=data?.itinerary.points.length??0;
    if(length>1) {
      const target=typeof nextStep==="number"?Math.min(length-1,Math.max(0,nextStep)):(store.state.step+1)%length;
      store.update({step:target});
    }
  }});
  const graph=new FunctionalGraphSVG(by("graph"),{onHover:hover,onSelect:choose});
  const quadratic=new QuadraticRenderer(by("quadratic-plot"),value=>{
    store.update({parameter:String(value)});
    by("parameter").value=String(value);
    calculate();
  });

  function updateModes() {
    const {mode}=store.state;
    for(const button of pick("[data-mode]")) {
      const selected=button.dataset.mode===mode;
      button.setAttribute("aria-selected",String(selected)); button.tabIndex=selected?0:-1;
    }
    for(const panel of pick("[data-panel]")) panel.hidden=panel.dataset.panel!==mode;
    by("map-controls").hidden=mode==="quadratic";
    by("active-title").textContent=modeTitles[mode];
  }

  function writeControls() {
    const state=store.state;
    for(const name of ["p","e","f_K","formula","a","b","c","level","precision","steps","start",
      "chartMode","center","zoomPower","digitMode","projection","colorScheme","density",
      "parameter","parameterLevel","domainKind","domainCenter","domainM","domainOuter"])
      by(name).value=String(state[name]);
    by("E").value=state.E?JSON.stringify(state.E):"";
    by("g").value=state.g?JSON.stringify(state.g):"";
    by("matrix").value=state.matrix.join(", ");
    by("syntax").value=state.formula.includes("\\")?"latex":"ascii";
    renderColorLegend(state.colorScheme);
    syncSinger();
    preview();
  }

  function renderColorLegend(schemeId) {
    const el=by("color-legend"), scheme=COLOR_SCHEMES[schemeId]??COLOR_SCHEMES.sectors;
    el.replaceChildren();
    for(const [swatch,label] of scheme.legend) {
      const item=root.createElement("span");
      item.className="swatch-item";
      const dot=root.createElement("i");
      dot.className="swatch";
      dot.style.background=swatch;
      item.append(dot,label);
      el.append(item);
    }
  }

  function syncSinger() {
    const enabled=by("preset").value==="singer_cycle" && by("formula").value.trim()==="(a*z+c)/z";
    by("singer-control").hidden=!enabled;
    const slider=by("singer-a-slider"), p=Number(by("p").value), a=Number(by("a").value);
    slider.max=String(Math.max(1,p-1));
    if(Number.isSafeInteger(a)&&a>=0&&a<p) slider.value=String(a);
  }

  function syncURL() { history.replaceState(null,"",toURL(store.state,location.href)); }

  function preview() {
    previewMath(by("formula-preview"),by("formula").value,by("syntax").value);
  }

  function failure(error) {
    if(error.name==="AbortError") return;
    by("status").dataset.state="error";
    by("status").textContent=textFor(error.message);
  }

  function showReduction(result) {
    for(const [name,info] of [["original",result.original],["conjugate",result.view]]) {
      by(`${name}-formula`).textContent=`(${info.numerator}) / (${info.denominator})`;
      by(`${name}-degree`).textContent=String(info.degree);
      by(`${name}-res`).textContent=String(info.resultantValuation);
      by(`${name}-res`).title=`Res = ${info.resultant}`;
      by(`${name}-reduction-degree`).textContent=String(info.reduction.degree);
      by(`${name}-reduced`).textContent=`(${info.reduction.numerator}) / (${info.reduction.denominator})`;
      by(`${name}-holes`).textContent=`gcd afín: ${info.reduction.gcd}${info.reduction.infinityHole?" · dirección ∞":""}`;
      by(`${name}-state`).textContent=info.good?"Buena reducción":"Mala reducción";
      by(`${name}-state`).dataset.good=String(info.good);
    }
    by("matrix-value").textContent=`[ ${result.gamma[0]}   ${result.gamma[1]} ;  ${result.gamma[2]}   ${result.gamma[3]} ]`;
    by("domain-result").textContent=result.domain?[
      imageNames[result.domain.kind],
      result.domain.center&&`Centro: ${result.domain.center}`,
      result.domain.m!==undefined&&`m = ${result.domain.m}`,
      result.domain.inner!==undefined&&`m interior = ${result.domain.inner}, m exterior = ${result.domain.outer}`,
      result.domain.degree!==null&&`Grado: ${result.domain.degree}`,
      result.domain.poleValuations?.length&&`Valuaciones de polos: ${result.domain.poleValuations.join(", ")}`,
      result.domain.scope==="GEOMETRIC_CP"&&"Imagen geométrica sobre ℂₚ",
    ].filter(Boolean).join(" · "):"";
  }

  function embedFlow(model,flow,colorScheme,q) {
    if(!flow || !flow.nPts) return null;
    const {nPts,steps,embedDepth,regions,sectors,colorV,classIds,charts,digits}=flow;
    const total=steps*nPts;
    const re=new Float64Array(total), im=new Float64Array(total), rad=new Float64Array(total);
    const atInf=new Uint8Array(total), exhausted=new Uint8Array(total);
    const rgb=new Array(nPts), coreRgb=new Array(nPts);
    for(let i=0;i<nPts;i++) {
      const c=colorForBall(colorScheme,regions[i],sectors[i],q,colorV[i]);
      rgb[i]=c;
      coreRgb[i]=[Math.min(255,Math.round(0.68*c[0]+82)),Math.min(255,Math.round(0.68*c[1]+82)),Math.min(255,Math.round(0.68*c[2]+82))];
    }
    const buf=new Array(embedDepth);
    for(let idx=0;idx<total;idx++) {
      const ch=charts[idx];
      if(ch===2) { exhausted[idx]=1; atInf[idx]=1; continue; }
      const base=idx*embedDepth;
      for(let j=0;j<embedDepth;j++) buf[j]=digits[base+j];
      const emb=model.embedPoint({chart:ch,digits:buf});
      re[idx]=emb.x; im[idx]=emb.y; rad[idx]=emb.radius??0;
      atInf[idx]=emb.atInf?1:0;
    }
    return {nPts,steps,re,im,rad,atInf,exhausted,rgb,coreRgb,classIds};
  }

  function renderVisualScene(result,{resetView=false}={}) {
    if(!result) return;
    const state=store.state;
    const q=Number(result.field.q), p=Number(result.field.p), f_K=Number(result.field.f_K);
    const isStereo=state.projection==="stereo";
    const model=isStereo?
      new StereographicInversionModel(q,{p,f_K,representatives:state.digitMode}):
      new VisualModel(q,{representatives:state.digitMode});
    const backdrop=isStereo?model.buildBackdrop({colorScheme:state.colorScheme}):model.buildBackdrop();
    const vertices=isStereo?model.sampleDomain(result.graph?.points??[],state.colorScheme):model.sampleDomain(result.graph?.points??[]);
    const orbit=result.itinerary.points.map(x=>model.embedPoint(x));
    const flow=embedFlow(model,result.flow,state.colorScheme,q);
    by("fractal-subtitle").textContent=isStereo?
      "Encaje estereográfico con inversión (lupa ℙ¹)":"Encaje proyectivo de Hölder en el plano";
    by("camera-ok").hidden=!isStereo;
    dynamics.setScene({
      mode:isStereo?"stereo":"holder",
      backdrop,
      vertices,
      orbit,
      flow,
      labels:isStereo?model.getLabelAnchors(state.colorScheme):[],
      limit:isStereo?model.limit:1.2,
      r0:isStereo?model.r0:0.25,
      interpolate:isStereo?(x0,y0,x1,y1,u)=>model.interpolate(x0,y0,x1,y1,u):null,
    },{resetView});
    renderColorLegend(state.colorScheme);
  }

  function showDynamics(result) {
    renderVisualScene(result);
    graph.setGraph(result.graph);
    by("graph-export").disabled=!result.graph;
    by("graph-summary").textContent=result.graphError?textFor(result.graphError):result.graph?.cycles?
      `${result.graph.points.length} clases · ${result.graph.cycles.length} ciclos`:
      result.graph?`${result.graph.points.length} bolas · ${result.graph.edges.length} transiciones`:"";
    by("graph-legend").hidden=!result.graph?.edges;
    by("orbit-error").textContent=result.itinerary.error?textFor(result.itinerary.error):"";
    by("field-value").textContent=`p = ${result.field.p}  ·  e = ${result.field.e}  ·  f = ${result.field.f_K}  ·  q = ${result.field.q}`;
    by("orbit-slider").max=String(Math.max(0,result.itinerary.points.length-1));
    showSelection(); showStep();
  }

  function showSelection() {
    const id=store.state.hover??store.state.selection;
    dynamics.setSelection(id);
    graph.select(id);
    const point=data?.graph?.points[id];
    const kind=data?.graph?.imageKinds?.[id];
    if (point) {
      const counts=data.graph.sourceSummary?.[id];
      const component=data.graph.components?.[id];
      const details=kind?` · ${imageNames[kind]} · ${counts.witnessed}/${counts.total} aristas con testigo en K`:
        ` · período ${data.graph.cycles[component].length} · ${data.graph.incoming[id].length} preimágenes · λ̄ = ${data.graph.cycleMultipliers[component]}`;
      by("selection-label").textContent=`Clase ${id} · ${point.label}${details}`;
    } else by("selection-label").textContent="Selecciona una clase para iniciar su órbita.";
  }

  function showStep() {
    const {step,playing}=store.state, point=data?.itinerary.points[step];
    dynamics.setStep(step); dynamics.setPlaying(playing);
    by("animate").textContent=playing?"Pausa":"Reproducir";
    by("orbit-slider").value=String(step);
    by("orbit-step-label").textContent=point?`Paso ${step} · ${point.label}`:`Paso ${step}`;
    by("orbit-precision").textContent=point&&Number.isFinite(point.precision)?
      `Precisión absoluta ${point.precision} · pérdida del paso ${data.itinerary.losses[step-1]??0}`:"";
    by("previous").disabled=step===0;
    by("next").disabled=!point || step>=data.itinerary.points.length-1;
  }

  async function calculate({withDomain=false}={}) {
    const state=store.state;
    const mode=state.mode;
    by("status").dataset.state="busy";
    by("status").textContent="Calculando…";
    try {
      const start=state.start;
      if(mode==="quadratic") {
        const result=await worker.execute("quadratic",{p:state.p,level:state.parameterLevel,c:state.parameter});
        quadratic.setSamples(state.p,state.parameterLevel,result.samples,result.selectedResidue);
        const cycle=result.selected;
        by("quadratic-summary").textContent=cycle.error?textFor(cycle.error):
          `Período ${cycle.period} · preperíodo ${cycle.tail} · λ ≡ ${cycle.multiplier} · módulo ${result.modulus}`;
        by("hensel-state").textContent=cycle.hensel==="HENSEL_CERTIFIED"?
          "Hensel certifica el levantamiento de este ciclo.":cycle.hensel==="HENSEL_NEARBY"?
            "Hensel certifica un punto periódico cercano.":cycle.hensel==="HENSEL_NOT_CERTIFIED"?
              "Este representante no satisface la desigualdad de Hensel.":"";
      } else {
        const input={
          field:{p:state.p,e:state.e,f_K:state.f_K,g:state.g,E:state.E},
          expression:state.formula,parameters:{a:state.a,b:state.b,c:state.c},chart:ProjectiveChart.request(state),
          start,startProjective:orbitStart,digitMode:state.digitMode,precision:state.precision,steps:state.steps,level:state.level,
          flow:{density:state.density},
          domain:withDomain?{kind:state.domainKind,center:state.domainCenter,m:state.domainM,outer:state.domainOuter}:null,
        };
        const result=await worker.execute("experiment",input);
        data=result;
        store.update({step:Math.min(state.step,Math.max(0,result.itinerary.points.length-1))});
        showDynamics(result); showReduction(result);
        experiment={version:PROTOCOL_VERSION,operation:"experiment",input,result};
        by("fractal-export").disabled=false;
        by("experiment-export").disabled=false;
      }
      if(mode==="quadratic") by("field-value").textContent=`p = ${state.p}  ·  k = ${state.parameterLevel}`;
      by("status").dataset.state="ready";
      by("status").textContent=mode==="quadratic"?"Cálculo modular":data.view.good?"Buena reducción":"Mala reducción";
      syncURL();
    } catch(error) { failure(error); }
  }

  function readControls() {
    const value=name=>by(name).value;
    const number=(name,min,max)=>readInteger(value(name),name,min,max);
    const p=number("p",2,LIMITS.prime);
    if(!isPrime(BigInt(p))) throw new Error("p debe ser primo.");
    const formula=value("formula").trim();
    parseAST(formula);
    const parameters={};
    for(const name of ["a","b","c"]) {
      const s=value(name).trim();
      if(!/^[+-]?\d{1,128}(?:\/[+-]?\d{1,128})?$/.test(s) || /\/[-+]?0+$/.test(s)) throw new Error(`El parámetro ${name} debe ser racional.`);
      parameters[name]=s;
    }
    const f_K=number("f_K",1,LIMITS.f_K);
    let digitMode=value("digitMode");
    if(digitMode==="balanced"&&(p===2||f_K!==1)) {digitMode="teichmuller";by("digitMode").value=digitMode;}
    const chartMode=value("chartMode"), start=value("start").trim();
    if(!["inf","∞"].includes(start) && !parsePeriodicStart(start,BigInt(p)**BigInt(f_K)))
      parseAST(start,{maxBytes:256});
    const matrix=chartMode==="matrix"?readMatrix(value("matrix")):store.state.matrix;
    return {p,e:number("e",1,LIMITS.e),f_K,g:parseExactJsonList(value("g"),"g"),
      E:parseExactJsonList(value("E"),"E"),formula,...parameters,digitMode,
      level:number("level",1,8),precision:number("precision",1,LIMITS.precision),steps:number("steps",0,LIMITS.steps),
      start,chartMode,center:value("center").trim(),zoomPower:number("zoomPower",-30,30),
      matrix,selection:null,hover:null,step:0,playing:false};
  }

  function apply({withDomain=false}={}) {
    try {
      const patch=readControls();
      if(withDomain) {
        Object.assign(patch,readDomain({kind:by("domainKind").value,center:by("domainCenter").value,
          m:by("domainM").value,outer:by("domainOuter").value}));
      }
      orbitStart=null;
      store.update(patch);
      by("parameter").value=store.state.parameter;
      calculate({withDomain});
    } catch(error) { worker.cancel(); failure(error); }
  }

  function changeMode(mode) {
    store.update({mode,playing:false,hover:null});
    updateModes(); syncURL(); calculate();
  }

  function updateParameter() {
    const parameter=by("parameter").value.trim(), parameterLevel=Number(by("parameterLevel").value);
    if (!/^[+-]?\d{1,128}$/.test(parameter) || !Number.isSafeInteger(parameterLevel) || parameterLevel<1 || parameterLevel>LIMITS.parameterLevel) {
      failure(new Error("Escribe un entero c y un nivel de 1 a 12."));
      return;
    }
    const p=Number(by("quadratic-p").value);
    if(!Number.isSafeInteger(p)||p>LIMITS.prime||!isPrime(BigInt(p))) {failure(new Error("p debe ser primo y menor que 98."));return;}
    const fieldReset=p===store.state.p?{}:{e:1,f_K:1,g:null,E:null,chartMode:"identity",digitMode:"teichmuller"};
    store.update({p,parameter,parameterLevel,...fieldReset});
    writeControls();
    calculate();
  }

  function step(delta) {
    const last=Math.max(0,(data?.itinerary.points.length??1)-1);
    store.update({playing:false,step:Math.min(last,Math.max(0,store.state.step+delta))});
  }

  root.addEventListener("keydown",event=>{
    const button=event.target.closest("[data-mode]");
    if(button && ["ArrowLeft","ArrowRight"].includes(event.key)) {
      event.preventDefault();
      const tabs=pick("[data-mode]"), index=tabs.indexOf(button);
      const focused=tabs[(index+(event.key==="ArrowRight"?1:-1)+tabs.length)%tabs.length];
      changeMode(focused.dataset.mode); focused.focus(); return;
    }
    if(event.target.closest("input,select,textarea,button")||store.state.mode!=="dynamics") return;
    if(event.key==="ArrowLeft"||event.key==="ArrowRight") {
      event.preventDefault(); step(event.key==="ArrowLeft"?-1:1);
    }
  });
  for(const button of pick("[data-mode]")) button.addEventListener("click",()=>{
    by("quadratic-p").value=String(store.state.p);
    changeMode(button.dataset.mode);
  });
  for(const form of pick("[data-apply]")) form.addEventListener("submit",event=>{
    event.preventDefault(); apply({withDomain:form.id==="domain-form"});
  });
  by("formula").addEventListener("input",()=>{preview();syncSinger();});
  for(const id of ["p","a"]) by(id).addEventListener("input",syncSinger);
  by("singer-a-slider").addEventListener("input",event=>{ by("a").value=event.target.value; });
  by("singer-a-slider").addEventListener("change",()=>apply());
  by("syntax").addEventListener("change",preview);
  by("previous").addEventListener("click",()=>step(-1));
  by("next").addEventListener("click",()=>step(1));
  by("animate").addEventListener("click",()=>store.update({playing:!store.state.playing}));
  by("orbit-slider").addEventListener("input",event=>store.update({step:Number(event.target.value),playing:false}));
  by("graph-export").addEventListener("click",()=>graph.export());
  by("fractal-export").addEventListener("click",()=>dynamics.exportPNG().catch(failure));
  by("experiment-export").addEventListener("click",()=>{
    if(!experiment) return;
    const blob=new Blob([encodeExact(experiment)],{type:"application/json"});
    downloadBlob(blob,"experimento-p-adico.json");
  });
  by("camera-reset").addEventListener("click",()=>dynamics.resetCamera("all"));
  by("camera-ok").addEventListener("click",()=>dynamics.resetCamera("ok"));
  by("projection").addEventListener("change",event=>{
    store.update({projection:event.target.value});
    renderVisualScene(data,{resetView:true});
    syncURL();
  });
  by("colorScheme").addEventListener("change",event=>{
    store.update({colorScheme:event.target.value});
    renderVisualScene(data);
    syncURL();
  });
  by("density").addEventListener("change",event=>{
    store.update({density:event.target.value});
    calculate();
  });
  by("layer-backdrop").addEventListener("change",event=>dynamics.setLayers({backdrop:event.target.checked}));
  by("layer-trails").addEventListener("change",event=>dynamics.setLayers({trails:event.target.checked}));
  by("layer-labels").addEventListener("change",event=>dynamics.setLayers({labels:event.target.checked}));
  by("chart-invert").addEventListener("click",()=>{
    const mode=by("chartMode").value;
    try {
      if(mode==="matrix") by("matrix").value=composeWithInversion(by("matrix").value);
      else by("chartMode").value=({zoom:"invertedZoom",invertedZoom:"zoom",inversion:"identity"})[mode]??"inversion";
      apply();
    } catch(error) { worker.cancel(); failure(error); }
  });
  by("quadratic-form").addEventListener("submit",event=>{event.preventDefault();updateParameter();});
  by("random").addEventListener("click",()=>{
    try {
      const p=BigInt(by("quadratic-p").value), n=Number(by("parameterLevel").value);
      if(p>BigInt(LIMITS.prime)||!isPrime(p)||!Number.isSafeInteger(n)||n<1||n>LIMITS.parameterLevel)
        throw new Error("Revisa el primo y el nivel.");
      by("parameter").value=String(uniformResidue(p**BigInt(n)));
      updateParameter();
    } catch(error) { failure(error); }
  });
  by("preset").addEventListener("change",event=>{
    const preset=presets.find(p=>p.id===event.target.value);
    if(!preset) return;
    const prime=preset.p??store.state.p;
    const defaults=preset.parametersByPrime?.[prime]??preset.parameters;
    if(preset.parametersByPrime&&!defaults) {failure(new Error("El catálogo de Singer no incluye este primo."));return;}
    store.update({p:prime,e:preset.e??1,f_K:preset.f_K??1,E:preset.E??null,g:null,formula:preset.expression,
      a:defaults?.a??DEFAULT_STATE.a,b:defaults?.b??DEFAULT_STATE.b,c:defaults?.c??DEFAULT_STATE.c,
      chartMode:preset.zoom===undefined?"identity":"zoom",center:"0",zoomPower:preset.zoom??0,level:preset.level??1,
      start:preset.start??"0",steps:preset.steps??DEFAULT_STATE.steps,
      domainKind:preset.domain?.kind??"closed",domainCenter:preset.domain?.center??"0",
      domainM:preset.domain?.m??0,domainOuter:preset.domain?.outer??-1,
      selection:null,hover:null,step:0,playing:false});
    orbitStart=null; writeControls(); calculate({withDomain:Boolean(preset.domain)});
  });
  store.subscribe((value,previous)=>{
    if(value.selection!==previous.selection || value.hover!==previous.hover) showSelection();
    if(value.step!==previous.step || value.playing!==previous.playing) showStep();
  });
  window.addEventListener("popstate",()=>{
    store.update({...fromURL(new URL(location.href)),playing:false});
    orbitStart=null; writeControls(); updateModes(); calculate();
  });

  writeControls(); by("quadratic-p").value=String(store.state.p);
  updateModes(); loadKatex(preview); calculate();
  loadPresets().then(entries=>{
    presets=entries;
    const options=presets.map(preset=>new Option(preset.name,preset.id));
    by("preset").append(...options);
    by("preset").disabled=false;
  }).catch(()=>{by("preset").options[0].textContent="Catálogo no disponible";});
}
