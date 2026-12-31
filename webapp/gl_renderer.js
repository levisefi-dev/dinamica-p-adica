/* global window, document */
(function (root) {
  "use strict";

  function smoothstep(s) {
    const u = s < 0 ? 0 : s > 1 ? 1 : s;
    return u * u * (3.0 - 2.0 * u);
  }

  function timeToStep(t, nIters, dwell) {
    const tc = t < 0 ? 0 : t > nIters ? nIters : t;
    if (tc >= nIters) return { k: Math.max(0, nIters - 1), u: 1.0, displayStep: nIters, moving: false };
    const k = Math.floor(tc);
    const frac = tc - k;
    const d = dwell === undefined ? 0.14 : dwell;
    if (frac <= d) return { k, u: 0.0, displayStep: k, moving: false };
    const raw = (frac - d) / (1.0 - d);
    return { k, u: smoothstep(raw), displayStep: k + raw, moving: true };
  }

  const PART_VS = `
precision highp float;
attribute vec2 aPos0;
attribute vec2 aPos1;
attribute vec3 aCol;
attribute float aFlags;

uniform float uU;
uniform vec2 uCam;
uniform float uPpu;
uniform vec2 uVp;
uniform float uPointSize;
uniform float uAlphaScale;
uniform int uEulerMode;
uniform float uZoomDepth;
uniform float uBrightBoost;
uniform float uR0;
uniform float uScale;
uniform vec2 uAnchor;

varying vec3 vCol;
varying float vAlpha;

void main() {
    float f = floor(aFlags + 0.5);
    float inf0 = mod(f, 2.0);
    float inf1 = mod(floor(f * 0.5), 2.0);
    float hot  = mod(floor(f * 0.25), 2.0);
    float lod  = mod(floor(f * 0.125), 16.0);

    float alpha = 1.0;
    if (inf0 > 0.5 && inf1 > 0.5) alpha = 0.0;
    else if (inf0 > 0.5) alpha = uU;
    else if (inf1 > 0.5) alpha = 1.0 - uU;

    vec2 p;
    vec3 col = aCol;
    float szExtra = hot * 2.2;
    float alphaMul = 1.0 + hot * 0.25;

    if (uEulerMode == 1) {
        p = aPos0;
        float retD = aPos1.x;
        float role = floor(aPos1.y + 0.5);
        if (role > 0.5 && role < 1.5) {
            float accum = smoothstep(-0.35, 0.25, retD - uZoomDepth);
            vec3 drainCol = mix(vec3(0.20, 0.26, 0.54), aCol * 0.58, 0.30);
            vec3 accumCol = min(vec3(1.0), aCol * (1.04 + 0.24 * (uBrightBoost - 1.0) + 0.10));
            col = mix(drainCol, accumCol, accum);
            szExtra += accum * 0.9;
            alphaMul *= mix(0.82, 1.15, accum);
        } else if (role > 1.5 && role < 2.5) {
            float core = smoothstep(-0.35, 0.35, retD - uZoomDepth);
            vec3 baseC = aCol * (0.94 + 0.26 * (uBrightBoost - 1.0));
            vec3 coreC = mix(baseC, vec3(1.0, 0.96, 0.84), 0.24) * 1.12;
            col = min(vec3(1.0), mix(baseC, coreC, core));
            szExtra += core * 0.7;
        } else {
            col = min(vec3(1.0), aCol * (0.95 + 0.30 * (uBrightBoost - 1.0)));
        }
    } else {
        vec2 w0 = aPos0 + uAnchor;
        vec2 w1 = aPos1 + uAnchor;
        float a0 = length(w0);
        float a1 = length(w1);
        if (uU <= 0.0001) {
            p = aPos0;
        } else if (uU >= 0.9999) {
            p = aPos1;
        } else if (a0 > 2.2 && a1 > 2.2) {
            float th0 = atan(w0.y, w0.x);
            float th1 = atan(w1.y, w1.x);
            float pi = 3.14159265359;
            float dth = mod(th1 - th0 + pi, 2.0 * pi);
            if (dth < 0.0) dth += 2.0 * pi;
            dth -= pi;
            if (abs(abs(dth) - pi) < 0.001) dth = -pi;
            float rr = exp(mix(log(a0), log(a1), uU));
            float th = th0 + uU * dth;
            p = vec2(rr * cos(th), rr * sin(th)) - uAnchor;
        } else {
            vec2 d = aPos1 - aPos0;
            if (length(d) >= 0.8) {
                vec2 mid = 0.5 * (aPos0 + aPos1) + vec2(-0.14 * d.y, 0.14 * d.x);
                float om = 1.0 - uU;
                p = om * om * aPos0 + 2.0 * om * uU * mid + uU * uU * aPos1;
            } else {
                p = mix(aPos0, aPos1, uU);
            }
        }
        col = min(vec3(1.0), aCol * uBrightBoost);
    }

    vec2 pWorld = p + uAnchor;
    if (uR0 > 0.0001 && lod > 0.5) {
        float radScale = (length(pWorld) > 2.2) ? (length(pWorld) * 0.45) : uR0;
        float pxSpacing = radScale * pow(uScale, lod) * uPpu;
        float cullMin = (hot > 0.5) ? 0.25 : 0.55;
        if (pxSpacing < cullMin) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            gl_PointSize = 0.0;
            vCol = vec3(0.0);
            vAlpha = 0.0;
            return;
        }
        alphaMul *= smoothstep(cullMin, cullMin + 0.80, pxSpacing);
    }

    vec2 screen = (p - uCam) * uPpu;
    vec2 ndc = screen / (0.5 * uVp);
    gl_Position = vec4(ndc, 0.0, 1.0);
    gl_PointSize = uPointSize + szExtra;
    vCol = col;
    vAlpha = alpha * uAlphaScale * alphaMul;
}
`;

  const PART_FS = `
precision highp float;
varying vec3 vCol;
varying float vAlpha;
void main() {
    if (vAlpha < 0.01) discard;
    vec2 d = gl_PointCoord - vec2(0.5);
    float r2 = dot(d, d) * 4.0;
    if (r2 > 1.0) discard;
    float halo = exp(-r2 * 3.0);
    float core = smoothstep(0.45, 0.05, r2);
    vec3 col = mix(vCol, vec3(1.0), core * 0.35);
    gl_FragColor = vec4(col, vAlpha * (0.28 * halo + 0.72 * core));
}
`;

  const LINE_VS = `
precision highp float;
attribute vec2 aPos;
attribute vec4 aCol;
uniform vec2 uCam;
uniform float uPpu;
uniform vec2 uVp;
uniform float uAlphaScale;
varying vec4 vCol;
void main() {
    vec2 ndc = ((aPos - uCam) * uPpu) / (0.5 * uVp);
    gl_Position = vec4(ndc, 0.0, 1.0);
    vCol = vec4(aCol.rgb, aCol.a * uAlphaScale);
}
`;

  const LINE_FS = `
precision highp float;
varying vec4 vCol;
void main() {
    gl_FragColor = vCol;
}
`;

  function compileShader(gl, type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const msg = gl.getShaderInfoLog(sh) || "Shader compile error";
      gl.deleteShader(sh);
      throw new Error(msg);
    }
    return sh;
  }

  function createProgram(gl, vsSrc, fsSrc, attribs) {
    const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    for (let i = 0; i < attribs.length; i++) {
      gl.bindAttribLocation(prog, i, attribs[i]);
    }
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      const msg = gl.getProgramInfoLog(prog) || "Program link error";
      gl.deleteProgram(prog);
      throw new Error(msg);
    }
    return prog;
  }

  function interpCpu(x0, y0, x1, y1, u) {
    const a0 = Math.hypot(x0, y0);
    const a1 = Math.hypot(x1, y1);
    if (a0 > 2.2 && a1 > 2.2) {
      const th0 = Math.atan2(y0, x0);
      const th1 = Math.atan2(y1, x1);
      const pi = Math.PI;
      let dth = (th1 - th0 + pi) % (2.0 * pi);
      if (dth < 0.0) dth += 2.0 * pi;
      dth -= pi;
      if (Math.abs(Math.abs(dth) - pi) < 1e-3) dth = -pi;
      const rr = Math.exp((1.0 - u) * Math.log(a0) + u * Math.log(a1));
      const th = th0 + u * dth;
      return [rr * Math.cos(th), rr * Math.sin(th)];
    }
    const dx = x1 - x0;
    const dy = y1 - y0;
    if (Math.hypot(dx, dy) >= 0.8) {
      const mx = 0.5 * (x0 + x1) - 0.14 * dy;
      const my = 0.5 * (y0 + y1) + 0.14 * dx;
      const om = 1.0 - u;
      return [
        om * om * x0 + 2.0 * om * u * mx + u * u * x1,
        om * om * y0 + 2.0 * om * u * my + u * u * y1,
      ];
    }
    return [x0 + u * dx, y0 + u * dy];
  }

  class QpWebGLRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      const attrs = { alpha: false, antialias: true, preserveDrawingBuffer: true };
      const gl = canvas.getContext("webgl2", attrs) || canvas.getContext("webgl", attrs);
      if (!gl) {
        throw new Error("WebGL no está disponible en este navegador.");
      }
      this.gl = gl;

      // Canvas 2D superpuesto para etiquetas nítidas y aro de selección
      this.overlay = document.createElement("canvas");
      this.overlay.className = "gl-overlay-2d";
      this.overlay.style.position = "absolute";
      this.overlay.style.inset = "0";
      this.overlay.style.width = "100%";
      this.overlay.style.height = "100%";
      this.overlay.style.pointerEvents = "none";
      this.overlay.style.zIndex = "2";
      if (canvas.parentElement) {
        canvas.parentElement.appendChild(this.overlay);
      }
      this.oCtx = this.overlay.getContext("2d");

      this.partProg = createProgram(gl, PART_VS, PART_FS, ["aPos0", "aPos1", "aCol", "aFlags"]);
      this.uPart = {
        uU: gl.getUniformLocation(this.partProg, "uU"),
        uCam: gl.getUniformLocation(this.partProg, "uCam"),
        uPpu: gl.getUniformLocation(this.partProg, "uPpu"),
        uVp: gl.getUniformLocation(this.partProg, "uVp"),
        uPointSize: gl.getUniformLocation(this.partProg, "uPointSize"),
        uAlphaScale: gl.getUniformLocation(this.partProg, "uAlphaScale"),
        uEulerMode: gl.getUniformLocation(this.partProg, "uEulerMode"),
        uZoomDepth: gl.getUniformLocation(this.partProg, "uZoomDepth"),
        uBrightBoost: gl.getUniformLocation(this.partProg, "uBrightBoost"),
        uR0: gl.getUniformLocation(this.partProg, "uR0"),
        uScale: gl.getUniformLocation(this.partProg, "uScale"),
        uAnchor: gl.getUniformLocation(this.partProg, "uAnchor"),
      };

      this.lineProg = createProgram(gl, LINE_VS, LINE_FS, ["aPos", "aCol"]);
      this.uLine = {
        uCam: gl.getUniformLocation(this.lineProg, "uCam"),
        uPpu: gl.getUniformLocation(this.lineProg, "uPpu"),
        uVp: gl.getUniformLocation(this.lineProg, "uVp"),
        uAlphaScale: gl.getUniformLocation(this.lineProg, "uAlphaScale"),
      };

      this.dynVbo = gl.createBuffer();
      this.bgVbo = gl.createBuffer();
      this.critVbo = gl.createBuffer();

      this.dynCount = 0;
      this.bgCount = 0;
      this.critCount = 0;

      this.eulerMode = false;
      this.additiveGlow = false;
      this.layers = { backdrop: true, trails: true, labels: true };
      this.geom = null;
      this.geomInfo = { r0: 0.38, scale: 0.327, limit: 9.05 };
      this.anchorX = 0.0;
      this.anchorY = 0.0;
      this.bgAnchorX = 0.0;
      this.bgAnchorY = 0.0;
      this.criticalOrbit = null;
      this.showCriticalOrbit = false;
      this.selectedPos = null; // {x, y}

      this.width = 800;
      this.height = 800;
      this.dpr = 1;
      this.cam = { cx: 0, cy: 0, zoom: 1.0 };

      gl.enable(gl.BLEND);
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
      this.overlay.width = Math.floor(w * dpr);
      this.overlay.height = Math.floor(h * dpr);
      this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    }

    setGeom(geom, r0, scale, limit) {
      this.geom = geom;
      this.geomInfo = { r0, scale, limit };
    }

    setLayers(layers) {
      this.layers = Object.assign({}, this.layers, layers);
    }

    setAdditiveGlow(flag) {
      this.additiveGlow = Boolean(flag);
    }

    setSelectedPos(pos) {
      this.selectedPos = pos || null;
    }

    setAnchor(ax, ay) {
      this.anchorX = Number(ax) || 0.0;
      this.anchorY = Number(ay) || 0.0;
    }

    setBackdropAnchor(ax, ay) {
      this.bgAnchorX = Number(ax) || 0.0;
      this.bgAnchorY = Number(ay) || 0.0;
    }

    setCriticalOrbit(critEmb, show) {
      this.criticalOrbit = critEmb || null;
      this.showCriticalOrbit = Boolean(show && critEmb && critEmb.length >= 2);
      const verts = [];
      if (this.showCriticalOrbit) {
        for (let s = 0; s + 1 < critEmb.length; s++) {
          if (critEmb[s].atInf && critEmb[s + 1].atInf) continue;
          const a = Math.max(0.28, 0.88 - s * 0.06);
          let px = critEmb[s].re;
          let py = critEmb[s].im;
          for (let j = 1; j <= 14; j++) {
            const [nx, ny] = interpCpu(critEmb[s].re, critEmb[s].im, critEmb[s + 1].re, critEmb[s + 1].im, j / 14);
            verts.push(px, py, 1.0, 0.82, 0.40, a);
            verts.push(nx, ny, 1.0, 0.82, 0.40, a);
            px = nx;
            py = ny;
          }
        }
      }
      const gl = this.gl;
      this.critCount = verts.length / 6;
      gl.bindBuffer(gl.ARRAY_BUFFER, this.critVbo);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.DYNAMIC_DRAW);
    }

    uploadBackdrop(floatView, vertCount) {
      const gl = this.gl;
      this.bgCount = vertCount;
      gl.bindBuffer(gl.ARRAY_BUFFER, this.bgVbo);
      gl.bufferData(gl.ARRAY_BUFFER, floatView, gl.STATIC_DRAW);
    }

    uploadParticles(floatView, count, eulerMode) {
      const gl = this.gl;
      this.dynCount = count;
      this.eulerMode = Boolean(eulerMode);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.dynVbo);
      gl.bufferData(gl.ARRAY_BUFFER, floatView, gl.DYNAMIC_DRAW);
    }

    resetCamera(mode) {
      this.cam.cx = 0;
      this.cam.cy = 0;
      if (mode === "zp") {
        this.cam.zoom = this.geomInfo.limit / (1.0 + this.geomInfo.r0 + 0.48);
      } else {
        this.cam.zoom = 0.68;
      }
    }

    pixelsPerUnit() {
      const minDim = Math.min(this.width, this.height);
      return (minDim * 0.475 * this.cam.zoom) / this.geomInfo.limit;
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
    }

    zoomAtScreen(sx, sy, factor) {
      const before = this.screenToWorld(sx, sy);
      this.cam.zoom = Math.max(0.002, Math.min(10000000.0, this.cam.zoom * factor));
      const ppu = this.pixelsPerUnit();
      this.cam.cx = before.x - (sx - this.width * 0.5) / ppu;
      this.cam.cy = before.y + (sy - this.height * 0.5) / ppu;
    }

    _drawLines(vbo, count, alphaScale, anchorX, anchorY) {
      const gl = this.gl;
      const stride = 24;
      const ax = anchorX || 0.0;
      const ay = anchorY || 0.0;
      gl.useProgram(this.lineProg);
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, stride, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 4, gl.FLOAT, false, stride, 8);
      gl.uniform2f(this.uLine.uCam, this.cam.cx - ax, this.cam.cy - ay);
      gl.uniform1f(this.uLine.uPpu, this.pixelsPerUnit() * this.dpr);
      gl.uniform2f(this.uLine.uVp, this.canvas.width, this.canvas.height);
      gl.uniform1f(this.uLine.uAlphaScale, alphaScale);
      gl.drawArrays(gl.LINES, 0, count);
    }

    _drawParticles(u, pointSz, alphaScale, eulerFlag, zoomDepth, brightBoost) {
      const gl = this.gl;
      const stride = 32;
      gl.useProgram(this.partProg);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.dynVbo);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, stride, 0);
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 2, gl.FLOAT, false, stride, 8);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 3, gl.FLOAT, false, stride, 16);
      gl.enableVertexAttribArray(3);
      gl.vertexAttribPointer(3, 1, gl.FLOAT, false, stride, 28);
      gl.uniform1f(this.uPart.uU, u);
      gl.uniform2f(this.uPart.uCam, this.cam.cx - this.anchorX, this.cam.cy - this.anchorY);
      gl.uniform1f(this.uPart.uPpu, this.pixelsPerUnit() * this.dpr);
      gl.uniform2f(this.uPart.uVp, this.canvas.width, this.canvas.height);
      gl.uniform1f(this.uPart.uPointSize, pointSz * this.dpr);
      gl.uniform1f(this.uPart.uAlphaScale, alphaScale);
      gl.uniform1i(this.uPart.uEulerMode, eulerFlag);
      gl.uniform1f(this.uPart.uZoomDepth, zoomDepth);
      gl.uniform1f(this.uPart.uBrightBoost, brightBoost);
      gl.uniform1f(this.uPart.uR0, this.geomInfo.r0);
      gl.uniform1f(this.uPart.uScale, this.geomInfo.scale);
      gl.uniform2f(this.uPart.uAnchor, this.anchorX, this.anchorY);
      gl.drawArrays(gl.POINTS, 0, this.dynCount);
    }

    _renderOverlay() {
      const ctx = this.oCtx;
      if (!ctx) return;
      ctx.save();
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.clearRect(0, 0, this.width, this.height);

      if (this.layers.labels && this.geom) {
        const ppu = this.pixelsPerUnit();
        if (ppu >= 10) {
        ctx.font = "600 11px 'JetBrains Mono', Consolas, monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        const geom = this.geom;
        const rOff = geom.r0 + 0.24;

        // Etiqueta 0
        const p0 = this.worldToScreen(0, -(geom.r0 + 0.20));
        if (p0.x > -40 && p0.x < this.width + 40 && p0.y > -20 && p0.y < this.height + 20) {
          ctx.fillStyle = "rgba(255, 209, 102, 0.85)";
          ctx.fillText("0", p0.x, p0.y);
        }

        // Etiquetas ±1, ±2, ...
        for (let k = 0; k < geom.residueOrder.length; k++) {
          const d = geom.residueOrder[k];
          const tr = geom.teichRe.get(d);
          const ti = geom.teichIm.get(d);
          if (tr === undefined || ti === undefined) continue;
          const pos = this.worldToScreen(tr * (1 + rOff * 0.92), ti * (1 + rOff * 0.92));
          if (pos.x < -30 || pos.x > this.width + 30 || pos.y < -20 || pos.y > this.height + 20) continue;
          ctx.fillStyle = "rgba(226, 232, 240, 0.78)";
          ctx.fillText(d > 0 ? "+" + d : String(d), pos.x, pos.y);
        }

        // Etiquetas lóbulos en ∞ si están visibles en cámara
        if (ppu < 140) {
          ctx.fillStyle = "rgba(125, 211, 252, 0.62)";
          for (let k = 0; k < geom.residueOrder.length; k++) {
            const d = geom.residueOrder[k];
            const tr = geom.teichRe.get(d);
            const ti = geom.teichIm.get(d);
            if (tr === undefined || ti === undefined) continue;
            const dist = 1 / (geom.scale * geom.factor * geom.r0);
            const wx = tr * Math.min(geom.limit * 0.62, dist);
            const wy = -ti * Math.min(geom.limit * 0.62, dist);
            const sp = this.worldToScreen(wx, wy);
            if (sp.x < 10 || sp.x > this.width - 10 || sp.y < 10 || sp.y > this.height - 10) continue;
            const lbl = d === 1 ? "1/p" : d === -1 ? "−1/p" : (d > 0 ? "1/(" + d + "p)" : "−1/(" + (-d) + "p)");
            ctx.fillText(lbl, sp.x, sp.y);
          }
        }
        }
      }

      if (this.selectedPos) {
        const sp = this.worldToScreen(this.selectedPos.x, this.selectedPos.y);
        ctx.strokeStyle = "#ffd166";
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, 7, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    render(uEased, isMoving) {
      const gl = this.gl;
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      gl.clearColor(0.0, 0.0, 0.0, 1.0);
      gl.clear(gl.COLOR_BUFFER_BIT);

      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      if (this.layers.backdrop && this.bgCount > 0) {
        this._drawLines(this.bgVbo, this.bgCount, 1.0, this.bgAnchorX, this.bgAnchorY);
      }

      if (this.dynCount > 0) {
        gl.blendFunc(gl.SRC_ALPHA, this.additiveGlow ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
        const zoomBoost = Math.max(0.0, Math.min(1.0, Math.log2(Math.max(1.0, this.cam.zoom)) / 7.0));
        const baseSz = (this.dynCount > 100000 ? 3.1 : this.dynCount > 20000 ? 3.9 : 5.0) + zoomBoost * 2.6;
        const brightBoost = 1.0 + 0.38 * zoomBoost;
        const dPpu = this.pixelsPerUnit();
        const r0Px = this.geomInfo.r0 * dPpu;
        const invScale = 1.0 / Math.max(this.geomInfo.scale, 1e-4);
        const zoomDepth = Math.max(0.5, 1.0 + Math.log(Math.max(r0Px, 1.0) / 95.0) / Math.log(invScale));

        if (this.eulerMode) {
          const loA = this.additiveGlow ? (this.dynCount > 100000 ? 0.24 : 0.38) : (this.dynCount > 100000 ? 0.78 : 0.90);
          const hiA = this.additiveGlow ? 0.78 : 1.0;
          const baseAlpha = loA + (hiA - loA) * zoomBoost;
          this._drawParticles(0.0, baseSz, baseAlpha, 1, zoomDepth, brightBoost);
        } else {
          const loA = this.additiveGlow ? (this.dynCount > 100000 ? 0.24 : 0.38) : (this.dynCount > 100000 ? 0.68 : 0.86);
          const hiA = this.additiveGlow ? 0.78 : 1.0;
          const baseAlpha = loA + (hiA - loA) * zoomBoost;
          if (this.layers.trails && isMoving && uEased > 0.02) {
            const ghosts = this.dynCount > 100000 ? 3 : 5;
            for (let g = ghosts; g >= 1; g--) {
              const ug = Math.max(0.0, uEased - g * 0.036);
              const fade = (1.0 - g / (ghosts + 1)) * 0.38;
              this._drawParticles(ug, baseSz * 0.85, baseAlpha * fade, 0, zoomDepth, brightBoost);
            }
          }
          this._drawParticles(uEased, baseSz, baseAlpha, 0, zoomDepth, brightBoost);
        }
      }

      if (this.showCriticalOrbit && this.critCount > 0) {
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        this._drawLines(this.critVbo, this.critCount, 1.0, 0.0, 0.0);
      }

      this._renderOverlay();
    }

    exportPNG(filename) {
      const comp = document.createElement("canvas");
      comp.width = this.canvas.width;
      comp.height = this.canvas.height;
      const ctx = comp.getContext("2d");
      ctx.drawImage(this.canvas, 0, 0);
      ctx.drawImage(this.overlay, 0, 0);
      const link = document.createElement("a");
      link.download = filename;
      link.href = comp.toDataURL("image/png");
      link.click();
    }
  }

  root.QpLab = root.QpLab || {};
  root.QpLab.QpWebGLRenderer = QpWebGLRenderer;
  root.QpLab.timeToStep = timeToStep;
})(window);
