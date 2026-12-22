import {LocalField,ProjectivePoint} from "../src/core/field.js";
import {PGL2,RationalMap,homogeneousResultant} from "../src/core/algebra.js";
import {parseAST,parseRational} from "../src/core/latex-parser.js";
import {Annulus,ClosedDisk,OpenDisk,ElementSource,classIndex,cycleHensel,functionalGraph,hensel,image,
  imageWitness,multiplier,orbit,parsePeriodicStart,quadraticCycle,transitionGraph} from "../src/core/dynamics.js";
import {BigIntEngine} from "../src/core/engines/bigint-engine.js";
import {decodeExact,encodeExact,executeRequest,PROTOCOL_VERSION} from "../src/core/engines/interface.js";
import {ProjectiveChart} from "../src/projections/chart.js";
import {VisualModel} from "../src/projections/fractal-model.js";
import {StereographicInversionModel} from "../src/projections/stereographic-inversion.js";
import {DynamicsRenderer} from "../src/render/dynamics-renderer.js";
import {cycleBackboneLayout,transitionLayout} from "../src/render/functional-graph-svg.js";
import {uniformResidue} from "../src/render/mandelbrot-renderer.js";
import {composeWithInversion,parseExactJsonList,readDomain} from "../src/ui/inputs.js";
import {previewMath} from "../src/ui/latex-ui.js";
import {loadPresets} from "../src/ui/presets.js";
import {DEFAULT_STATE,fromURL} from "../src/ui/store.js";

function check(condition,message="assertion failed") { if(!condition) throw new Error(message); }
function eq(a,b) { check(encodeExact(a)===encodeExact(b),`expected ${encodeExact(b)}, got ${encodeExact(a)}`); }
function throws(operation,pattern) {
  try { operation(); } catch(error) { check(pattern.test(error.message),error.message); return; }
  throw new Error(`expected failure ${pattern}`);
}
function field(c) { return new LocalField(c.p,{e:c.e,f_K:c.f_K,E:c.E}); }
function setup(c) { const k=field(c); return [k,parseRational(c.expression,k)]; }
const asPoint=(k,x)=>ProjectivePoint.affine(k,k.element(x));

export function registerContract(test,cases,presets) {
  test("T1 · homogeneous determinant and multiplier through infinity",()=>{
    const c=cases.T1[0],[k,f]=setup(c), M=new PGL2(k,...c.gamma);
    check(homogeneousResultant(...f.rawConjugate(M),f.degree,k).eq(M.determinant.pow(2).mul(f.resultant)));
    const x=new ProjectivePoint(k,1n,0n);
    check(multiplier(f,x,2).eq(k.one));
    check(multiplier(f.conjugate(M),M.apply(x),2).eq(k.one));
    const g=parseRational("1/z^2",k);
    check(homogeneousResultant(...g.rawConjugate(M),2,k).eq(M.determinant.pow(6).mul(g.resultant)));
  });
  test("T2 · homogeneous resultant sees the hole at infinity",()=>{
    const [k,f]=setup(cases.T2[0]);
    check(f.resultant.eq(k.element(25n)));
    eq(f.resultantValuation,2); eq(f.goodReduction,false);
  });
  test("T3 · exact gcd and uncertain cancellation",()=>{
    const [k,f]=setup(cases.T3[0]);
    eq(f.degree,1); check(f.apply(asPoint(k,-1)).chart()[1].eq(-2n));
    const g=new RationalMap(k,[k.approximate(-1n,4),0n,1n],[1n,1n]);
    eq(g.status,"POSSIBLE_CANCELLATION_AT_PRECISION_N");
  });
  test("T4 · projective zoom over base and ramified fields",()=>{
    for(const c of cases.T4) {
      const [k,f]=setup(c);
      check(ProjectiveChart.zoom(k,0n,c.zoom).map(f).goodReduction);
    }
  });
  test("T5 · odd squares and K-rational Hensel witness",()=>{
    const c=cases.T5[0],[k,f]=setup(c),disk=new ClosedDisk(1n,1),result=image(f,disk);
    eq([result.kind,result.domain.m,result.d_W],[c.image,c.imageM,c.degreeW]);
    check(imageWitness(f,disk,asPoint(k,9),1n));
    eq(imageWitness(f,disk,asPoint(k,5),1n),null);
  });
  test("T6 · full disc trichotomy and open directions",()=>{
    for(const c of cases.T6) {
      const [k,f]=setup(c),result=image(f,new ClosedDisk(c.center,c.m));
      eq(result.kind,c.image);
      if("imageM" in c) eq(result.domain.m,c.imageM);
      if("degreeW" in c) eq(result.d_W,c.degreeW);
    }
    const k=new LocalField(3);
    eq(image(parseRational("1/(p*z)",k),new OpenDisk(0n,0)).kind,"COMPLEMENT_OF_CLOSED_DISK");
    eq(image(parseRational("z^2/(z-p)",k),new OpenDisk(0n,0)).kind,"ALL_P1");
    eq(image(parseRational("z^2",k),new OpenDisk(1n,0)).kind,"OPEN_DISK");
  });
  test("T7 · orbit losses at certified precision",()=>{
    const c=cases.T7[0],[k,f]=setup(c),start=asPoint(k,"1/3");
    const result=orbit(f,start,3,{outputPrecision:c.outputPrecision});
    eq(result.losses,c.losses);
    result.points.slice(1).forEach((p,i)=>eq(p.precision,Math.min(...f.rawValue(result.points[i]).map(x=>x.precision))-result.losses[i]));
    check(result.points.at(-1).precision>=c.outputPrecision);
  });
  test("T8 · finite towers, validation and Teichmüller lifting",()=>{
    for(const c of cases.T8) {
      const k=field(c);
      eq(k.pi.valuation,1); eq(k.element(k.p).valuation,k.e);
      for(let d=0n;d<k.q;d++) {
        const x=k.representative(d,"teichmuller",6);
        eq(k.residue(x),d);
        if(d) check((x.center??x).pow(k.q-1n).sub(1n).valuation>=6);
      }
    }
    const k=new LocalField(3,{e:2,f_K:2,E:[[0,3],0,1]});
    check(k.pi.pow(2).eq(k.alpha.mul(-3n)));
    throws(()=>new LocalField(9),/primo/);
  });
  test("T9 · eventually periodic sources and budget",()=>{
    for(const c of cases.T9) {
      const [k,f]=setup(c),source=new ElementSource(k,0,{period:[1n],budget:8});
      check(source.exact().eq(f.apply(asPoint(k,0)).chart()[1]));
      check(source.approximate(8).sub(source.exact()).zero);
      throws(()=>source.approximate(9),/PRECISION_BUDGET_EXCEEDED/);
    }
  });
  test("T10 · level morphism and conjugacy",()=>{
    const [k,f]=setup(cases.T10[0]),M=PGL2.zoom(k,1n,0),g=functionalGraph(f,2),low=functionalGraph(f,1);
    const h=functionalGraph(f.conjugate(M),2);
    for(const [i,x] of g.points.entries()) {
      const y=g.points[g.successors[i]];
      eq(low.successors[Number(classIndex(x,1))],Number(classIndex(y,1)));
      eq(h.successors[Number(classIndex(M.apply(x),2))],Number(classIndex(M.apply(y),2)));
    }
  });
  test("T11 · finite cycles for three primes",()=>{
    for(const c of cases.T11) {
      const [,f]=setup(c),g=functionalGraph(f,c.level);
      eq(g.cycles.map(x=>x.length).sort((a,b)=>a-b),c.cycleLengths);
      const modulus=BigInt(c.p)**BigInt(c.level);
      if(c.expression==="z+1") check(g.cycles.some(x=>x.length===Number(modulus)));
      else {
        const cycle=quadraticCycle(BigInt(c.p),c.level,1n);
        check(c.cycleLengths.includes(cycle.period));
      }
    }
  });
  test("T12 · general Hensel threshold and periodic chart",()=>{
    const [k,f]=setup(cases.T12[0]);
    eq(cycleHensel(f,asPoint(k,0),1,4),null);
    const l=new LocalField(2);
    check(hensel([-17n,0n,1n],l.one,7)?.root.center.pow(2).sub(17n).valuation>=7);
    eq(hensel([-5n,0n,1n],l.one,7),null);
    check(cycleHensel(parseRational("1/z^2",l),new ProjectivePoint(l,1n,0n),2,6));
  });
  test("cycle Hensel normalizes an iterate of a map with bad reduction",()=>{
    const k=new LocalField(3);
    const f=parseRational("p*(z^2+1)/(z^2+p)",k);
    eq(f.goodReduction,false);
    const witness=cycleHensel(f,asPoint(k,1),2,8);
    check(witness);
    const x=witness.root.center;
    const [chart,value]=f.apply(f.apply(asPoint(k,x))).chart();
    eq(chart,0);
    check(value.sub(x).valuation>=8);
  });
  test("constant map at infinity and rejection of a nonconstant zero denominator",()=>{
    const k=new LocalField(3);
    const f=new RationalMap(k,[k.one],[]);
    eq(f.degree,0);
    eq(f.resultantValuation,0);
    check(f.warnings.includes("CONSTANT"));
    const point=f.apply(asPoint(k,2));
    check(point.X.eq(k.one) && point.Y.eq(k.zero));
    throws(()=>new RationalMap(k,[0n,1n],[]),/zero denominator polynomial/);
  });
  test("T13 · annuli and recentering",()=>{
    for(const c of cases.T13) {
      const [k,f]=setup(c),result=image(f,new Annulus(k.zero,c.inner,c.outer));
      eq([String(result.domain.inner),String(result.domain.outer)],[String(c.imageInner),String(c.imageOuter)]);
      check(result.domain.center.eq(k.element(c.imageCenter)));
    }
  });
  test("T14 · inversion recalculates the chart and preserves rho",()=>{
    const [k,f]=setup(cases.T14[0]), chart=ProjectiveChart.inversion(k), model=new VisualModel(5);
    const x=asPoint(k,2),y=asPoint(k,3);
    eq(x.rho(y),chart.point(x).rho(chart.point(y)));
    eq(k.residue(chart.point(x).chart()[1]),3n);
    eq(chart.embed(model,x),model.embedPoint(f.apply(x)));
    check(model.embedPoint(x).branch!==chart.embed(model,x).branch);
    check(new VisualModel(2).embedPoint(asPoint(new LocalField(2),1)).branch===1);
  });
  test("shared fixtures and parameterized Singer",()=>{
    for(const casesOfTest of Object.values(cases)) for(const c of casesOfTest) if(c.successors) {
      const [,f]=setup(c),level=c.level??1;
      eq(functionalGraph(f,level).successors,c.successors);
      eq(orbit(f,0n,3).points.map(x=>Number(classIndex(x,level))),c.orbitClasses);
    }
    const singer=presets.presets.find(x=>x.id==="singer_cycle");
    for(const [p,parameters] of Object.entries(singer.parametersByPrime)) {
      const k=new LocalField(p);
      const state=functionalGraph(parseRational(singer.expression,k,parameters),1);
      eq(state.cycles.map(x=>x.length),[Number(p)+1]);
    }
  });
  test("preset catalog prefers shared and falls back when loading fails",async()=>{
    const needsURL=typeof globalThis.URL==="undefined";
    if(needsURL) {
      // Standalone JavaScriptCore has no URL API. Resolve the relative file paths used here.
      globalThis.URL=class {
        constructor(relative,base) {
          const parts=base.slice("file://".length).split("/");
          parts.pop();
          for(const part of relative.split("/")) {
            if(part==="..") parts.pop();
            else parts.push(part);
          }
          this.pathname=parts.join("/");
        }
      };
    }
    try {
      for(const outcome of ["ok","not ok","network error","invalid JSON"]) {
        const paths=[];
        const entries=await loadPresets(async url=>{
          paths.push(url.pathname);
          if(paths.length===1 && outcome==="network error") throw new Error("network error");
          if(paths.length===1 && outcome==="not ok") return {ok:false};
          if(paths.length===1 && outcome==="invalid JSON")
            return {ok:true,json:async()=>{throw new SyntaxError("invalid JSON");}};
          return {ok:true,json:async()=>presets};
        });
        eq(entries,presets.presets);
        eq(paths.length,outcome==="ok"?1:2);
        check(paths[0].endsWith("/shared/presets.json"),paths[0]);
        if(paths.length===2) check(paths[1].endsWith("/webapp/presets.json"),paths[1]);
      }
    } finally {
      if(needsURL) delete globalThis.URL;
    }
  });
  test("periodic start agrees with -1/2 in the experiment engine",()=>{
    const k=new LocalField(3),start="periodic:0::1";
    const periodic=parsePeriodicStart(start,k.q);
    eq(periodic,{v:0,prefix:[],period:[1n]});
    check(new ElementSource(k,periodic.v,periodic).exact().eq(k.element("-1/2")));
    const engine=new BigIntEngine();
    const payload={field:{p:3},expression:"z+1",level:2,precision:8,steps:2};
    const lazy=engine.execute("experiment",{...payload,start}).itinerary;
    const exact=engine.execute("experiment",{...payload,start:"-1/2"}).itinerary;
    eq(lazy.points.length,3);
    eq(lazy.points.map(({chart,digits,classId})=>({chart,digits,classId})),
      exact.points.map(({chart,digits,classId})=>({chart,digits,classId})));
    check(lazy.points.every(point=>point.precision>=payload.precision));
  });
  test("COD-01 · quadratic certificates use the exact parameter",()=>{
    const engine=new BigIntEngine(), payload={p:7,level:2};
    const {selected,selectedResidue,samples}=engine.execute("quadratic",{...payload,c:"86"});
    eq(selected.c,86n);
    eq(selected.hensel,"HENSEL_NOT_CERTIFIED");
    eq(selectedResidue,37n);
    check(samples.every(sample=>sample.c>=0n && sample.c<49n));
    check(samples.some(sample=>sample.c===selectedResidue));
    eq(engine.execute("quadratic",{...payload,c:"37"}).selected.hensel,"HENSEL_CERTIFIED");
  });
  test("COD-02 · exact JSON coefficients preserve integers and rational strings",()=>{
    for(const invalid of ["[-3.0000000000000001, 0, 1]","[-3e0, 0, 1]","[null]","[01]","[1,]"])
      throws(()=>parseExactJsonList(invalid,"E"),/lista JSON/);
    eq(parseExactJsonList("  ","E"),null);
    throws(()=>parseExactJsonList(" ".repeat(2049),"E"),/demasiado larga/);
    eq(parseExactJsonList("[9007199254740993, 1]","g"),["9007199254740993","1"]);
    const E=parseExactJsonList("[-3, 0, 1]","E");
    eq(E,["-3","0","1"]);
    eq(new LocalField(3,{e:2,E}).pi.valuation,1);
    const nested=parseExactJsonList('[[0, "3/1"], 0, 1]',"E");
    eq(nested,[["0","3/1"],"0","1"]);
    eq(new LocalField(3,{e:2,f_K:2,E:nested}).pi.valuation,1);
    const mockURL=raw=>({searchParams:{get:k=>k==="lab"?raw:null}});
    eq(fromURL(mockURL('{"v":1,"e":2,"E":[-3.0000000000000001,0,1]}')),DEFAULT_STATE);
    eq(fromURL(mockURL('{"v":1,"e":2,"E":[-3e0,0,1]}')),DEFAULT_STATE);
    eq(fromURL(mockURL('{"v":1,"p":5,9007199254740993:0}')),DEFAULT_STATE);
    eq(fromURL(mockURL('{"v":1,"steps":-0}')).steps,0);
    const okURL=fromURL(mockURL('{"v":1,"e":2,"E":[-3,0,1]}'));
    eq([okURL.e,okURL.E],[2,[-3,0,1]]);
    const bigURL=fromURL(mockURL('{"v":1,"e":2,"E":[9007199254740993,0,1]}'));
    eq(bigURL.E,["9007199254740993",0,1]);
    check(new LocalField(5).representative(2,"teichmuller",0).zero);
    check(new LocalField(3,{f_K:2}).representative(2,"teichmuller").eq(-1n));
  });
  test("COD-03 · modular Teichmüller lifting completes the unramified orbit",()=>{
    const engine=new BigIntEngine(), t0=Date.now();
    const {itinerary}=engine.execute("experiment",{field:{p:31,f_K:2},expression:"z^2+alpha",
      start:"alpha",precision:24,level:1,steps:80});
    const elapsed=Date.now()-t0;
    eq(itinerary.points.length,81);
    check(itinerary.points.every(point=>point.precision>=24));
    check(elapsed<2000,`expected under 2000 ms, got ${elapsed} ms`);
  });
  test("domain inputs reject invalid annulus order and out-of-range exponents",()=>{
    const domain={kind:"annulus",center:"0",m:"2",outer:"1"};
    eq(readDomain(domain),{domainKind:"annulus",domainCenter:"0",domainM:2,domainOuter:1});
    for(const m of ["0","1"]) throws(()=>readDomain({...domain,m}),/interior debe ser mayor/);
    throws(()=>readDomain({...domain,m:"31"}),/fuera de rango en domainM/);
    throws(()=>readDomain({...domain,outer:"-31"}),/fuera de rango en domainOuter/);
  });
  test("composition with inversion validates the input and swaps rows",()=>{
    throws(()=>composeWithInversion("1, 2, 3"),/cuatro entradas/);
    throws(()=>composeWithInversion("1, , 3, 4"),/cuatro entradas/);
    eq(composeWithInversion("1, 2, 3, 4"),"3, 4, 1, 2");
  });
  test("ASCII math preview renders converted LaTeX with trust disabled",()=>{
    const saved=Object.getOwnPropertyDescriptor(globalThis,"katex");
    const container={replaceChildren(){}},calls=[];
    globalThis.katex={render(...args){calls.push(args);}};
    try {
      previewMath(container,"(z^p-z)/p","ascii");
      eq(calls.length,1);
      const [latex,target,options]=calls[0];
      check(latex.includes(String.raw`\frac`),latex);
      check(target===container);
      eq(options.trust,false);
    } finally {
      if(saved) Object.defineProperty(globalThis,"katex",saved);
      else delete globalThis.katex;
    }
  });
  test("safe parser, precision exhaustion, and deterministic layouts",()=>{
    const k=new LocalField(5), latex=String.raw`\frac{z^p-z}{p}`;
    const parsed=parseRational(latex,k), roundtrip=parseRational(parsed.toExpression(),k);
    eq(parsed.P.map(String),parseRational("(z^p-z)/p",k).P.map(String));
    eq(parsed.resultantValuation,roundtrip.resultantValuation);
    eq(parsed.apply(asPoint(k,2)).chordalValuation(roundtrip.apply(asPoint(k,2))),Infinity);
    eq(parseAST("2z").position,1);
    for(const source of [String.raw`\pi`,String.raw`\href{x}{y}`,"cab","z^500","z^(-1/2)","z/(p-p)","(".repeat(40)+"z"+")".repeat(40)])
      throws(()=>parseRational(source,k),/ambiguo|inválido|límite|exponente|denominador/);
    throws(()=>new ProjectivePoint(k,k.approximate(0n,5),k.approximate(0n,5)),/PRECISION_EXHAUSTED/);
    const bad=transitionGraph(parseRational("p*z^2+z",k),1);
    check(bad.edges.length>bad.points.length);
    eq(transitionLayout(bad),transitionLayout(bad));
    const good=functionalGraph(parseRational("z^2+1",k),1);
    eq(cycleBackboneLayout(good),cycleBackboneLayout(good));
  });
  test("versioned worker payload and exact uniform sampler",()=>{
    const engine=new BigIntEngine(), payload={field:{p:2,e:2},expression:"z^2+1",level:1,precision:4,steps:6};
    const request={jobId:23,version:PROTOCOL_VERSION,operation:"experiment",payload:encodeExact(payload)};
    const response=executeRequest(engine,request);
    check(response.ok,response.error?.message);
    const result=decodeExact(response.payload);
    eq(result.field.q,2n); eq(result.graph.points.length,3); eq(result.itinerary.points.length,7);
    eq(executeRequest(engine,{...request,version:999}).error.message,"PROTOCOL_VERSION_MISMATCH");
    let calls=0;
    const random={getRandomValues(bytes){bytes.fill(calls++?0:255);}};
    eq(uniformResidue(7n**12n,random),0n); eq(calls,2);
  });
  test("stereographic inversion model and certified multi-ball flow",()=>{
    const stereo7=new StereographicInversionModel(7,{p:7,f_K:1});
    const bg=stereo7.buildBackdrop({colorScheme:"sectors"});
    check(bg.some(c=>c.layer==="center") && bg.some(c=>c.layer==="unit") && bg.some(c=>c.layer==="inf"));
    const k7=new LocalField(7);
    const p1=stereo7.embedPoint(asPoint(k7,1)), pm1=stereo7.embedPoint(asPoint(k7,-1));
    check(Math.abs(p1.x+pm1.x)<1e-9 && Math.abs(p1.y+pm1.y)<1e-9);
    const ext=stereo7.embedPoint(new ProjectivePoint(k7,1n,7n));
    check(!ext.atInf && Math.hypot(ext.x,ext.y)>2.0 && ext.region==="inf");
    const stereo2=new StereographicInversionModel(2,{p:2,f_K:1});
    check(stereo2.buildBackdrop().some(c=>c.layer==="inf"));
    const engine=new BigIntEngine();
    const res7=engine.execute("experiment",{field:{p:7},expression:"(z^2+1)/(2*z)",level:1,precision:8,steps:6,flow:{density:"high"}});
    check(res7.flow && res7.flow.nPts>=150 && res7.flow.steps===7);
    check(res7.flow.regions.includes("center") && res7.flow.regions.includes("unit") && res7.flow.regions.includes("inf"));
    const resExt=engine.execute("experiment",{field:{p:3,e:2,E:[-3,0,1]},expression:"p*z^3",level:1,precision:6,steps:4,flow:{density:"medium"}});
    check(resExt.flow && resExt.flow.nPts>=15 && resExt.flow.steps===5);
  });
  test("dirty renderer schedules no frame in stable pause",()=>{
    const saved={};
    const pending=new Map();
    let id=0;
    const replacements={ResizeObserver:class {observe(){}},window:{devicePixelRatio:1},
      requestAnimationFrame:cb=>{pending.set(++id,cb);return id;},
      cancelAnimationFrame:id=>pending.delete(id)};
    for(const name of Object.keys(replacements)) {saved[name]=globalThis[name];globalThis[name]=replacements[name];}
    try {
      const canvas={getBoundingClientRect:()=>({width:640,height:480}),getContext:()=>({}),addEventListener:()=>{}};
      const renderer=new DynamicsRenderer(canvas);
      let renders=0; renderer.draw=()=>renders++;
      renderer.invalidate(); renderer.invalidate(); eq(pending.size,1);
      const [first,call]=pending.entries().next().value;
      pending.delete(first); call(0);
      eq(renders,1); eq(pending.size,0);
      renderer.setPlaying(true); eq(pending.size,1);
      renderer.setPlaying(false); eq(pending.size,0);
    } finally {
      for(const [name,value] of Object.entries(saved)) {
        if(value===undefined) delete globalThis[name]; else globalThis[name]=value;
      }
    }
  });
}
