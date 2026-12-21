/* global window, document, module, require */
(function (root) {
  "use strict";

  const padic =
    (root.QpLab && root.QpLab.normalizeHomogeneous ? root.QpLab : null) ||
    (typeof require !== "undefined" ? require("./padic.js") : null);

  const { modPos, modInv, vpBig, normalizeHomogeneous, rgbCss } = padic;

  function hsvToRgbLocal(h, s, v) {
    const hh = ((h % 1) + 1) % 1;
    const i = Math.floor(hh * 6);
    const f = hh * 6 - i;
    const p = v * (1 - s);
    const q = v * (1 - f * s);
    const t = v * (1 - (1 - f) * s);
    let r, g, b;
    switch (i % 6) {
      case 0: r = v; g = t; b = p; break;
      case 1: r = q; g = v; b = p; break;
      case 2: r = p; g = v; b = t; break;
      case 3: r = p; g = q; b = v; break;
      case 4: r = t; g = p; b = v; break;
      default: r = v; g = p; b = q; break;
    }
    return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
  }

  function multOrderModP(lambda, p) {
    if (lambda <= 0 || lambda % p === 0) return 0;
    let cur = lambda % p;
    let order = 1;
    while (cur !== 1 && order < p) {
      cur = (cur * lambda) % p;
      order++;
    }
    return order;
  }

  const MANDEL_LEGEND = [
    ["#ffbe0b", "Atractor k=1"],
    ["#ff3d9a", "Atractor k=2"],
    ["#34d399", "Atractor k=3"],
    ["#ff7b54", "Atractor k≥4"],
    ["#a78bfa", "Siegel (indif.)"],
    ["#22d3ee", "Parabólico"],
    ["#475569", "Escapa (|c|ₚ>1)"],
  ];

  // -------------------------------------------------------------------------
  // Clasificación exacta de f_c(z) = z² + c para c = Xc/Yc en P¹(Q_p)
  // -------------------------------------------------------------------------

  function makeQuadEvaluator(Xc, Yc) {
    return function evalQuad(X, Y) {
      // f_c(X/Y) = X²/Y² + Xc/Yc = (X² Yc + Xc Y²) / (Y² Yc)
      const y2 = Y * Y;
      return [X * X * Yc + Xc * y2, y2 * Yc];
    };
  }

  function classifyQuadParam(Xc, Yc, geom) {
    const p = geom.p;
    const pBig = geom.pBig;
    const mod = geom.mod;
    const prec = geom.prec;
    const [nx, ny] = normalizeHomogeneous(Xc, Yc, pBig, mod, prec);
    const region = geom.classifyRegion(nx, ny);

    // Órbita crítica exacta en coordenadas homogéneas (primeros 10 pasos)
    const evalQ = makeQuadEvaluator(nx, ny);
    const critOrbit = [{ X: 0n, Y: 1n }];
    let ox = 0n;
    let oy = 1n;
    for (let s = 0; s < 10; s++) {
      const [rx, ry] = evalQ(ox, oy);
      [ox, oy] = normalizeHomogeneous(rx, ry, pBig, mod, prec);
      critOrbit.push({ X: ox, Y: oy });
    }

    // Caso 1: |c|_p > 1  =>  la órbita crítica escapa a ∞ (fuera del Mandelbrot p-ádico)
    if (region === "inf") {
      const w = geom.inverseValue(nx, ny);
      const vw = w === 0n ? prec + 1 : vpBig(w, pBig, prec);
      const glow = Math.min(1, vw / 4);
      const rgb = hsvToRgbLocal(212 / 360, 0.42 - 0.14 * glow, 0.36 + 0.30 * glow);
      return {
        category: "escape",
        label: "Escapa a ∞ (|c|ₚ > 1)",
        shortLabel: "Escapa a ∞",
        preperiod: 0,
        period: 0,
        multiplierModP: null,
        multiplierOrder: 0,
        depthVal: vw,
        depthLabel: w === 0n ? "∞ exacto" : "vₚ(1/c) = " + vw,
        isSuperattracting: false,
        rgb,
        critOrbit,
      };
    }

    // Caso 2: c ∈ Z_p (entero p-ádico mod p^prec)
    const cBig = geom.affineValue(nx, ny);
    const cModP = Number(cBig % pBig);

    // Órbita reducida módulo p: z_0 = 0, z_{j+1} = z_j² + c mod p
    const seen = new Map();
    const redOrbit = [];
    let z = 0;
    while (!seen.has(z)) {
      seen.set(z, redOrbit.length);
      redOrbit.push(z);
      z = (z * z + cModP) % p;
    }
    const mu = seen.get(z);
    const k = redOrbit.length - mu;

    // Multiplicador del ciclo reducido: λ = ∏ (2 z_{mu+j}) mod p
    let lambda = 1;
    for (let j = 0; j < k; j++) {
      lambda = (lambda * ((2 * redOrbit[mu + j]) % p)) % p;
    }

    // Subcaso 2a: μ = 0 (λ ≡ 0 mod p) => ciclo atractor / superatractor en Z_p
    if (mu === 0) {
      let fk0 = 0n;
      for (let j = 0; j < k; j++) {
        fk0 = (fk0 * fk0 + cBig) % mod;
      }
      const depthVal = vpBig(fk0, pBig, prec);
      const isSuper = depthVal >= prec;
      const glow = Math.min(1, Math.max(0, (depthVal - 1) / 5));

      let category, hue, shortLabel;
      if (k === 1) {
        category = "attr_1";
        hue = 42 / 360;
        shortLabel = isSuper ? "Superatractor k=1" : "Atractor k=1";
      } else if (k === 2) {
        category = "attr_2";
        hue = 332 / 360;
        shortLabel = isSuper ? "Superatractor k=2" : "Atractor k=2";
      } else if (k === 3) {
        category = "attr_3";
        hue = 148 / 360;
        shortLabel = isSuper ? "Superatractor k=3" : "Atractor k=3";
      } else {
        category = "attr_k";
        hue = (16 + ((k - 4) * 14) % 40) / 360;
        shortLabel = isSuper ? "Superatractor k=" + k : "Atractor k=" + k;
      }

      const rgb = hsvToRgbLocal(hue, 0.88 - 0.34 * glow, 0.66 + 0.34 * glow);
      return {
        category,
        label: (isSuper ? "Centro superatractor" : "Ciclo atractor") + " · período " + k,
        shortLabel,
        preperiod: 0,
        period: k,
        multiplierModP: 0,
        multiplierOrder: 0,
        depthVal,
        depthLabel: "vₚ(fᵏ(0)) = " + (depthVal >= prec ? "≥" + prec : depthVal),
        isSuperattracting: isSuper,
        rgb,
        critOrbit,
      };
    }

    // Subcaso 2b: μ > 0 => indiferente (Siegel) o parabólico, con faros Misiurewicz
    let zMu = 0n;
    let zCur = 0n;
    for (let j = 1; j <= mu + k; j++) {
      zCur = (zCur * zCur + cBig) % mod;
      if (j === mu) zMu = zCur;
    }
    const diff = modPos(zCur - zMu, mod);
    const depthVal = vpBig(diff, pBig, prec);
    const glow = Math.min(1, Math.max(0, (depthVal - 1) / 5));
    const ord = multOrderModP(lambda, p);
    const isParabolic = lambda === 1;

    if (isParabolic) {
      const rgb = hsvToRgbLocal(188 / 360, 0.82 - 0.36 * glow, 0.68 + 0.32 * glow);
      return {
        category: "parabolic",
        label: "Parabólico / Misiurewicz · k = " + k,
        shortLabel: "Parabólico k=" + k,
        preperiod: mu,
        period: k,
        multiplierModP: lambda,
        multiplierOrder: 1,
        depthVal,
        depthLabel: "vₚ(Δ) = " + (depthVal >= prec ? "≥" + prec : depthVal),
        isSuperattracting: false,
        rgb,
        critOrbit,
      };
    }

    // Indiferente (Siegel): violeta -> índigo con brillo hacia puntos Misiurewicz
    const hue = (254 + ((ord - 2) * 12) % 36) / 360;
    const rgb = hsvToRgbLocal(hue, 0.78 - 0.34 * glow, 0.64 + 0.36 * glow);
    return {
      category: "indiff",
      label: "Indiferente (Siegel) · k = " + k,
      shortLabel: "Siegel k=" + k + " (ord " + ord + ")",
      preperiod: mu,
      period: k,
      multiplierModP: lambda,
      multiplierOrder: ord,
      depthVal,
      depthLabel: "vₚ(Δ) = " + (depthVal >= prec ? "≥" + prec : depthVal),
      isSuperattracting: false,
      rgb,
      critOrbit,
    };
  }

  // -------------------------------------------------------------------------
  // Levantamiento de Hensel para el centro superatractivo de período 3
  // h(c) = c³ + 2c² + c + 1 = 0
  // -------------------------------------------------------------------------

  function findPeriod3Center(geom) {
    const p = geom.p;
    const pBig = geom.pBig;
    const mod = geom.mod;

    let root0 = -1;
    for (let c = 1; c < p; c++) {
      const h = (c * c * c + 2 * c * c + c + 1) % p;
      const dh = (3 * c * c + 4 * c + 1) % p;
      if (h === 0 && dh !== 0) {
        root0 = c;
        break;
      }
    }
    if (root0 < 0) return null;

    // Levantamiento cuadrático de Newton-Hensel hasta mod p^prec
    let x = BigInt(root0);
    let curMod = pBig;
    while (curMod < mod) {
      const nextMod = curMod * curMod > mod ? mod : curMod * curMod;
      const h = modPos(x * x * x + 2n * x * x + x + 1n, nextMod);
      const dh = modPos(3n * x * x + 4n * x + 1n, nextMod);
      x = modPos(x - h * modInv(dh, nextMod), nextMod);
      curMod = nextMod;
    }
    return x;
  }

  function getNotableParams(geom) {
    const mod = geom.mod;
    const list = [
      { id: "zero", label: "0 (k=1)", desc: "Superatractor de período 1", X: 0n, Y: 1n },
      { id: "basilica", label: "−1 (Basílica)", desc: "Superatractor de período 2", X: mod - 1n, Y: 1n },
    ];

    const c3 = findPeriod3Center(geom);
    if (c3 !== null) {
      list.push({
        id: "period3",
        label: "c* (k=3)",
        desc: "Centro superatractivo de período 3 (Hensel)",
        X: c3,
        Y: 1n,
      });
    }

    list.push({
      id: "misiurewicz",
      label: "−2 (Misiurewicz)",
      desc: "Pre-periódico exacto: 0 → −2 → 2 → 2",
      X: mod - 2n,
      Y: 1n,
    });

    // Buscar un parámetro indiferente (Siegel) o parabólico representativo en F_p
    for (let c = 1; c < geom.p; c++) {
      if (c === geom.p - 1 || c === geom.p - 2) continue;
      const cls = classifyQuadParam(BigInt(c), 1n, geom);
      if (cls.category === "indiff" || cls.category === "parabolic") {
        list.push({
          id: "sample_indiff",
          label: "c=" + c + " (" + (cls.category === "parabolic" ? "Parab." : "Siegel") + ")",
          desc: cls.label,
          X: BigInt(c),
          Y: 1n,
        });
        break;
      }
    }

    list.push({
      id: "escape",
      label: "1/p (Escapa)",
      desc: "|c|ₚ = p > 1, fuera del conjunto de Mandelbrot",
      X: 1n,
      Y: geom.pBig,
    });

    return list;
  }

  // -------------------------------------------------------------------------
  // Muestreo denso del espacio de parámetros c ∈ P¹(Q_p)
  // -------------------------------------------------------------------------

  function enumerateCodes(geom, depth) {
    const out = [];
    function rec(level, prefix) {
      if (level === depth) {
        out.push(prefix);
        return;
      }
      rec(level + 1, prefix.concat(0));
      for (let k = 0; k < geom.residueOrder.length; k++) {
        rec(level + 1, prefix.concat(geom.residueOrder[k]));
      }
    }
    rec(0, []);
    return out;
  }

  function digitsToBigInt(digits, pBig, startPow) {
    let val = 0n;
    let pow = pBig ** BigInt(startPow);
    for (let i = 0; i < digits.length; i++) {
      val += BigInt(digits[i]) * pow;
      pow *= pBig;
    }
    return val;
  }

  function sampleMandelbrotSpace(geom) {
    const p = geom.p;
    const pBig = geom.pBig;
    const mod = geom.mod;
    const prec = geom.prec;

    const zpDepth = p === 3 ? 5 : p === 5 ? 4 : p === 7 ? 3 : 2;
    const infDepth = p === 3 ? 4 : p === 5 ? 3 : p === 7 ? 2 : 1;

    const zpCodes = enumerateCodes(geom, zpDepth);
    const infCodes = enumerateCodes(geom, infDepth);
    const params = [];

    function pushParam(Xraw, Yraw) {
      const [X, Y] = normalizeHomogeneous(Xraw, Yraw, pBig, mod, prec);
      const emb = geom.embedPoint(X, Y);
      const cls = classifyQuadParam(X, Y, geom);
      params.push({
        X,
        Y,
        re: emb.re,
        im: emb.im,
        r: emb.r,
        atInf: emb.atInf,
        region: emb.region,
        cls,
        coreRgb: cls.rgb.map((ch) => Math.min(255, Math.round(0.68 * ch + 0.32 * 255))),
      });
    }

    // 1. Disco central c ∈ p Z_p
    for (let i = 0; i < zpCodes.length; i++) {
      const c = digitsToBigInt(zpCodes[i], pBig, 1);
      pushParam(c, 1n);
    }

    // 2. Discos unitarios c ∈ Z_p^*
    for (let k = 0; k < p - 1; k++) {
      const d0 = BigInt(geom.residueOrder[k]);
      for (let i = 0; i < zpCodes.length; i++) {
        const c = d0 + digitsToBigInt(zpCodes[i], pBig, 1);
        pushParam(c, 1n);
      }
    }

    // 3. Región de escape |c|_p > 1 (capa v_p(1/c) = 1)
    for (let k = 0; k < p - 1; k++) {
      const a1 = BigInt(geom.residueOrder[k]) * pBig;
      for (let i = 0; i < infCodes.length; i++) {
        const w = a1 + digitsToBigInt(infCodes[i], pBig, 2);
        pushParam(1n, w);
      }
    }

    return params;
  }

  // -------------------------------------------------------------------------
  // Renderizador Canvas 2D del espacio de parámetros c
  // -------------------------------------------------------------------------

  class MandelbrotCanvasRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d", { alpha: false });
      this.bgCanvas = document.createElement("canvas");
      this.bgCtx = this.bgCanvas.getContext("2d", { alpha: false });
      this.bgDirty = true;

      this.geom = null;
      this.params = [];
      this.backdropCircles = [];
      this.width = 600;
      this.height = 600;
      this.dpr = 1;
      this.cam = { cx: 0, cy: 0, zoom: 1.0 };

      this.selectedC = null; // { re, im, atInf }
      this.hoveredIdx = -1;
      this.lastScreenX = new Float32Array(0);
      this.lastScreenY = new Float32Array(0);
    }

    resize(cssWidth, cssHeight) {
      const w = Math.max(100, Math.floor(cssWidth));
      const h = Math.max(100, Math.floor(cssHeight));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (w === this.width && h === this.height && dpr === this.dpr) return;
      this.width = w;
      this.height = h;
      this.dpr = dpr;
      this.canvas.width = Math.floor(w * dpr);
      this.canvas.height = Math.floor(h * dpr);
      this.bgCanvas.width = Math.floor(w * dpr);
      this.bgCanvas.height = Math.floor(h * dpr);
      this.bgDirty = true;
    }

    setData(geom, params, backdropCircles) {
      this.geom = geom;
      this.params = params;
      this.backdropCircles = backdropCircles || [];
      this.lastScreenX = new Float32Array(params.length);
      this.lastScreenY = new Float32Array(params.length);
      this.hoveredIdx = -1;
      this.bgDirty = true;
    }

    setSelectedParam(emb) {
      this.selectedC = emb;
    }

    resetCamera(mode) {
      if (!this.geom) return;
      this.cam.cx = 0;
      this.cam.cy = 0;
      if (mode === "all") {
        this.cam.zoom = 1.0;
      } else {
        // Por defecto enfocamos Z_p (donde vive el conjunto de Mandelbrot |c|_p <= 1)
        this.cam.zoom = this.geom.limit / (1.0 + this.geom.r0 + 0.45);
      }
      this.bgDirty = true;
    }

    pixelsPerUnit() {
      const limit = this.geom ? this.geom.limit : 9.0;
      const minDim = Math.min(this.width, this.height);
      return (minDim * 0.47 * this.cam.zoom) / limit;
    }

    worldToScreen(wx, wy) {
      const ppu = this.pixelsPerUnit();
      return {
        x: this.width * 0.5 + (wx - this.cam.cx) * ppu,
        y: this.height * 0.5 - (wy - this.cam.cy) * ppu,
      };
    }

    screenToWorld(sx, sy) {
      const ppu = this.pixelsPerUnit();
      return {
        x: this.cam.cx + (sx - this.width * 0.5) / ppu,
        y: this.cam.cy - (sy - this.height * 0.5) / ppu,
      };
    }

    panByScreenDelta(dx, dy) {
      const ppu = this.pixelsPerUnit();
      this.cam.cx -= dx / ppu;
      this.cam.cy += dy / ppu;
      this.bgDirty = true;
    }

    zoomAtScreen(screenX, screenY, factor) {
      const before = this.screenToWorld(screenX, screenY);
      this.cam.zoom = Math.max(0.45, Math.min(90, this.cam.zoom * factor));
      const ppu = this.pixelsPerUnit();
      this.cam.cx = before.x - (screenX - this.width * 0.5) / ppu;
      this.cam.cy = before.y + (screenY - this.height * 0.5) / ppu;
      this.bgDirty = true;
    }

    pickParam(sx, sy) {
      let best = -1;
      let bestD2 = 22 * 22;
      for (let i = 0; i < this.params.length; i++) {
        const dx = this.lastScreenX[i] - sx;
        const dy = this.lastScreenY[i] - sy;
        const d2 = dx * dx + dy * dy;
        if (d2 < bestD2) {
          bestD2 = d2;
          best = i;
        }
      }
      return best;
    }

    rebuildCache() {
      const ctx = this.bgCtx;
      const w = this.width;
      const h = this.height;
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.fillStyle = "#04060a";
      ctx.fillRect(0, 0, w, h);
      if (!this.geom) {
        this.bgDirty = false;
        return;
      }

      const ppu = this.pixelsPerUnit();
      const halfW = w * 0.5;
      const halfH = h * 0.5;
      const cxCam = this.cam.cx;
      const cyCam = this.cam.cy;

      // 1. Anillos guía sutiles del espacio de parámetros
      ctx.lineWidth = 0.7;
      for (let i = 0; i < this.backdropCircles.length; i++) {
        const c = this.backdropCircles[i];
        const sx = halfW + (c.cx - cxCam) * ppu;
        const sy = halfH - (c.cy - cyCam) * ppu;
        const sr = c.r * ppu;
        if (sr < 3.0 || sr > w * 2) continue;
        if (sx + sr < -4 || sx - sr > w + 4 || sy + sr < -4 || sy - sr > h + 4) continue;
        ctx.strokeStyle = c.layer === "inf" ? "rgba(100,116,139,0.16)" : "rgba(148,163,184,0.18)";
        ctx.beginPath();
        ctx.arc(sx, sy, sr, 0, Math.PI * 2);
        ctx.stroke();
      }

      // 2. Parámetros clasificados (bolas con halo según profundidad v_p)
      for (let i = 0; i < this.params.length; i++) {
        const pt = this.params[i];
        const sx = halfW + (pt.re - cxCam) * ppu;
        const sy = halfH - (pt.im - cyCam) * ppu;
        this.lastScreenX[i] = sx;
        this.lastScreenY[i] = sy;
        if (sx < -24 || sx > w + 24 || sy < -24 || sy > h + 24) continue;

        const dVal = pt.cls.depthVal;
        const isHot = pt.region !== "inf" && dVal >= 3;
        const sr = Math.max(1.8, Math.min(8.5, pt.r * ppu * 0.85));

        if (isHot) {
          ctx.fillStyle = rgbCss(pt.cls.rgb, 0.34);
          ctx.beginPath();
          ctx.arc(sx, sy, sr * 2.1, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = rgbCss(pt.cls.rgb, 0.18);
          ctx.beginPath();
          ctx.arc(sx, sy, sr * 1.45, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.fillStyle = rgbCss(pt.coreRgb, pt.region === "inf" ? 0.65 : 0.94);
        ctx.beginPath();
        ctx.arc(sx, sy, Math.max(1.6, sr * 0.82), 0, Math.PI * 2);
        ctx.fill();
      }

      // 3. Etiquetas de regiones en el espacio de parámetros
      const anchors = this.geom.getLabelAnchors("classic");
      ctx.font = "600 10.5px 'Inter', 'Segoe UI', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (let i = 0; i < anchors.length; i++) {
        const lb = anchors[i];
        const sx = halfW + (lb.x - cxCam) * ppu;
        const sy = halfH - (lb.y - cyCam) * ppu;
        if (sx < -30 || sx > w + 30 || sy < -20 || sy > h + 20) continue;
        ctx.fillStyle = "#cbd5e1";
        ctx.globalAlpha = 0.72;
        ctx.fillText(lb.text, sx, sy);
      }
      ctx.globalAlpha = 1.0;

      this.bgDirty = false;
    }

    render() {
      if (!this.geom) return;
      if (this.bgDirty) this.rebuildCache();

      const ctx = this.ctx;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(this.bgCanvas, 0, 0);
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

      // Anillo de hover
      if (this.hoveredIdx >= 0 && this.hoveredIdx < this.params.length) {
        const sx = this.lastScreenX[this.hoveredIdx];
        const sy = this.lastScreenY[this.hoveredIdx];
        ctx.strokeStyle = "rgba(255,255,255,0.82)";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(sx, sy, 9.5, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Mira dorada sobre el parámetro c seleccionado
      if (this.selectedC && !this.selectedC.atInf) {
        const pos = this.worldToScreen(this.selectedC.re, this.selectedC.im);
        ctx.save();
        ctx.strokeStyle = "#ffd166";
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, 11, 0, Math.PI * 2);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(pos.x - 16, pos.y);
        ctx.lineTo(pos.x - 6, pos.y);
        ctx.moveTo(pos.x + 6, pos.y);
        ctx.lineTo(pos.x + 16, pos.y);
        ctx.moveTo(pos.x, pos.y - 16);
        ctx.lineTo(pos.x, pos.y - 6);
        ctx.moveTo(pos.x, pos.y + 6);
        ctx.lineTo(pos.x, pos.y + 16);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  const exported = {
    MANDEL_LEGEND,
    makeQuadEvaluator,
    classifyQuadParam,
    findPeriod3Center,
    getNotableParams,
    sampleMandelbrotSpace,
    MandelbrotCanvasRenderer,
  };

  root.QpLab = Object.assign(root.QpLab || {}, exported);
  if (typeof module !== "undefined" && module.exports) {
    module.exports = exported;
  }
})(typeof window !== "undefined" ? window : globalThis);
