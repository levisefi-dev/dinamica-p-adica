/* global window, document */
(function (root) {
  "use strict";

  const { rgbCss } = root.QpLab;

  function smoothstep(s) {
    const u = s < 0 ? 0 : s > 1 ? 1 : s;
    return u * u * (3.0 - 2.0 * u);
  }

  // Convierte tiempo continuo t in [0, nIters] a (step, u_eased) con pausa breve en enteros
  function timeToStep(t, nIters, dwell) {
    const tc = t < 0 ? 0 : t > nIters ? nIters : t;
    if (tc >= nIters) return { k: nIters - 1, u: 1.0, displayStep: nIters, moving: false };
    const k = Math.floor(tc);
    const frac = tc - k;
    const d = dwell === undefined ? 0.14 : dwell;
    if (frac <= d) return { k, u: 0.0, displayStep: k, moving: false };
    const raw = (frac - d) / (1.0 - d);
    return { k, u: smoothstep(raw), displayStep: k + raw, moving: true };
  }

  class QpCanvasRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d", { alpha: false });
      this.bgCanvas = document.createElement("canvas");
      this.bgCtx = this.bgCanvas.getContext("2d", { alpha: false });
      this.bgDirty = true;

      this.geom = null;
      this.backdropCircles = [];
      this.balls = [];
      this.orbits = null;
      this.colorScheme = "sectors";
      this.criticalOrbit = null; // [{re, im, atInf}, ...] en modo Mandelbrot
      this.showCriticalOrbit = false;
      this.layers = {
        backdrop: true,
        trails: true,
        rings: true,
        labels: true,
      };

      this.width = 800;
      this.height = 800;
      this.dpr = 1;
      this.cam = { cx: 0, cy: 0, zoom: 1.0 }; // zoom=1 muestra [-limit, limit]

      this.hoveredIdx = -1;
      this.selectedIdx = -1;
      // Posiciones en pantalla del último frame para hit-testing instantáneo
      this.lastScreenX = new Float32Array(0);
      this.lastScreenY = new Float32Array(0);
      this.lastAlpha = new Float32Array(0);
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

    setData(geom, backdropCircles, balls, orbits) {
      const geomChanged = !this.geom || this.geom.p !== geom.p || this.backdropCircles !== backdropCircles;
      this.geom = geom;
      this.backdropCircles = backdropCircles;
      this.balls = balls;
      this.orbits = orbits;
      if (this.lastScreenX.length !== balls.length) {
        this.lastScreenX = new Float32Array(balls.length);
        this.lastScreenY = new Float32Array(balls.length);
        this.lastAlpha = new Float32Array(balls.length);
      }
      if (this.selectedIdx >= balls.length) this.selectedIdx = -1;
      if (this.hoveredIdx >= balls.length) this.hoveredIdx = -1;
      if (geomChanged) {
        this.bgDirty = true;
      }
    }

    setOrbits(orbits) {
      this.orbits = orbits;
    }

    setColorScheme(scheme) {
      this.colorScheme = scheme || "sectors";
    }

    setCriticalOrbit(critEmb, show) {
      this.criticalOrbit = critEmb || null;
      this.showCriticalOrbit = Boolean(show && critEmb && critEmb.length > 0);
    }

    setLayers(layers) {
      if (layers.backdrop !== this.layers.backdrop) this.bgDirty = true;
      this.layers = Object.assign({}, this.layers, layers);
    }

    resetCamera(mode) {
      if (!this.geom) return;
      this.cam.cx = 0;
      this.cam.cy = 0;
      if (mode === "zp") {
        // Zoom cómodo sobre el centro 0 y las unidades ±1, ±2
        this.cam.zoom = this.geom.limit / (1.0 + this.geom.r0 + 0.55);
      } else {
        this.cam.zoom = 1.0;
      }
      this.bgDirty = true;
    }

    panByScreenDelta(dx, dy) {
      const ppu = this.pixelsPerUnit();
      this.cam.cx -= dx / ppu;
      this.cam.cy += dy / ppu;
      this.bgDirty = true;
    }

    zoomAtScreen(screenX, screenY, factor) {
      const before = this.screenToWorld(screenX, screenY);
      const nextZoom = Math.max(0.45, Math.min(80, this.cam.zoom * factor));
      this.cam.zoom = nextZoom;
      const ppu = this.pixelsPerUnit();
      this.cam.cx = before.x - (screenX - this.width * 0.5) / ppu;
      this.cam.cy = before.y + (screenY - this.height * 0.5) / ppu;
      this.bgDirty = true;
    }

    pixelsPerUnit() {
      const limit = this.geom ? this.geom.limit : 9.0;
      const minDim = Math.min(this.width, this.height);
      return (minDim * 0.485 * this.cam.zoom) / limit;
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

    rebuildBackdrop() {
      const ctx = this.bgCtx;
      const w = this.width;
      const h = this.height;
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.fillStyle = "#000000";
      ctx.fillRect(0, 0, w, h);

      if (!this.geom || !this.layers.backdrop) {
        this.bgDirty = false;
        return;
      }

      const ppu = this.pixelsPerUnit();
      const halfW = w * 0.5;
      const halfH = h * 0.5;
      const cxCam = this.cam.cx;
      const cyCam = this.cam.cy;

      ctx.lineWidth = 0.85;
      const circles = this.backdropCircles;
      for (let i = 0; i < circles.length; i++) {
        const c = circles[i];
        const sx = halfW + (c.cx - cxCam) * ppu;
        const sy = halfH - (c.cy - cyCam) * ppu;
        const sr = c.r * ppu;
        if (sr < 0.45) continue;
        // Descarte rápido fuera de pantalla
        if (sx + sr < -4 || sx - sr > w + 4 || sy + sr < -4 || sy - sr > h + 4) continue;
        const alpha = c.layer === "inf" ? 0.24 : 0.31;
        ctx.strokeStyle = rgbCss(c.rgb, alpha);
        ctx.beginPath();
        ctx.arc(sx, sy, sr, 0, Math.PI * 2);
        ctx.stroke();
      }

      this.bgDirty = false;
    }

    interpolatePoint(x0, y0, x1, y1, u) {
      const abs0 = Math.hypot(x0, y0);
      const abs1 = Math.hypot(x1, y1);
      if (abs0 > 2.2 && abs1 > 2.2) {
        const th0 = Math.atan2(y0, x0);
        const th1 = Math.atan2(y1, x1);
        let dth = ((th1 - th0 + Math.PI) % (2 * Math.PI)) - Math.PI;
        if (dth < -Math.PI) dth += 2 * Math.PI;
        if (Math.abs(Math.abs(dth) - Math.PI) < 1e-3) dth = -Math.PI;
        const r = Math.exp((1 - u) * Math.log(abs0) + u * Math.log(abs1));
        const th = th0 + u * dth;
        return [r * Math.cos(th), r * Math.sin(th)];
      }
      const dx = x1 - x0;
      const dy = y1 - y0;
      const dist = Math.hypot(dx, dy);
      if (dist >= 0.8) {
        const mx = 0.5 * (x0 + x1) - 0.14 * dy;
        const my = 0.5 * (y0 + y1) + 0.14 * dx;
        const om = 1 - u;
        return [om * om * x0 + 2 * om * u * mx + u * u * x1, om * om * y0 + 2 * om * u * my + u * u * y1];
      }
      return [x0 + u * dx, y0 + u * dy];
    }

    pickBall(screenX, screenY) {
      const n = this.balls.length;
      if (n === 0) return -1;
      let best = -1;
      let bestD2 = 16 * 16; // radio de captura 16px
      for (let i = 0; i < n; i++) {
        if (this.lastAlpha[i] < 0.08) continue;
        const dx = this.lastScreenX[i] - screenX;
        const dy = this.lastScreenY[i] - screenY;
        const d2 = dx * dx + dy * dy;
        if (d2 < bestD2) {
          bestD2 = d2;
          best = i;
        }
      }
      return best;
    }

    render(t) {
      if (!this.geom || !this.orbits) return;
      if (this.bgDirty) this.rebuildBackdrop();

      const ctx = this.ctx;
      const w = this.width;
      const h = this.height;
      // Copiar fondo cacheado
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(this.bgCanvas, 0, 0);

      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

      const ppu = this.pixelsPerUnit();
      const halfW = w * 0.5;
      const halfH = h * 0.5;
      const cxCam = this.cam.cx;
      const cyCam = this.cam.cy;

      // Etiquetas de regiones y lóbulos del bosque ∞ en el plano
      if (this.layers.labels) {
        const anchors = this.geom.getLabelAnchors(this.colorScheme);
        ctx.font = "600 11px 'Inter', 'Segoe UI', sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        for (let i = 0; i < anchors.length; i++) {
          const lb = anchors[i];
          const sx = halfW + (lb.x - cxCam) * ppu;
          const sy = halfH - (lb.y - cyCam) * ppu;
          if (sx < -40 || sx > w + 40 || sy < -20 || sy > h + 20) continue;
          ctx.fillStyle = lb.color;
          ctx.globalAlpha = 0.78;
          ctx.fillText(lb.text, sx, sy);
        }
        ctx.globalAlpha = 1.0;
      }

      const orbits = this.orbits;
      const nPts = orbits.nPts;
      const { k, u, moving } = timeToStep(t, orbits.nIters, 0.14);
      const off0 = k * nPts;
      const off1 = (k + 1) * nPts;

      const reArr = orbits.re;
      const imArr = orbits.im;
      const radArr = orbits.rad;
      const infArr = orbits.atInf;
      const balls = this.balls;
      const showTrails = this.layers.trails && moving && u > 0.015;
      const showRings = this.layers.rings;
      const denseScale = nPts > 4000 ? 0.68 : nPts > 2000 ? 0.78 : nPts > 1200 ? 0.88 : 1.0;
      const trailAlphaFactor = nPts > 4000 ? 0.18 : nPts > 2000 ? 0.24 : nPts > 1200 ? 0.32 : 0.42;

      const focusIdx = this.hoveredIdx >= 0 ? this.hoveredIdx : this.selectedIdx;

      // 1. Estelas curvas durante transición
      if (showTrails) {
        const tailSteps = nPts > 4000 ? 3 : nPts > 2200 ? 4 : 6;
        const uSpan = 0.26;
        ctx.lineCap = "round";
        ctx.lineWidth = nPts > 4000 ? 0.85 : nPts > 2200 ? 0.95 : 1.25;
        for (let i = 0; i < nPts; i++) {
          const inf0 = infArr[off0 + i] === 1;
          const inf1 = infArr[off1 + i] === 1;
          if (inf0 && inf1) continue;
          const alpha = inf0 ? u : inf1 ? 1 - u : 1.0;
          if (alpha < 0.04) continue;
          const x0 = reArr[off0 + i];
          const y0 = imArr[off0 + i];
          const x1 = reArr[off1 + i];
          const y1 = imArr[off1 + i];
          if (Math.hypot(x1 - x0, y1 - y0) < 0.05) continue;

          const uStart = Math.max(0, u - uSpan);
          const rgb = balls[i].rgb;
          const segAlphaBase = (focusIdx >= 0 && focusIdx !== i ? 0.10 : trailAlphaFactor) * alpha;
          let prev = this.interpolatePoint(x0, y0, x1, y1, uStart);
          let px = halfW + (prev[0] - cxCam) * ppu;
          let py = halfH - (prev[1] - cyCam) * ppu;

          for (let s = 1; s <= tailSteps; s++) {
            const us = uStart + ((u - uStart) * s) / tailSteps;
            const cur = this.interpolatePoint(x0, y0, x1, y1, us);
            const sx = halfW + (cur[0] - cxCam) * ppu;
            const sy = halfH - (cur[1] - cyCam) * ppu;
            const fade = Math.pow(s / tailSteps, 1.5);
            if (Math.hypot(sx - px, sy - py) < 260) {
              ctx.strokeStyle = rgbCss(rgb, segAlphaBase * fade);
              ctx.beginPath();
              ctx.moveTo(px, py);
              ctx.lineTo(sx, sy);
              ctx.stroke();
            }
            px = sx;
            py = sy;
          }
        }
      }

      // 2. Partículas, halos y anillos fractales escalados
      for (let i = 0; i < nPts; i++) {
        const inf0 = infArr[off0 + i] === 1;
        const inf1 = infArr[off1 + i] === 1;
        let alpha = 1.0;
        if (inf0 && inf1) alpha = 0.0;
        else if (inf0) alpha = u;
        else if (inf1) alpha = 1 - u;

        this.lastAlpha[i] = alpha;
        if (alpha < 0.025) continue;

        const x0 = reArr[off0 + i];
        const y0 = imArr[off0 + i];
        const x1 = reArr[off1 + i];
        const y1 = imArr[off1 + i];
        const [wx, wy] = u === 0 ? [x0, y0] : u === 1 ? [x1, y1] : this.interpolatePoint(x0, y0, x1, y1, u);

        const r0 = radArr[off0 + i];
        const r1 = radArr[off1 + i];
        const wr = r0 > 1e-6 && r1 > 1e-6 ? Math.exp((1 - u) * Math.log(r0) + u * Math.log(r1)) : (1 - u) * r0 + u * r1;

        const sx = halfW + (wx - cxCam) * ppu;
        const sy = halfH - (wy - cyCam) * ppu;
        this.lastScreenX[i] = sx;
        this.lastScreenY[i] = sy;

        const sr = wr * ppu;
        if (sx < -40 || sx > w + 40 || sy < -40 || sy > h + 40) continue;

        const dimFactor = focusIdx >= 0 && focusIdx !== i ? 0.42 : 1.0;
        const ball = balls[i];

        // Anillo hueco si es suficientemente grande en pantalla
        if (showRings && sr >= 3.2 && sr <= 80) {
          ctx.strokeStyle = rgbCss(ball.rgb, 0.70 * alpha * dimFactor);
          ctx.lineWidth = 0.9;
          ctx.beginPath();
          ctx.arc(sx, sy, sr, 0, Math.PI * 2);
          ctx.stroke();
        }

        // Halo suave (se omite en bolas muy diminutas cuando hay >4,000 puntos para mantener 60 FPS limpios)
        const coreR = Math.max(1.25, Math.min(4.2, (1.15 + Math.sqrt(Math.max(wr, 0)) * 3.9) * denseScale));
        if (nPts <= 4000 || wr >= 0.035) {
          ctx.fillStyle = rgbCss(ball.rgb, 0.24 * alpha * dimFactor);
          ctx.beginPath();
          ctx.arc(sx, sy, coreR * 2.05, 0, Math.PI * 2);
          ctx.fill();
        }

        // Núcleo luminoso
        ctx.fillStyle = rgbCss(ball.coreRgb, 0.92 * alpha * dimFactor);
        ctx.beginPath();
        ctx.arc(sx, sy, coreR, 0, Math.PI * 2);
        ctx.fill();
      }

      // 3. Órbita crítica (modo Mandelbrot z² + c)
      if (this.showCriticalOrbit && this.criticalOrbit && this.criticalOrbit.length > 0) {
        this.drawCriticalOrbit(ctx, halfW, halfH, cxCam, cyCam, ppu);
      }

      // 4. Órbita resaltada al pasar el ratón o fijar con clic
      if (focusIdx >= 0 && focusIdx < nPts) {
        this.drawHighlightedOrbit(ctx, focusIdx, halfW, halfH, cxCam, cyCam, ppu);
      }
    }

    drawCriticalOrbit(ctx, halfW, halfH, cxCam, cyCam, ppu) {
      const orb = this.criticalOrbit;
      ctx.save();
      ctx.lineWidth = 1.9;
      ctx.setLineDash([4, 3]);
      for (let s = 0; s < orb.length - 1; s++) {
        const a = orb[s];
        const b = orb[s + 1];
        if (a.atInf && b.atInf) continue;
        ctx.strokeStyle = "rgba(255, 209, 102, " + Math.max(0.28, 0.85 - s * 0.06).toFixed(2) + ")";
        ctx.beginPath();
        for (let j = 0; j <= 16; j++) {
          const [wx, wy] = this.interpolatePoint(a.re, a.im, b.re, b.im, j / 16);
          const sx = halfW + (wx - cxCam) * ppu;
          const sy = halfH - (wy - cyCam) * ppu;
          if (j === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        }
        ctx.stroke();
      }
      ctx.setLineDash([]);

      for (let s = 0; s < orb.length; s++) {
        const pt = orb[s];
        if (pt.atInf) continue;
        const sx = halfW + (pt.re - cxCam) * ppu;
        const sy = halfH - (pt.im - cyCam) * ppu;
        ctx.fillStyle = s === 0 ? "#ffffff" : "#ffd166";
        ctx.strokeStyle = "#000000";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(sx, sy, s === 0 ? 5.0 : 3.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    drawHighlightedOrbit(ctx, idx, halfW, halfH, cxCam, cyCam, ppu) {
      const orbits = this.orbits;
      const nPts = orbits.nPts;
      const steps = orbits.steps;

      ctx.save();
      ctx.lineWidth = 2.0;
      ctx.setLineDash([5, 4]);
      for (let s = 0; s < steps - 1; s++) {
        const aInf = orbits.atInf[s * nPts + idx] === 1;
        const bInf = orbits.atInf[(s + 1) * nPts + idx] === 1;
        if (aInf && bInf) continue;
        const x0 = orbits.re[s * nPts + idx];
        const y0 = orbits.im[s * nPts + idx];
        const x1 = orbits.re[(s + 1) * nPts + idx];
        const y1 = orbits.im[(s + 1) * nPts + idx];
        ctx.strokeStyle = "rgba(255, 214, 102, 0.85)";
        ctx.beginPath();
        for (let j = 0; j <= 16; j++) {
          const [wx, wy] = this.interpolatePoint(x0, y0, x1, y1, j / 16);
          const sx = halfW + (wx - cxCam) * ppu;
          const sy = halfH - (wy - cyCam) * ppu;
          if (j === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        }
        ctx.stroke();
      }
      ctx.setLineDash([]);

      for (let s = 0; s < steps; s++) {
        if (orbits.atInf[s * nPts + idx] === 1) continue;
        const sx = halfW + (orbits.re[s * nPts + idx] - cxCam) * ppu;
        const sy = halfH - (orbits.im[s * nPts + idx] - cyCam) * ppu;
        ctx.fillStyle = s === 0 ? "#ffffff" : "#ffd166";
        ctx.strokeStyle = "#000000";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(sx, sy, s === 0 ? 5.2 : 4.0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    exportPNG(filename) {
      const link = document.createElement("a");
      link.download = filename || "padic_dynamics.png";
      link.href = this.canvas.toDataURL("image/png");
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
  }

  root.QpLab = Object.assign(root.QpLab || {}, {
    QpCanvasRenderer,
    timeToStep,
  });
})(typeof window !== "undefined" ? window : globalThis);
