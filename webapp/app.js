/* global window, document, requestAnimationFrame */
(function () {
  "use strict";

  const {
    PadicGeometry,
    modPos,
    normalizeHomogeneous,
    getSchemeLegend,
    recolorBalls,
    generateBackdropCircles,
    detectPoleSectors,
    sampleInitialBalls,
    computeOrbits,
    compileRational,
    PRESETS,
    MANDEL_LEGEND,
    colorForMandelParam,
    getMandelLegend,
    makeQuadEvaluator,
    classifyQuadParam,
    getNotableParams,
    sampleMandelbrotViewport,
    MandelbrotCanvasRenderer,
    QpCanvasRenderer,
  } = window.QpLab;

  // -------------------------------------------------------------------------
  // Referencias DOM
  // -------------------------------------------------------------------------
  const el = {
    stage: document.getElementById("stage"),
    canvas: document.getElementById("qp-canvas"),
    hudTitle: document.getElementById("hud-title"),
    hudFormula: document.getElementById("hud-formula"),
    hudIter: document.getElementById("hud-iter"),
    hudIterSub: document.getElementById("hud-iter-sub"),
    hudLegend: document.getElementById("hud-legend"),
    inspectorPill: document.getElementById("inspector-pill"),
    inspectorHead: document.getElementById("inspector-head"),
    inspectorOrbit: document.getElementById("inspector-orbit"),
    inspectorClose: document.getElementById("inspector-close"),
    btnCamAll: document.getElementById("btn-cam-all"),
    btnCamZp: document.getElementById("btn-cam-zp"),
    btnExportPng: document.getElementById("btn-export-png"),
    exprInput: document.getElementById("expr-input"),
    exprRow: document.getElementById("expr-row"),
    exprStatus: document.getElementById("expr-status"),
    exprError: document.getElementById("expr-error"),
    btnResetParams: document.getElementById("btn-reset-params"),
    paramA: document.getElementById("param-a"),
    paramB: document.getElementById("param-b"),
    paramC: document.getElementById("param-c"),
    paramAVal: document.getElementById("param-a-val"),
    paramBVal: document.getElementById("param-b-val"),
    paramCVal: document.getElementById("param-c-val"),
    paramRowA: document.getElementById("param-row-a"),
    paramRowB: document.getElementById("param-row-b"),
    paramRowC: document.getElementById("param-row-c"),
    primeGroup: document.getElementById("prime-group"),
    itersSlider: document.getElementById("iters-slider"),
    itersVal: document.getElementById("iters-val"),
    presetSelect: document.getElementById("preset-select"),
    presetChips: document.getElementById("preset-chips"),
    presetDesc: document.getElementById("preset-desc"),
    toggleLoop: document.getElementById("toggle-loop"),
    btnPlay: document.getElementById("btn-play"),
    btnPrev: document.getElementById("btn-prev"),
    btnNext: document.getElementById("btn-next"),
    btnResetTime: document.getElementById("btn-reset-time"),
    timeSlider: document.getElementById("time-slider"),
    timeVal: document.getElementById("time-val"),
    speedSlider: document.getElementById("speed-slider"),
    speedVal: document.getElementById("speed-val"),
    toggleTrails: document.getElementById("toggle-trails"),
    toggleRings: document.getElementById("toggle-rings"),
    toggleBackdrop: document.getElementById("toggle-backdrop"),
    toggleLabels: document.getElementById("toggle-labels"),
    colorSchemeSelect: document.getElementById("color-scheme-select"),
    densityGroup: document.getElementById("density-group"),
    // Elementos de modo Mandelbrot
    modeTabs: document.getElementById("mode-tabs"),
    mandelbrotPane: document.getElementById("mandelbrot-pane"),
    mandelbrotCanvas: document.getElementById("mandelbrot-canvas"),
    mandelHudSub: document.getElementById("mandel-hud-sub"),
    mandelHoverPill: document.getElementById("mandel-hover-pill"),
    mandelHoverClass: document.getElementById("mandel-hover-class"),
    mandelHoverVal: document.getElementById("mandel-hover-val"),
    mandelLegend: document.getElementById("mandel-legend"),
    btnMandelZp: document.getElementById("btn-mandel-zp"),
    btnMandelAll: document.getElementById("btn-mandel-all"),
    mandelControls: document.getElementById("mandelbrot-controls"),
    mandelPrecSelect: document.getElementById("mandel-prec-select"),
    mandelCRow: document.getElementById("mandel-c-row"),
    mandelCInt: document.getElementById("mandel-c-int"),
    mandelModMeta: document.getElementById("mandel-mod-meta"),
    btnCMinus: document.getElementById("btn-c-minus"),
    btnCPlus: document.getElementById("btn-c-plus"),
    btnCPlusP: document.getElementById("btn-c-plusp"),
    btnCRand: document.getElementById("btn-c-rand"),
    mandelCDigits: document.getElementById("mandel-c-digits"),
    mandelDigitRow: document.getElementById("mandel-digit-row"),
    mandelClassBadge: document.getElementById("mandel-class-badge"),
    mandelColorMode: document.getElementById("mandel-color-mode"),
    mandelResGroup: document.getElementById("mandel-res-group"),
    mandelClassLabel: document.getElementById("mandel-class-label"),
    mandelMetrics: document.getElementById("mandel-metrics"),
    mandelCritText: document.getElementById("mandel-crit-text"),
    toggleCritOrbit: document.getElementById("toggle-crit-orbit"),
    mandelNotableChips: document.getElementById("mandel-notable-chips"),
  };

  // -------------------------------------------------------------------------
  // Estado global de la app
  // -------------------------------------------------------------------------
  const state = {
    mode: "dynamics", // "dynamics" | "mandelbrot"
    p: 5,
    a: 1,
    b: 2,
    c: 0,
    nIters: 6,
    colorScheme: "sectors",
    density: "high",
    poleKey: "",
    expr: PRESETS[0].expr,
    activePresetId: PRESETS[0].id,
    playing: true,
    loop: true,
    speed: 0.75,
    t: 0,
    geom: null,
    backdrop: [],
    balls: [],
    compiled: null,
    orbits: null,
    lastFrameMs: 0,
    computeMs: 0,
    // Estado Mandelbrot z² + c
    mandelPrec: 6,
    mandelColorMode: "period",
    mandelRes: "high",
    mandelDepth: 0,
    mandelCX: 0n,
    mandelCY: 1n,
    mandelSpace: null,
    mandelNotable: [],
    mandelClass: null,
    showCritOrbit: true,
  };

  const renderer = new QpCanvasRenderer(el.canvas);
  const mandelRenderer = new MandelbrotCanvasRenderer(el.mandelbrotCanvas);

  // -------------------------------------------------------------------------
  // Construcción de presets en la UI
  // -------------------------------------------------------------------------
  function buildPresetControls() {
    el.presetSelect.innerHTML = "";
    el.presetChips.innerHTML = "";

    for (let i = 0; i < PRESETS.length; i++) {
      const pr = PRESETS[i];
      const opt = document.createElement("option");
      opt.value = pr.id;
      opt.textContent = pr.name + "  —  " + pr.expr;
      el.presetSelect.appendChild(opt);

      if (pr.featured) {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "preset-chip";
        chip.dataset.id = pr.id;
        chip.textContent = pr.chip || pr.name.split(" ")[0];
        chip.title = pr.name + ": " + pr.expr;
        chip.addEventListener("click", () => applyPreset(pr.id));
        el.presetChips.appendChild(chip);
      }
    }
  }

  function renderLegend() {
    const list = getSchemeLegend(state.colorScheme);
    el.hudLegend.innerHTML = "";
    for (let i = 0; i < list.length; i++) {
      const span = document.createElement("span");
      span.className = "legend-item";
      const dot = document.createElement("span");
      dot.className = "legend-dot";
      dot.style.background = list[i][0];
      const txt = document.createElement("span");
      txt.textContent = list[i][1];
      span.appendChild(dot);
      span.appendChild(txt);
      el.hudLegend.appendChild(span);
    }
  }

  function syncPresetUi() {
    el.presetSelect.value = state.activePresetId || PRESETS[0].id;
    const chips = el.presetChips.querySelectorAll(".preset-chip");
    for (let i = 0; i < chips.length; i++) {
      chips[i].classList.toggle("active", chips[i].dataset.id === state.activePresetId);
    }
    const found = PRESETS.find((pr) => pr.id === state.activePresetId);
    el.presetDesc.textContent = found
      ? found.desc
      : "Expresión personalizada. Mueve a, b, c o cambia el primo p para explorar.";
    renderLegend();
    el.hudTitle.textContent = found ? "Dinámica p-ádica · " + found.name : "Dinámica p-ádica · Personalizada";
  }

  // -------------------------------------------------------------------------
  // Reconstrucción matemática (geometría p-ádica + órbitas)
  // -------------------------------------------------------------------------
  function rebuildGeometry(p) {
    state.p = p;
    state.poleKey = "";
    state.geom = new PadicGeometry(p);
    state.backdrop = generateBackdropCircles(state.geom, undefined, state.colorScheme);
    state.balls = sampleInitialBalls(state.geom, {
      density: state.density,
      colorScheme: state.colorScheme,
      poleSectors: [],
    });
    renderer.setColorScheme(state.colorScheme);
    renderer.setData(state.geom, state.backdrop, state.balls, null);
    renderer.resetCamera("all");

    // Invalida el espacio Mandelbrot para regenerarlo con el nuevo primo
    state.mandelSpace = null;
    if (state.mode === "mandelbrot") {
      rebuildMandelbrotSpace();
      setMandelParam(0n, 1n, true);
    }

    const btns = el.primeGroup.querySelectorAll(".seg-btn");
    for (let i = 0; i < btns.length; i++) {
      btns[i].classList.toggle("active", Number(btns[i].dataset.p) === p);
    }
  }

  // -------------------------------------------------------------------------
  // Explorador Mandelbrot p-ádico (z² + c con c entero grande mod p^n)
  // -------------------------------------------------------------------------
  function renderMandelLegend() {
    const items = getMandelLegend(state.mandelColorMode, state.mandelSpace);
    el.mandelLegend.innerHTML = "";
    for (let i = 0; i < items.length; i++) {
      const span = document.createElement("span");
      span.className = "legend-item";
      const dot = document.createElement("span");
      dot.className = "legend-dot";
      dot.style.background = items[i][0];
      const txt = document.createElement("span");
      txt.textContent = items[i][1];
      span.appendChild(dot);
      span.appendChild(txt);
      el.mandelLegend.appendChild(span);
    }
  }

  let mandelRefreshTimer = null;

  function refreshMandelbrotViewport() {
    if (!state.geom) return;
    const view = mandelRenderer.getViewState();
    if (view.width < 10 || view.height < 10) return;
    const t0 = performance.now();
    const res = sampleMandelbrotViewport(state.geom, view, state.mandelRes);
    const ms = performance.now() - t0;
    state.mandelSpace = res.params;
    state.mandelDepth = res.maxDepthReached;
    mandelRenderer.setColorMode(state.mandelColorMode);
    mandelRenderer.setData(state.geom, res, state.backdrop);
    renderMandelLegend();
    const zLabel = view.zoom >= 100 ? Math.round(view.zoom).toLocaleString("es-MX") : view.zoom.toFixed(1);
    el.mandelHudSub.textContent =
      res.params.length.toLocaleString("es-MX") +
      " params · nivel " +
      res.maxDepthReached +
      " (mod p" +
      toSup(res.maxDepthReached) +
      ") · zoom " +
      zLabel +
      "× · " +
      ms.toFixed(0) +
      " ms";
    mandelRenderer.render();
  }

  function scheduleMandelRefresh() {
    if (mandelRefreshTimer) clearTimeout(mandelRefreshTimer);
    mandelRefreshTimer = setTimeout(refreshMandelbrotViewport, 75);
  }

  function rebuildMandelbrotSpace() {
    state.mandelNotable = getNotableParams(state.geom);
    mandelRenderer.resetCamera("zp");
    refreshMandelbrotViewport();

    el.mandelNotableChips.innerHTML = "";
    for (let i = 0; i < state.mandelNotable.length; i++) {
      const item = state.mandelNotable[i];
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "preset-chip";
      chip.textContent = item.label;
      chip.title = item.desc;
      chip.addEventListener("click", () => setMandelParam(item.X, item.Y, true));
      el.mandelNotableChips.appendChild(chip);
    }
  }

  function setMandelParam(Xraw, Yraw, resetTime) {
    const geom = state.geom;
    const [X, Y] = normalizeHomogeneous(Xraw, Yraw, geom.pBig, geom.mod, geom.prec);
    state.mandelCX = X;
    state.mandelCY = Y;

    const emb = geom.embedPoint(X, Y);
    const cls = classifyQuadParam(X, Y, geom);
    state.mandelClass = cls;

    mandelRenderer.setSelectedParam(emb);
    mandelRenderer.render();

    const dispMod = geom.pBig ** BigInt(state.mandelPrec);
    const region = geom.classifyRegion(X, Y);
    el.mandelModMeta.textContent = "mod " + state.p + toSup(state.mandelPrec) + " = " + dispMod.toLocaleString("es-MX");
    el.mandelCRow.classList.remove("error");

    if (region === "inf") {
      el.mandelCInt.value = geom.formatPadic(X, Y, Math.min(state.mandelPrec, 6));
      el.mandelCDigits.textContent = "|c|ₚ > 1";
      el.mandelDigitRow.innerHTML = "";
    } else {
      const cBig = geom.affineValue(X, Y);
      const cDisp = modPos(cBig, dispMod);
      el.mandelCInt.value = cDisp.toString();
      const digits = geom.stdDigits(cBig, Math.max(4, state.mandelPrec));
      const sub = ["₀", "₁", "₂", "₃", "₄", "₅", "₆", "₇", "₈", "₉"][state.p] || toSub(state.p);
      const sep = state.p >= 10 ? "," : "";
      el.mandelCDigits.textContent = "…" + digits.slice(0, Math.min(state.mandelPrec, 8)).reverse().join(sep) + sub;

      el.mandelDigitRow.innerHTML = "";
      for (let idx = 0; idx < 4; idx++) {
        const dVal = digits[idx];
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "digit-btn";
        btn.title = "Incrementar dígito de p^" + idx + " módulo " + state.p;
        const dv = document.createElement("span");
        dv.className = "d-val";
        dv.textContent = String(dVal);
        const dp = document.createElement("span");
        dp.className = "d-pow";
        dp.textContent = "d" + idx + "·p" + toSup(idx);
        btn.appendChild(dv);
        btn.appendChild(dp);
        btn.addEventListener("click", () => {
          const step = geom.pBig ** BigInt(idx);
          const next = dVal === geom.p - 1 ? cBig - BigInt(geom.p - 1) * step : cBig + step;
          setMandelParam(modPos(next, geom.mod), 1n, false);
        });
        el.mandelDigitRow.appendChild(btn);
      }
    }

    // Actualizar tarjeta de clasificación
    const dispRgb = colorForMandelParam(cls, state.mandelColorMode);
    const brightBadge = [
      Math.min(255, Math.round(0.65 * dispRgb[0] + 0.35 * 255)),
      Math.min(255, Math.round(0.65 * dispRgb[1] + 0.35 * 255)),
      Math.min(255, Math.round(0.65 * dispRgb[2] + 0.35 * 255)),
    ];
    el.mandelClassBadge.textContent = cls.period ? "k=" + cls.period + " · P₂=" + cls.periodModP2 : "∞";
    el.mandelClassBadge.style.background = "rgba(" + dispRgb[0] + "," + dispRgb[1] + "," + dispRgb[2] + ",0.26)";
    el.mandelClassBadge.style.color = "rgb(" + brightBadge[0] + "," + brightBadge[1] + "," + brightBadge[2] + ")";
    el.mandelClassLabel.textContent = cls.label;

    const multStr =
      cls.multiplierModP === null
        ? "—"
        : cls.multiplierModP + (cls.multiplierOrder > 0 ? " (ord " + cls.multiplierOrder + ")" : " (atr.)");
    const cascadeStr =
      cls.period === 0
        ? "∞"
        : cls.period + " → " + cls.periodModP2 + " → " + cls.periodModP3;
    el.mandelMetrics.innerHTML =
      "<span>Pre-período μ: <b>" + cls.preperiod + "</b></span>" +
      "<span>Período k: <b>" + (cls.period || "∞") + "</b></span>" +
      "<span>λ mod p: <b>" + multStr + "</b></span>" +
      "<span>" + cls.depthLabel + "</span>" +
      "<span style='grid-column:span 2'>Cascada (p, p², p³): <b>" + cascadeStr + "</b></span>";

    const orbitStrs = cls.critOrbit.slice(0, 6).map((pt, idx) => "z" + idx + "=" + geom.formatPadic(pt.X, pt.Y, 4));
    el.mandelCritText.textContent = orbitStrs.join("  →  ");

    if (state.mode === "mandelbrot") {
      recomputeMandelDynamics(Boolean(resetTime));
    }
  }

  function recomputeMandelDynamics(resetTime) {
    const geom = state.geom;
    const cls = state.mandelClass;
    if (!cls) return;

    const t0 = performance.now();
    // Asegurar que no queden bolas extra de discos polo del modo dinámica
    if (state.poleKey !== "") {
      state.balls = sampleInitialBalls(geom, {
        density: state.density,
        colorScheme: state.colorScheme,
        poleSectors: [],
      });
      state.poleKey = "";
      renderer.setData(geom, state.backdrop, state.balls, null);
    }
    const evalQuad = makeQuadEvaluator(state.mandelCX, state.mandelCY);
    const orbits = computeOrbits(state.balls, geom, evalQuad, state.nIters);
    state.orbits = orbits;
    state.computeMs = performance.now() - t0;

    const critEmb = cls.critOrbit.map((pt) => geom.embedPoint(pt.X, pt.Y));
    renderer.setCriticalOrbit(critEmb, state.showCritOrbit);
    renderer.setOrbits(orbits);

    el.hudTitle.textContent = "Dinámica de z² + c · " + cls.shortLabel;
    const dispMod = geom.pBig ** BigInt(state.mandelPrec);
    const cLabel =
      geom.classifyRegion(state.mandelCX, state.mandelCY) === "inf"
        ? geom.formatPadic(state.mandelCX, state.mandelCY, 4)
        : modPos(geom.affineValue(state.mandelCX, state.mandelCY), dispMod).toString() + " mod p" + toSup(state.mandelPrec);
    el.hudFormula.textContent = "f(z) = z² + c   ·   c = " + cLabel + "   ·   p = " + state.p;
    el.timeSlider.max = String(state.nIters);

    if (resetTime) state.t = 0;
    else if (state.t > state.nIters) state.t = state.nIters;

    updateHudReadout();
    updateInspector();
    renderer.render(state.t);
  }

  function switchMode(newMode) {
    if (newMode === state.mode) return;
    state.mode = newMode;

    const tabs = el.modeTabs.querySelectorAll(".mode-tab");
    for (let i = 0; i < tabs.length; i++) {
      tabs[i].classList.toggle("active", tabs[i].dataset.mode === newMode);
    }

    const isMandel = newMode === "mandelbrot";
    el.mandelbrotPane.classList.toggle("hidden", !isMandel);
    el.mandelControls.classList.toggle("hidden", !isMandel);
    const dynOnly = document.querySelectorAll(".dynamics-only");
    for (let i = 0; i < dynOnly.length; i++) {
      dynOnly[i].classList.toggle("hidden", isMandel);
    }

    handleResize();
    if (isMandel) {
      if (!state.mandelSpace) rebuildMandelbrotSpace();
      setMandelParam(state.mandelCX, state.mandelCY, true);
    } else {
      renderer.setCriticalOrbit(null, false);
      syncPresetUi();
      recomputeDynamics(false);
    }
  }

  function parseMandelInput(raw) {
    const s = (raw || "").trim().replace(/\u2212/g, "-");
    if (!s) throw new Error("Escribe un entero c o una fracción como 1/p.");
    if (s.includes("/")) {
      const comp = compileRational(s, { p: state.p, a: 0, b: 0, c: 0 });
      if (!comp.ok) throw new Error(comp.error);
      if (comp.degree !== 0) throw new Error("El parámetro c debe ser constante (ej. 1/p, 3/5).");
      return [comp.num[0], comp.den[0]];
    }
    if (!/^-?\d+$/.test(s)) {
      throw new Error("Introduce un entero grande (ej. 12345 o -2) o fracción (1/p).");
    }
    return [BigInt(s), 1n];
  }

  function applyColorScheme(schemeId) {
    state.colorScheme = schemeId;
    recolorBalls(state.balls, state.geom, schemeId);
    state.backdrop = generateBackdropCircles(state.geom, undefined, schemeId);
    renderer.setColorScheme(schemeId);
    renderer.setData(state.geom, state.backdrop, state.balls, state.orbits);
    renderLegend();
    renderer.render(state.t);
  }

  function applyDensity(density) {
    state.density = density;
    state.poleKey = "__refresh__";
    const btns = el.densityGroup.querySelectorAll(".seg-btn");
    for (let i = 0; i < btns.length; i++) {
      btns[i].classList.toggle("active", btns[i].dataset.density === density);
    }
    if (state.mode === "mandelbrot") {
      state.balls = sampleInitialBalls(state.geom, {
        density: state.density,
        colorScheme: state.colorScheme,
        poleSectors: [],
      });
      state.poleKey = "";
      renderer.setData(state.geom, state.backdrop, state.balls, null);
      recomputeMandelDynamics(false);
    } else {
      recomputeDynamics(false);
    }
  }

  function highlightUsedParams(usedSet) {
    const map = [
      ["a", el.paramRowA],
      ["b", el.paramRowB],
      ["c", el.paramRowC],
    ];
    for (let i = 0; i < map.length; i++) {
      const [name, row] = map[i];
      const active = usedSet ? usedSet.has(name) : false;
      row.classList.toggle("active", active);
      row.classList.toggle("inactive", !active);
    }
  }

  function recomputeDynamics(resetTime) {
    const t0 = performance.now();
    const compiled = compileRational(state.expr, {
      p: state.p,
      a: state.a,
      b: state.b,
      c: state.c,
    });

    if (!compiled.ok) {
      el.exprRow.classList.add("error");
      el.exprStatus.className = "badge-err";
      el.exprStatus.textContent = "error";
      el.exprError.classList.remove("hidden");
      el.exprError.textContent = compiled.error;
      return;
    }

    el.exprRow.classList.remove("error");
    el.exprStatus.className = "badge-ok";
    el.exprStatus.textContent = "grado " + compiled.degree;
    el.exprError.classList.add("hidden");
    highlightUsedParams(compiled.usedParams);

    // Refinar automáticamente los discos pequeños de Zₚ que mapean hacia |z|ₚ > 1
    const poleSectors = detectPoleSectors(state.geom, compiled.evalHomog);
    const nextPoleKey = poleSectors.join(",");
    if (nextPoleKey !== state.poleKey) {
      state.poleKey = nextPoleKey;
      state.balls = sampleInitialBalls(state.geom, {
        density: state.density,
        colorScheme: state.colorScheme,
        poleSectors,
      });
      renderer.setData(state.geom, state.backdrop, state.balls, null);
    }

    const orbits = computeOrbits(state.balls, state.geom, compiled.evalHomog, state.nIters);
    state.compiled = compiled;
    state.orbits = orbits;
    state.computeMs = performance.now() - t0;

    renderer.setOrbits(orbits);
    el.hudFormula.textContent = compiled.prettyFormula + "  ·  p = " + state.p;
    el.timeSlider.max = String(state.nIters);

    if (resetTime) {
      state.t = 0;
    } else if (state.t > state.nIters) {
      state.t = state.nIters;
    }

    updateHudReadout();
    updateInspector();
    renderer.render(state.t);
  }

  function applyPreset(presetId) {
    const pr = PRESETS.find((x) => x.id === presetId);
    if (!pr) return;
    state.activePresetId = pr.id;
    state.expr = pr.exprForP ? pr.exprForP(state.p) : pr.expr;
    state.a = pr.a;
    state.b = pr.b;
    state.c = pr.c;
    state.nIters = pr.iters;

    el.exprInput.value = state.expr;
    el.paramA.value = String(state.a);
    el.paramB.value = String(state.b);
    el.paramC.value = String(state.c);
    el.paramAVal.textContent = String(state.a);
    el.paramBVal.textContent = String(state.b);
    el.paramCVal.textContent = String(state.c);
    el.itersSlider.value = String(state.nIters);
    el.itersVal.textContent = String(state.nIters);

    syncPresetUi();
    recomputeDynamics(true);
  }

  function updateHudReadout() {
    el.hudIter.textContent = "n = " + state.t.toFixed(2);
    el.hudIterSub.textContent =
      state.balls.length.toLocaleString("es-MX") +
      " bolas · mod p" +
      (state.geom ? toSup(state.geom.prec) : "") +
      " · " +
      state.computeMs.toFixed(0) +
      " ms";
    el.timeSlider.value = String(state.t);
    el.timeVal.textContent = state.t.toFixed(2) + " / " + state.nIters;
  }

  function toSup(num) {
    const map = ["⁰", "¹", "²", "³", "⁴", "⁵", "⁶", "⁷", "⁸", "⁹"];
    return String(num)
      .split("")
      .map((ch) => map[Number(ch)] || ch)
      .join("");
  }

  function toSub(num) {
    const map = ["₀", "₁", "₂", "₃", "₄", "₅", "₆", "₇", "₈", "₉"];
    return String(num)
      .split("")
      .map((ch) => map[Number(ch)] || ch)
      .join("");
  }

  function updateInspector() {
    const idx = renderer.hoveredIdx >= 0 ? renderer.hoveredIdx : renderer.selectedIdx;
    if (idx < 0 || !state.orbits || !state.geom) {
      el.inspectorPill.classList.add("hidden");
      return;
    }
    const pinned = renderer.selectedIdx === idx;
    el.inspectorHead.textContent = pinned ? "Órbita fijada (clic fuera para soltar)" : "Órbita (clic para fijar)";
    const parts = [];
    const maxShow = Math.min(state.orbits.steps, 7);
    for (let s = 0; s < maxShow; s++) {
      parts.push("x" + s + "=" + state.geom.formatPadic(state.orbits.Xs[s][idx], state.orbits.Ys[s][idx], 4));
    }
    if (state.orbits.steps > maxShow) parts.push("…");
    el.inspectorOrbit.textContent = parts.join("  →  ");
    el.inspectorPill.classList.remove("hidden");
  }

  // -------------------------------------------------------------------------
  // Bucle de animación a 60 FPS
  // -------------------------------------------------------------------------
  function tick(nowMs) {
    if (state.lastFrameMs === 0) state.lastFrameMs = nowMs;
    const dt = Math.min(0.1, (nowMs - state.lastFrameMs) / 1000);
    state.lastFrameMs = nowMs;

    if (state.playing && state.orbits) {
      state.t += dt * state.speed;
      if (state.t >= state.nIters) {
        if (state.loop) {
          state.t = 0;
        } else {
          state.t = state.nIters;
          setPlaying(false);
        }
      }
      updateHudReadout();
    }

    renderer.render(state.t);
    if (state.mode === "mandelbrot") {
      mandelRenderer.render();
    }
    requestAnimationFrame(tick);
  }

  function setPlaying(flag) {
    state.playing = flag;
    el.btnPlay.textContent = flag ? "⏸ Pausa" : "▶ Play";
  }

  // -------------------------------------------------------------------------
  // Eventos de interfaz
  // -------------------------------------------------------------------------
  let exprDebounce = null;
  el.exprInput.addEventListener("input", () => {
    state.expr = el.exprInput.value;
    state.activePresetId = "";
    syncPresetUi();
    if (exprDebounce) clearTimeout(exprDebounce);
    exprDebounce = setTimeout(() => recomputeDynamics(false), 110);
  });

  function bindParamSlider(inputEl, valEl, key) {
    inputEl.addEventListener("input", () => {
      const v = Number(inputEl.value);
      state[key] = v;
      valEl.textContent = String(v);
      recomputeDynamics(false);
    });
  }
  bindParamSlider(el.paramA, el.paramAVal, "a");
  bindParamSlider(el.paramB, el.paramBVal, "b");
  bindParamSlider(el.paramC, el.paramCVal, "c");

  el.btnResetParams.addEventListener("click", () => {
    const found = PRESETS.find((x) => x.id === state.activePresetId);
    state.a = found ? found.a : 1;
    state.b = found ? found.b : 1;
    state.c = found ? found.c : 0;
    el.paramA.value = String(state.a);
    el.paramB.value = String(state.b);
    el.paramC.value = String(state.c);
    el.paramAVal.textContent = String(state.a);
    el.paramBVal.textContent = String(state.b);
    el.paramCVal.textContent = String(state.c);
    recomputeDynamics(false);
  });

  el.primeGroup.addEventListener("click", (ev) => {
    const btn = ev.target.closest(".seg-btn");
    if (!btn) return;
    const p = Number(btn.dataset.p);
    if (p === state.p) return;
    rebuildGeometry(p);
    if (state.mode === "mandelbrot") return;
    const activePreset = PRESETS.find((x) => x.id === state.activePresetId);
    if (activePreset && activePreset.exprForP) {
      state.expr = activePreset.exprForP(p);
      el.exprInput.value = state.expr;
    }
    recomputeDynamics(true);
  });

  el.itersSlider.addEventListener("input", () => {
    state.nIters = Number(el.itersSlider.value);
    el.itersVal.textContent = String(state.nIters);
    if (state.mode === "mandelbrot") recomputeMandelDynamics(false);
    else recomputeDynamics(false);
  });

  el.presetSelect.addEventListener("change", () => {
    applyPreset(el.presetSelect.value);
  });

  el.btnPlay.addEventListener("click", () => {
    if (!state.playing && state.t >= state.nIters - 0.001) state.t = 0;
    setPlaying(!state.playing);
  });

  el.btnPrev.addEventListener("click", () => {
    setPlaying(false);
    state.t = Math.max(0, Math.floor(state.t - 0.01));
    updateHudReadout();
  });

  el.btnNext.addEventListener("click", () => {
    setPlaying(false);
    state.t = Math.min(state.nIters, Math.floor(state.t) + 1);
    updateHudReadout();
  });

  el.btnResetTime.addEventListener("click", () => {
    state.t = 0;
    updateHudReadout();
  });

  el.timeSlider.addEventListener("input", () => {
    setPlaying(false);
    state.t = Number(el.timeSlider.value);
    updateHudReadout();
  });

  el.speedSlider.addEventListener("input", () => {
    state.speed = Number(el.speedSlider.value);
    el.speedVal.textContent = state.speed.toFixed(2) + "×";
  });

  el.toggleLoop.addEventListener("change", () => {
    state.loop = el.toggleLoop.checked;
  });

  function syncLayers() {
    renderer.setLayers({
      trails: el.toggleTrails.checked,
      rings: el.toggleRings.checked,
      backdrop: el.toggleBackdrop.checked,
      labels: el.toggleLabels.checked,
    });
  }
  el.toggleTrails.addEventListener("change", syncLayers);
  el.toggleRings.addEventListener("change", syncLayers);
  el.toggleBackdrop.addEventListener("change", syncLayers);
  el.toggleLabels.addEventListener("change", syncLayers);

  el.colorSchemeSelect.addEventListener("change", () => {
    applyColorScheme(el.colorSchemeSelect.value);
  });

  el.densityGroup.addEventListener("click", (ev) => {
    const btn = ev.target.closest(".seg-btn");
    if (!btn) return;
    const d = btn.dataset.density;
    if (d === state.density) return;
    applyDensity(d);
  });

  // Eventos del modo Mandelbrot z² + c
  el.modeTabs.addEventListener("click", (ev) => {
    const btn = ev.target.closest(".mode-tab");
    if (!btn) return;
    switchMode(btn.dataset.mode);
  });

  el.mandelPrecSelect.addEventListener("change", () => {
    state.mandelPrec = Number(el.mandelPrecSelect.value);
    setMandelParam(state.mandelCX, state.mandelCY, false);
  });

  el.mandelColorMode.addEventListener("change", () => {
    state.mandelColorMode = el.mandelColorMode.value;
    mandelRenderer.setColorMode(state.mandelColorMode);
    renderMandelLegend();
    if (state.mandelClass) setMandelParam(state.mandelCX, state.mandelCY, false);
    else mandelRenderer.render();
  });

  el.mandelResGroup.addEventListener("click", (ev) => {
    const btn = ev.target.closest(".seg-btn");
    if (!btn) return;
    const res = btn.dataset.res;
    if (res === state.mandelRes) return;
    state.mandelRes = res;
    const btns = el.mandelResGroup.querySelectorAll(".seg-btn");
    for (let i = 0; i < btns.length; i++) {
      btns[i].classList.toggle("active", btns[i].dataset.res === res);
    }
    refreshMandelbrotViewport();
  });

  let mandelDebounce = null;
  el.mandelCInt.addEventListener("input", () => {
    if (mandelDebounce) clearTimeout(mandelDebounce);
    mandelDebounce = setTimeout(() => {
      try {
        const [X, Y] = parseMandelInput(el.mandelCInt.value);
        el.mandelCRow.classList.remove("error");
        setMandelParam(X, Y, false);
      } catch (_err) {
        el.mandelCRow.classList.add("error");
      }
    }, 150);
  });

  function stepMandelC(delta) {
    if (state.geom.classifyRegion(state.mandelCX, state.mandelCY) === "inf") {
      setMandelParam(modPos(delta, state.geom.mod), 1n, false);
      return;
    }
    const cBig = state.geom.affineValue(state.mandelCX, state.mandelCY);
    setMandelParam(modPos(cBig + delta, state.geom.mod), 1n, false);
  }
  el.btnCMinus.addEventListener("click", () => stepMandelC(-1n));
  el.btnCPlus.addEventListener("click", () => stepMandelC(1n));
  el.btnCPlusP.addEventListener("click", () => stepMandelC(state.geom.pBig));
  el.btnCRand.addEventListener("click", () => {
    const dispMod = state.geom.pBig ** BigInt(state.mandelPrec);
    const span = dispMod > 1000000000n ? 1000000000 : Number(dispMod);
    const rVal = BigInt(Math.floor(Math.random() * span));
    setMandelParam(rVal, 1n, true);
  });

  el.toggleCritOrbit.addEventListener("change", () => {
    state.showCritOrbit = el.toggleCritOrbit.checked;
    if (state.mode === "mandelbrot" && state.mandelClass) {
      const critEmb = state.mandelClass.critOrbit.map((pt) => state.geom.embedPoint(pt.X, pt.Y));
      renderer.setCriticalOrbit(critEmb, state.showCritOrbit);
    }
  });

  el.btnMandelZp.addEventListener("click", () => {
    mandelRenderer.resetCamera("zp");
    refreshMandelbrotViewport();
  });
  el.btnMandelAll.addEventListener("click", () => {
    mandelRenderer.resetCamera("all");
    refreshMandelbrotViewport();
  });

  // Interacción ratón en el canvas Mandelbrot (clic para elegir c, arrastrar para mover, rueda para zoom)
  let mDragging = false;
  let mMoved = false;
  let mLastX = 0;
  let mLastY = 0;

  el.mandelbrotCanvas.addEventListener("mousedown", (ev) => {
    mDragging = true;
    mMoved = false;
    mLastX = ev.clientX;
    mLastY = ev.clientY;
  });

  window.addEventListener("mousemove", (ev) => {
    if (state.mode !== "mandelbrot") return;
    const rect = el.mandelbrotCanvas.getBoundingClientRect();
    const sx = ev.clientX - rect.left;
    const sy = ev.clientY - rect.top;

    if (mDragging) {
      const dx = ev.clientX - mLastX;
      const dy = ev.clientY - mLastY;
      if (Math.hypot(dx, dy) > 2) mMoved = true;
      mandelRenderer.panByScreenDelta(dx, dy);
      mandelRenderer.render();
      scheduleMandelRefresh();
      mLastX = ev.clientX;
      mLastY = ev.clientY;
      return;
    }

    if (sx >= 0 && sx <= rect.width && sy >= 0 && sy <= rect.height) {
      const hit = mandelRenderer.pickParam(sx, sy);
      if (hit !== mandelRenderer.hoveredIdx) {
        mandelRenderer.hoveredIdx = hit;
        if (hit >= 0) {
          const pt = state.mandelSpace[hit];
          const dispMod = state.geom.pBig ** BigInt(state.mandelPrec);
          const hRgb = colorForMandelParam(pt.cls, state.mandelColorMode);
          el.mandelHoverClass.textContent = pt.cls.label;
          el.mandelHoverClass.style.color =
            "rgb(" +
            Math.min(255, Math.round(0.65 * hRgb[0] + 0.35 * 255)) +
            "," +
            Math.min(255, Math.round(0.65 * hRgb[1] + 0.35 * 255)) +
            "," +
            Math.min(255, Math.round(0.65 * hRgb[2] + 0.35 * 255)) +
            ")";
          el.mandelHoverVal.textContent =
            pt.region === "inf"
              ? "c = " + state.geom.formatPadic(pt.X, pt.Y, 5)
              : "c = " +
                modPos(state.geom.affineValue(pt.X, pt.Y), dispMod).toString() +
                "  ·  P=(" +
                pt.cls.period +
                ", " +
                pt.cls.periodModP2 +
                ", " +
                pt.cls.periodModP3 +
                ")  ·  " +
                pt.cls.depthLabel;
          el.mandelHoverPill.classList.remove("hidden");
        } else {
          el.mandelHoverPill.classList.add("hidden");
        }
        mandelRenderer.render();
      }
    } else if (mandelRenderer.hoveredIdx !== -1) {
      mandelRenderer.hoveredIdx = -1;
      el.mandelHoverPill.classList.add("hidden");
      mandelRenderer.render();
    }
  });

  window.addEventListener("mouseup", (ev) => {
    if (!mDragging) return;
    mDragging = false;
    if (!mMoved && state.mode === "mandelbrot") {
      const rect = el.mandelbrotCanvas.getBoundingClientRect();
      const hit = mandelRenderer.pickParam(ev.clientX - rect.left, ev.clientY - rect.top);
      if (hit >= 0) {
        const pt = state.mandelSpace[hit];
        setMandelParam(pt.X, pt.Y, true);
      }
    }
  });

  el.mandelbrotCanvas.addEventListener(
    "wheel",
    (ev) => {
      ev.preventDefault();
      const rect = el.mandelbrotCanvas.getBoundingClientRect();
      const factor = ev.deltaY < 0 ? 1.20 : 1 / 1.20;
      mandelRenderer.zoomAtScreen(ev.clientX - rect.left, ev.clientY - rect.top, factor);
      mandelRenderer.render();
      scheduleMandelRefresh();
    },
    { passive: false }
  );

  el.mandelbrotCanvas.addEventListener("dblclick", (ev) => {
    const rect = el.mandelbrotCanvas.getBoundingClientRect();
    mandelRenderer.zoomAtScreen(ev.clientX - rect.left, ev.clientY - rect.top, 3.5);
    refreshMandelbrotViewport();
  });

  el.btnCamAll.addEventListener("click", () => renderer.resetCamera("all"));
  el.btnCamZp.addEventListener("click", () => renderer.resetCamera("zp"));
  el.btnExportPng.addEventListener("click", () => {
    renderer.exportPNG("padic_lab_p" + state.p + "_n" + Math.round(state.t) + ".png");
  });

  el.inspectorClose.addEventListener("click", () => {
    renderer.selectedIdx = -1;
    renderer.hoveredIdx = -1;
    updateInspector();
  });

  // Interacción con ratón (zoom, paneo, hover/clic en bolas)
  let dragging = false;
  let moved = false;
  let lastX = 0;
  let lastY = 0;

  el.canvas.addEventListener("mousedown", (ev) => {
    dragging = true;
    moved = false;
    lastX = ev.clientX;
    lastY = ev.clientY;
  });

  window.addEventListener("mousemove", (ev) => {
    const rect = el.canvas.getBoundingClientRect();
    const sx = ev.clientX - rect.left;
    const sy = ev.clientY - rect.top;

    if (dragging) {
      const dx = ev.clientX - lastX;
      const dy = ev.clientY - lastY;
      if (Math.hypot(dx, dy) > 2) moved = true;
      renderer.panByScreenDelta(dx, dy);
      lastX = ev.clientX;
      lastY = ev.clientY;
      return;
    }

    if (
      sx >= 0 &&
      sx <= rect.width &&
      sy >= 0 &&
      sy <= rect.height &&
      !(state.mode === "mandelbrot" && el.mandelbrotPane.contains(ev.target))
    ) {
      const hit = renderer.pickBall(sx, sy);
      if (hit !== renderer.hoveredIdx) {
        renderer.hoveredIdx = hit;
        el.canvas.style.cursor = hit >= 0 ? "pointer" : "grab";
        updateInspector();
      }
    } else if (renderer.hoveredIdx !== -1) {
      renderer.hoveredIdx = -1;
      updateInspector();
    }
  });

  window.addEventListener("mouseup", (ev) => {
    if (!dragging) return;
    dragging = false;
    if (!moved) {
      const rect = el.canvas.getBoundingClientRect();
      const hit = renderer.pickBall(ev.clientX - rect.left, ev.clientY - rect.top);
      renderer.selectedIdx = hit;
      updateInspector();
    }
  });

  el.canvas.addEventListener(
    "wheel",
    (ev) => {
      ev.preventDefault();
      const rect = el.canvas.getBoundingClientRect();
      const sx = ev.clientX - rect.left;
      const sy = ev.clientY - rect.top;
      const factor = ev.deltaY < 0 ? 1.14 : 1 / 1.14;
      renderer.zoomAtScreen(sx, sy, factor);
    },
    { passive: false }
  );

  // Atajos de teclado (ignorados al escribir en el input)
  window.addEventListener("keydown", (ev) => {
    const tag = ev.target && ev.target.tagName ? ev.target.tagName.toLowerCase() : "";
    if (tag === "input" || tag === "select" || tag === "textarea") return;
    if (ev.code === "Space") {
      ev.preventDefault();
      if (!state.playing && state.t >= state.nIters - 0.001) state.t = 0;
      setPlaying(!state.playing);
    } else if (ev.key === "ArrowLeft") {
      setPlaying(false);
      state.t = Math.max(0, Math.floor(state.t - 0.01));
      updateHudReadout();
    } else if (ev.key === "ArrowRight") {
      setPlaying(false);
      state.t = Math.min(state.nIters, Math.floor(state.t) + 1);
      updateHudReadout();
    } else if (ev.key === "r" || ev.key === "R") {
      state.t = 0;
      updateHudReadout();
    } else if (ev.key === "0") {
      renderer.resetCamera("all");
    }
  });

  function handleResize() {
    const dynRect = el.canvas.parentElement.getBoundingClientRect();
    if (dynRect.width > 0 && dynRect.height > 0) {
      renderer.resize(dynRect.width, dynRect.height);
    }
    if (state.mode === "mandelbrot") {
      const mRect = el.mandelbrotPane.getBoundingClientRect();
      if (mRect.width > 0 && mRect.height > 0) {
        mandelRenderer.resize(mRect.width, mRect.height);
        mandelRenderer.render();
      }
    }
  }
  window.addEventListener("resize", handleResize);

  // Arranque inicial
  buildPresetControls();
  renderMandelLegend();
  handleResize();
  rebuildGeometry(state.p);
  applyPreset(PRESETS[0].id);
  requestAnimationFrame(tick);
})();
