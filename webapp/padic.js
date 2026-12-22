/* global window, module */
(function (root) {
  "use strict";

  // -------------------------------------------------------------------------
  // Aritmética BigInt modular p-ádica
  // -------------------------------------------------------------------------

  function modPos(a, mod) {
    const r = a % mod;
    return r >= 0n ? r : r + mod;
  }

  function bigAbs(a) {
    return a >= 0n ? a : -a;
  }

  function bigGcd(a, b) {
    let x = bigAbs(a);
    let y = bigAbs(b);
    while (y !== 0n) {
      const t = x % y;
      x = y;
      y = t;
    }
    return x;
  }

  function bigPow(base, exp) {
    let res = 1n;
    let b = base;
    let e = exp;
    while (e > 0) {
      if (e & 1) res *= b;
      e >>= 1;
      if (e > 0) b *= b;
    }
    return res;
  }

  function modPow(base, exp, mod) {
    let res = 1n;
    let b = modPos(base, mod);
    let e = exp;
    while (e > 0n) {
      if (e & 1n) res = (res * b) % mod;
      e >>= 1n;
      if (e > 0n) b = (b * b) % mod;
    }
    return res;
  }

  function modInv(a, mod) {
    let t = 0n;
    let newT = 1n;
    let r = mod;
    let newR = modPos(a, mod);
    while (newR !== 0n) {
      const q = r / newR;
      const tmpT = t - q * newT;
      t = newT;
      newT = tmpT;
      const tmpR = r - q * newR;
      r = newR;
      newR = tmpR;
    }
    if (r > 1n) {
      throw new Error("Inverso modular no existe.");
    }
    return t < 0n ? t + mod : t;
  }

  function vpBig(n, pBig, maxPrec) {
    if (n === 0n) return maxPrec + 1;
    let x = n;
    let v = 0;
    while (v <= maxPrec && x % pBig === 0n) {
      x /= pBig;
      v += 1;
    }
    return v;
  }

  function normalizeHomogeneous(X, Y, pBig, mod, prec) {
    let x = modPos(X, mod);
    let y = modPos(Y, mod);
    if (x === 0n && y === 0n) {
      return [0n, 1n];
    }
    let vx = 0;
    let tx = x;
    if (x === 0n) {
      vx = prec + 1;
    } else {
      while (vx <= prec && tx % pBig === 0n) {
        tx /= pBig;
        vx += 1;
      }
    }
    let vy = 0;
    let ty = y;
    if (y === 0n) {
      vy = prec + 1;
    } else {
      while (vy <= prec && ty % pBig === 0n) {
        ty /= pBig;
        vy += 1;
      }
    }
    const vmin = vx < vy ? vx : vy;
    if (vmin > 0 && vmin <= prec) {
      const div = pBig ** BigInt(vmin);
      x /= div;
      y /= div;
    }
    return [modPos(x, mod), modPos(y, mod)];
  }

  function findPrimitiveRoot(p) {
    const phi = p - 1;
    const factors = [];
    let n = phi;
    for (let d = 2; d * d <= n; d++) {
      if (n % d === 0) {
        factors.push(d);
        while (n % d === 0) n = Math.floor(n / d);
      }
    }
    if (n > 1) factors.push(n);
    for (let g = 2; g < p; g++) {
      let ok = true;
      for (let i = 0; i < factors.length; i++) {
        if (modPow(BigInt(g), BigInt(Math.floor(phi / factors[i])), BigInt(p)) === 1n) {
          ok = false;
          break;
        }
      }
      if (ok) return g;
    }
    throw new Error("No se encontró raíz primitiva para p=" + p);
  }

  // -------------------------------------------------------------------------
  // Paletas fieles a Q_p.py (magma, hsv, ocean)
  // -------------------------------------------------------------------------

  const MAGMA_STOPS = [
    [0.0, [0, 0, 4]],
    [0.14, [24, 15, 62]],
    [0.28, [69, 16, 119]],
    [0.42, [114, 31, 129]],
    [0.56, [182, 54, 121]],
    [0.70, [241, 96, 93]],
    [0.85, [254, 176, 120]],
    [1.0, [252, 253, 191]],
  ];

  const OCEAN_STOPS = [
    [0.0, [0, 12, 32]],
    [0.20, [0, 38, 92]],
    [0.40, [0, 82, 115]],
    [0.60, [22, 132, 148]],
    [0.80, [110, 190, 212]],
    [1.0, [238, 248, 255]],
  ];

  function sampleStops(stops, t) {
    const u = t < 0 ? 0 : t > 1 ? 1 : t;
    for (let i = 0; i < stops.length - 1; i++) {
      const [t0, c0] = stops[i];
      const [t1, c1] = stops[i + 1];
      if (u >= t0 && u <= t1) {
        const f = (u - t0) / (t1 - t0);
        return [
          Math.round(c0[0] + (c1[0] - c0[0]) * f),
          Math.round(c0[1] + (c1[1] - c0[1]) * f),
          Math.round(c0[2] + (c1[2] - c0[2]) * f),
        ];
      }
    }
    return stops[stops.length - 1][1].slice();
  }

  function hsvToRgb(h, s, v) {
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

  function rgbToHsv(r, g, b) {
    const rn = r / 255;
    const gn = g / 255;
    const bn = b / 255;
    const max = Math.max(rn, gn, bn);
    const min = Math.min(rn, gn, bn);
    const d = max - min;
    let h = 0;
    if (d !== 0) {
      if (max === rn) h = ((gn - bn) / d) % 6;
      else if (max === gn) h = (bn - rn) / d + 2;
      else h = (rn - gn) / d + 4;
      h /= 6;
      if (h < 0) h += 1;
    }
    const s = max === 0 ? 0 : d / max;
    return [h, s, max];
  }

  function boostRgb(rgb, minVal) {
    const [h, s, v] = rgbToHsv(rgb[0], rgb[1], rgb[2]);
    return hsvToRgb(h, s, Math.max(v, minVal));
  }

  function rgbCss(rgb, alpha) {
    if (alpha === undefined) {
      return "rgb(" + rgb[0] + "," + rgb[1] + "," + rgb[2] + ")";
    }
    return "rgba(" + rgb[0] + "," + rgb[1] + "," + rgb[2] + "," + alpha.toFixed(3) + ")";
  }

  // -------------------------------------------------------------------------
  // Esquemas de color claros para |z|_p < 1, |z|_p = 1 y |z|_p > 1
  // -------------------------------------------------------------------------

  const COLOR_SCHEMES = {
    sectors: {
      id: "sectors",
      name: "Regiones + lóbulos",
      legend: [
        ["#ffb703", "|z|ₚ < 1 · Disco en 0"],
        ["linear-gradient(90deg,#ff4d6d,#ffd166,#4ade80,#38bdf8,#a855f7)", "|z|ₚ = 1 · Unidades"],
        ["linear-gradient(90deg,#34d399,#22d3ee,#60a5fa,#a78bfa)", "|z|ₚ > 1 · Bosque ∞ (por lóbulo)"],
      ],
    },
    regions: {
      id: "regions",
      name: "3 Regiones (|z|<1, =1, >1)",
      legend: [
        ["#ffaa1d", "|z|ₚ < 1 · Disco en 0"],
        ["#ff3d9a", "|z|ₚ = 1 · Anillo unitario"],
        ["#1de9c4", "|z|ₚ > 1 · Bosque ∞"],
      ],
    },
    rainbow_inf: {
      id: "rainbow_inf",
      name: "Arcoíris por clase en ∞",
      legend: [
        ["#ffe599", "|z|ₚ < 1 · Centro 0"],
        ["linear-gradient(90deg,#ff4d6d,#ffd166,#4ade80,#38bdf8,#a855f7)", "|z|ₚ = 1 · Unidades"],
        ["linear-gradient(90deg,#ff8fa3,#ffe066,#6ee7b7,#7dd3fc,#d8b4fe)", "|z|ₚ > 1 · Bosque ∞"],
      ],
    },
    classic: {
      id: "classic",
      name: "Clásico Q_p.py",
      legend: [
        ["#ff9f68", "|z|ₚ < 1 · Centro (magma)"],
        ["linear-gradient(90deg,#ff4d6d,#ffd166,#4ade80,#38bdf8,#a855f7)", "|z|ₚ = 1 · Unidades (hsv)"],
        ["#60c8e8", "|z|ₚ > 1 · Bosque ∞ (ocean)"],
      ],
    },
  };

  function getSchemeLegend(schemeId) {
    const sc = COLOR_SCHEMES[schemeId] || COLOR_SCHEMES.sectors;
    return sc.legend;
  }

  function colorForBall(schemeId, region, sectorIdx, p, v) {
    const sc = COLOR_SCHEMES[schemeId] ? schemeId : "sectors";
    const denom = Math.max(p - 2, 1);
    const kFrac = sectorIdx >= 0 ? sectorIdx / (p - 1) : 0.0;
    const kSpan = sectorIdx >= 0 ? sectorIdx / denom : 0.5;
    const vv = v < 0 ? 0 : v > 1 ? 1 : v;

    if (sc === "regions") {
      if (region === "center") return hsvToRgb(0.105, 0.90, 0.72 + 0.28 * vv); // dorado / ámbar
      if (region === "unit") return hsvToRgb(0.915, 0.80, 0.72 + 0.28 * vv);   // magenta neón
      return hsvToRgb(0.47, 0.86, 0.68 + 0.32 * vv);                           // turquesa / esmeralda
    }

    if (sc === "rainbow_inf") {
      if (region === "center") return hsvToRgb(0.125, 0.42, 0.78 + 0.22 * vv); // blanco dorado cálido
      if (region === "unit") return hsvToRgb(kFrac, 0.88, 0.66 + 0.34 * vv);
      if (sectorIdx < 0) return hsvToRgb(0.55, 0.35, 0.72 + 0.26 * vv);
      return hsvToRgb(kFrac, 0.62, 0.78 + 0.22 * vv);
    }

    if (sc === "classic") {
      if (region === "center") return boostRgb(sampleStops(MAGMA_STOPS, 0.32 + 0.65 * vv), 0.62);
      if (region === "unit") return hsvToRgb(kFrac, 0.85, 0.62 + 0.38 * vv);
      const vCol = Math.min(0.98, 0.55 * (0.28 + 0.68 * kSpan) + 0.45 * (0.35 + 0.63 * vv));
      return boostRgb(sampleStops(OCEAN_STOPS, vCol), 0.66);
    }

    // "sectors" (por defecto): centro dorado, unidades arcoíris vivo, cada lóbulo ∞ con tono frío distinto
    if (region === "center") return hsvToRgb(0.095 + 0.03 * vv, 0.88, 0.76 + 0.24 * vv);
    if (region === "unit") return hsvToRgb(kFrac, 0.90, 0.68 + 0.32 * vv);
    if (sectorIdx < 0) return hsvToRgb(0.56, 0.55, 0.68 + 0.28 * vv);
    // Rango frío/luminoso 145°..305° (menta -> turquesa -> cian -> azul -> índigo -> orquídea)
    const infHue = (145 + 160 * kSpan) / 360;
    return hsvToRgb(infHue, 0.78, 0.72 + 0.28 * vv);
  }

  function colorForBackdrop(schemeId, region, sectorIdx, p, v) {
    const sc = COLOR_SCHEMES[schemeId] ? schemeId : "sectors";
    const denom = Math.max(p - 2, 1);
    const kFrac = sectorIdx >= 0 ? sectorIdx / (p - 1) : 0.0;
    const kSpan = sectorIdx >= 0 ? sectorIdx / denom : 0.5;
    const vv = v < 0 ? 0 : v > 1 ? 1 : v;

    if (sc === "classic") {
      if (region === "center") return sampleStops(MAGMA_STOPS, 0.20 + 0.78 * vv);
      if (region === "unit") return hsvToRgb(kFrac, 0.80, 0.50 + 0.50 * vv);
      return sampleStops(OCEAN_STOPS, 0.22 + 0.76 * vv);
    }
    return colorForBall(sc, region, sectorIdx, p, 0.35 + 0.65 * vv);
  }

  function recolorBalls(balls, geom, schemeId) {
    const p = geom.p;
    for (let i = 0; i < balls.length; i++) {
      const b = balls[i];
      const rgb = colorForBall(schemeId, b.region0, b.sectorIdx, p, b.colorV);
      b.rgb = rgb;
      b.coreRgb = rgb.map((ch) => Math.min(255, Math.round(0.68 * ch + 0.32 * 255)));
    }
  }

  // -------------------------------------------------------------------------
  // Geometría de Teichmüller y embedding estereográfico en C ∪ {∞}
  // -------------------------------------------------------------------------

  const SUBSCRIPT_DIGITS = ["₀", "₁", "₂", "₃", "₄", "₅", "₆", "₇", "₈", "₉"];

  function toSubscript(num) {
    return String(num)
      .split("")
      .map((ch) => SUBSCRIPT_DIGITS[Number(ch)] || ch)
      .join("");
  }

  class PadicGeometry {
    constructor(p) {
      if (!Number.isInteger(p) || p < 3) {
        throw new Error("p debe ser un primo impar >= 3.");
      }
      this.p = p;
      this.pBig = BigInt(p);
      this.half = Math.floor(p / 2);
      this.prec = p <= 5 ? 24 : 20;
      this.mod = this.pBig ** BigInt(this.prec);

      const sinVal = Math.sin(Math.PI / (p - 1));
      this.factor = sinVal < 0.5 ? 1.0 / sinVal : 2.0;
      this.scale = 1.0 / (this.factor + 1.05);

      if (p === 3) {
        this.r0 = 0.25;
        this.limit = 8.2;
      } else if (p === 5) {
        this.r0 = 0.38;
        this.limit = 9.05;
      } else if (p === 7) {
        this.r0 = 0.25;
        this.limit = 8.2;
      } else {
        this.r0 = 0.25;
        this.limit = 8.2;
      }

      this.primitiveRoot = findPrimitiveRoot(p);
      this.teichRe = new Map();
      this.teichIm = new Map();
      this.residueOrder = [];

      for (let k = 0; k < p - 1; k++) {
        const r = Number(modPow(BigInt(this.primitiveRoot), BigInt(k), this.pBig));
        const dBal = r > this.half ? r - p : r;
        const angle = (2.0 * Math.PI * k) / (p - 1);
        const re = Math.cos(angle);
        const im = Math.sin(angle);
        this.teichRe.set(dBal, re);
        this.teichIm.set(dBal, im);
        this.teichRe.set(r, re);
        this.teichIm.set(r, im);
        this.residueOrder.push(dBal);
      }

      this.defaultBgDepth = p === 3 ? 6 : p === 5 ? 4 : p === 7 ? 3 : 2;
      this.defaultSampleDepth = p === 3 ? 4 : p === 5 ? 3 : p === 7 ? 2 : 1;
      this.defaultEmbedDepth = 10;
    }

    classifyRegion(X, Y) {
      const xDiv = X % this.pBig === 0n;
      const yDiv = Y % this.pBig === 0n;
      if (xDiv && !yDiv) return "center";
      if (!xDiv && !yDiv) return "unit";
      return "inf";
    }

    affineValue(X, Y) {
      return (X * modInv(Y, this.mod)) % this.mod;
    }

    inverseValue(X, Y) {
      return (Y * modInv(X, this.mod)) % this.mod;
    }

    balancedDigits(uBig, nDigits) {
      const pBig = this.pBig;
      const halfBig = BigInt(this.half);
      const digits = new Array(nDigits);
      let cur = uBig;
      for (let i = 0; i < nDigits; i++) {
        const r = cur % pBig;
        const d = r > halfBig ? r - pBig : r;
        digits[i] = Number(d);
        cur = (cur - d) / pBig;
      }
      return digits;
    }

    stdDigits(uBig, nDigits) {
      const pBig = this.pBig;
      const digits = new Array(nDigits);
      let cur = modPos(uBig, this.mod);
      for (let i = 0; i < nDigits; i++) {
        digits[i] = Number(cur % pBig);
        cur /= pBig;
      }
      return digits;
    }

    embedPoint(X, Y, embedDepth) {
      const depth = embedDepth === undefined ? this.defaultEmbedDepth : embedDepth;
      const region = this.classifyRegion(X, Y);
      const anchorR = 1.15 * this.limit;

      if (region === "center" || region === "unit") {
        const u = this.affineValue(X, Y);
        const digits = this.balancedDigits(u, depth + 1);
        let re = region === "unit" ? this.teichRe.get(digits[0]) : 0.0;
        let im = region === "unit" ? this.teichIm.get(digits[0]) : 0.0;
        let r = this.r0;
        for (let i = 1; i <= depth; i++) {
          const rSub = r * this.scale;
          const rho = rSub * this.factor;
          const d = digits[i];
          if (d !== 0) {
            re += rho * this.teichRe.get(d);
            im += rho * this.teichIm.get(d);
          }
          r = rSub;
        }
        return { re, im, r, atInf: false, region };
      }

      // region === "inf"
      const w = this.inverseValue(X, Y);
      if (w === 0n) {
        return { re: anchorR, im: 0.0, r: 0.0, atInf: true, region };
      }
      const digits = this.balancedDigits(w, depth + 1);
      let zwRe = 0.0;
      let zwIm = 0.0;
      let rw = this.r0;
      for (let i = 1; i <= depth; i++) {
        const rSub = rw * this.scale;
        const rho = rSub * this.factor;
        const d = digits[i];
        if (d !== 0) {
          zwRe += rho * this.teichRe.get(d);
          zwIm += rho * this.teichIm.get(d);
        }
        rw = rSub;
      }
      const norm2 = zwRe * zwRe + zwIm * zwIm;
      const absZw = Math.sqrt(norm2);
      if (absZw < 1e-9) {
        return { re: anchorR, im: 0.0, r: 0.0, atInf: true, region };
      }
      const zInvRe = zwRe / norm2;
      const zInvIm = -zwIm / norm2;
      const rInv = rw / norm2;
      const absZinv = Math.hypot(zInvRe, zInvIm);
      if (absZinv > 1.25 * this.limit) {
        const s = anchorR / absZinv;
        return { re: zInvRe * s, im: zInvIm * s, r: 0.0, atInf: true, region };
      }
      return { re: zInvRe, im: zInvIm, r: rInv, atInf: false, region };
    }

    formatPadic(X, Y, nDigits) {
      const k = nDigits === undefined ? 5 : nDigits;
      const sub = toSubscript(this.p);
      const region = this.classifyRegion(X, Y);
      if (region === "inf") {
        const w = this.inverseValue(X, Y);
        if (w === 0n) return "∞";
        const d = this.stdDigits(w, k).reverse().join("");
        return "1 / (…" + d + sub + ")";
      }
      const u = this.affineValue(X, Y);
      const d = this.stdDigits(u, k).reverse().join("");
      return "…" + d + sub;
    }

    getLabelAnchors(colorScheme) {
      const scheme = colorScheme || "sectors";
      const centerColor = rgbCss(colorForBall(scheme, "center", -1, this.p, 0.85));
      const labels = [{ x: 0, y: this.p === 5 ? -0.51 : -this.r0 - 0.30, text: "0", color: centerColor }];

      for (let i = 0; i < this.residueOrder.length; i++) {
        const dBal = this.residueOrder[i];
        const unitColor = rgbCss(colorForBall(scheme, "unit", i, this.p, 0.85));
        if (this.p === 5) {
          let lx = this.teichRe.get(dBal);
          let ly = this.teichIm.get(dBal);
          let txt = dBal > 0 ? "+" + dBal : "−" + Math.abs(dBal);
          if (dBal === 1) {
            ly = -this.r0 - 0.34;
          } else if (dBal === -1) {
            ly = -this.r0 - 0.34;
          } else if (dBal === 2) {
            ly = 1.0 + this.r0 + 0.32;
            txt = "+2 (+i)";
          } else if (dBal === -2) {
            ly = -1.0 - this.r0 - 0.32;
            txt = "−2 (−i)";
          }
          labels.push({ x: lx, y: ly, text: txt, color: unitColor });
        } else {
          const re = this.teichRe.get(dBal) * (1.0 + this.r0 + 0.30);
          const im = this.teichIm.get(dBal) * (1.0 + this.r0 + 0.30);
          labels.push({
            x: re,
            y: im,
            text: dBal > 0 ? "+" + dBal : "−" + Math.abs(dBal),
            color: unitColor,
          });
        }
      }

      // Etiquetas individuales para cada lóbulo del bosque en ∞ (ángulo invertido: τ(1/a1) = conj(τ(a1)))
      const lobeLabelR = this.p === 5 ? 2.18 : 3.05;
      for (let i = 0; i < this.residueOrder.length; i++) {
        const a1 = this.residueOrder[i];
        const lx = this.teichRe.get(a1) * lobeLabelR;
        const ly = -this.teichIm.get(a1) * lobeLabelR;
        const absA = Math.abs(a1);
        const sign = a1 < 0 ? "−" : "";
        const txt = absA === 1 ? sign + "1/p" : sign + "1/(" + absA + "p)";
        const infColor = rgbCss(colorForBall(scheme, "inf", i, this.p, 0.90));
        labels.push({ x: lx, y: ly, text: txt, color: infColor });
      }
      return labels;
    }
  }

  // -------------------------------------------------------------------------
  // Generación del fondo fractal (círculos exactos, inversión de círculo)
  // -------------------------------------------------------------------------

  function generateDiskCircles(geom, depth, cx0, cy0, r0, colorFn, layer, outCircles, invert, trackLobe) {
    const maxR = 1.35 * geom.limit;
    function rec(currDepth, cx, cy, r, vStart, vEnd, lobeIdx, levelFromRoot) {
      if (currDepth === 0) return;
      const rSub = r * geom.scale;
      const rho = rSub * geom.factor;
      const midVal = 0.5 * (vStart + vEnd);
      const rgb = colorFn(midVal, lobeIdx);

      if (!invert) {
        outCircles.push({ cx, cy, r: rSub, rgb, layer });
      } else {
        const d2 = cx * cx + cy * cy;
        const denom = d2 - rSub * rSub;
        if (Math.abs(denom) > 1e-6) {
          const icx = cx / denom;
          const icy = -cy / denom;
          const ir = Math.abs(rSub / denom);
          const distMin = Math.abs(Math.hypot(icx, icy) - ir);
          if (ir < 40 && distMin < maxR) {
            outCircles.push({ cx: icx, cy: icy, r: ir, rgb, layer });
          }
        }
      }

      rec(currDepth - 1, cx, cy, rSub, vStart, midVal, lobeIdx, levelFromRoot + 1);

      const subStep = (vEnd - midVal) / (geom.p - 1);
      for (let k = 0; k < geom.p - 1; k++) {
        const dBal = geom.residueOrder[k];
        const ncx = cx + rho * geom.teichRe.get(dBal);
        const ncy = cy + rho * geom.teichIm.get(dBal);
        const nextLobe = trackLobe && levelFromRoot === 0 ? k : lobeIdx;
        rec(currDepth - 1, ncx, ncy, rSub, midVal + k * subStep, midVal + (k + 1) * subStep, nextLobe, levelFromRoot + 1);
      }
    }
    rec(depth, cx0, cy0, r0, 0.0, 1.0, -1, 0);
  }

  function generateBackdropCircles(geom, bgDepth, colorScheme) {
    const depth = bgDepth === undefined ? geom.defaultBgDepth : bgDepth;
    const scheme = colorScheme || "sectors";
    const infCap = geom.p === 3 ? 7 : geom.p === 5 ? 5 : geom.p === 7 ? 4 : 3;
    const infDepth = Math.min(infCap, depth + 1);
    const circles = [];

    // 1. Centro (|z|_p < 1)
    generateDiskCircles(
      geom,
      depth,
      0,
      0,
      geom.r0,
      (v) => colorForBackdrop(scheme, "center", -1, geom.p, v),
      "center",
      circles,
      false,
      false
    );

    // 2. Anillo unitario (|z|_p = 1)
    for (let k = 0; k < geom.p - 1; k++) {
      const dBal = geom.residueOrder[k];
      generateDiskCircles(
        geom,
        depth,
        geom.teichRe.get(dBal),
        geom.teichIm.get(dBal),
        geom.r0,
        (v) => colorForBackdrop(scheme, "unit", k, geom.p, v),
        "unit",
        circles,
        false,
        false
      );
    }

    // 3. Bosque en ∞ (|z|_p > 1, invertido por z -> 1/z con color por lóbulo)
    generateDiskCircles(
      geom,
      infDepth,
      0,
      0,
      geom.r0,
      (v, lobeIdx) => colorForBackdrop(scheme, "inf", lobeIdx, geom.p, v),
      "inf",
      circles,
      true,
      true
    );

    return circles;
  }

  // -------------------------------------------------------------------------
  // Muestreo de bolas iniciales y cálculo de órbitas
  // -------------------------------------------------------------------------

  function enumerateDiskCodes(geom, depth) {
    const out = [];
    function rec(level, prefix, a, b) {
      const mid = 0.5 * (a + b);
      if (level === depth) {
        out.push({ digits: prefix, v: mid });
        return;
      }
      rec(level + 1, prefix.concat(0), a, mid);
      const subStep = (b - mid) / (geom.p - 1);
      for (let k = 0; k < geom.p - 1; k++) {
        const dBal = geom.residueOrder[k];
        rec(level + 1, prefix.concat(dBal), mid + k * subStep, mid + (k + 1) * subStep);
      }
    }
    rec(0, [], 0.0, 1.0);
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

  function makeBall(X, Y, region0, sectorIdx, colorV, geom, schemeId) {
    const rgb = colorForBall(schemeId, region0, sectorIdx, geom.p, colorV);
    return {
      X,
      Y,
      region0,
      sectorIdx,
      colorV,
      rgb,
      coreRgb: rgb.map((ch) => Math.min(255, Math.round(0.68 * ch + 0.32 * 255))),
    };
  }

  function detectPoleSectors(geom, evalHomog) {
    const poles = [];
    const pBig = geom.pBig;
    const mod = geom.mod;
    const prec = geom.prec;

    // 1. Centro (0 -> sector -1)
    const [cx, cy] = evalHomog(0n, 1n);
    const [cnx, cny] = normalizeHomogeneous(cx, cy, pBig, mod, prec);
    if (geom.classifyRegion(cnx, cny) === "inf") {
      poles.push(-1);
    }

    // 2. Unidades (residueOrder[k] -> sector k)
    for (let k = 0; k < geom.residueOrder.length; k++) {
      const d = BigInt(geom.residueOrder[k]);
      const [ux, uy] = normalizeHomogeneous(d, 1n, pBig, mod, prec);
      const [rx, ry] = evalHomog(ux, uy);
      const [rnx, rny] = normalizeHomogeneous(rx, ry, pBig, mod, prec);
      if (geom.classifyRegion(rnx, rny) === "inf") {
        poles.push(k);
      }
    }

    return poles;
  }

  function sampleInitialBalls(geom, opts) {
    let density = "high";
    let colorScheme = "sectors";
    let baseDepth = geom.defaultSampleDepth;
    let poleSectors = [];
    if (typeof opts === "number") {
      baseDepth = opts;
      density = "medium";
    } else if (opts && typeof opts === "object") {
      if (opts.density) density = opts.density;
      if (opts.colorScheme) colorScheme = opts.colorScheme;
      if (opts.sampleDepth !== undefined) baseDepth = opts.sampleDepth;
      if (Array.isArray(opts.poleSectors)) poleSectors = opts.poleSectors;
    }

    const p = geom.p;
    const pBig = geom.pBig;

    let zpDepth = baseDepth;
    let infDepth = baseDepth + 1;
    let poleBudget = 0;
    let includeShell2 = false;

    if (density === "high") {
      zpDepth = baseDepth + 1;
      infDepth = baseDepth + 1;
      poleBudget = 7500;
    } else if (density === "ultra") {
      zpDepth = p === 3 ? baseDepth + 2 : baseDepth + 1;
      infDepth = p === 3 ? baseDepth + 2 : baseDepth + 1;
      poleBudget = 11500;
      includeShell2 = true;
    }

    const diskCodes = enumerateDiskCodes(geom, zpDepth);
    const infCodes = infDepth === zpDepth ? diskCodes : enumerateDiskCodes(geom, infDepth);
    const shell2Codes = includeShell2 ? enumerateDiskCodes(geom, Math.max(1, baseDepth - 1)) : [];

    // Calcular cuántas bolas base tendremos y asignar +1 nivel extra a los discos polo dentro del presupuesto
    const baseTotal = p * diskCodes.length + (p - 1) * infCodes.length + (p - 1) * shell2Codes.length;
    const extraPerPole = (p - 1) * diskCodes.length;
    const refinedPoles = new Set();
    let runningTotal = baseTotal;

    if (poleBudget > 0 && poleSectors.length > 0) {
      for (let i = 0; i < poleSectors.length; i++) {
        if (runningTotal + extraPerPole <= poleBudget) {
          refinedPoles.add(poleSectors[i]);
          runningTotal += extraPerPole;
        }
      }
    }

    const poleCodes = refinedPoles.size > 0 ? enumerateDiskCodes(geom, zpDepth + 1) : null;
    const balls = [];

    // 1. Centro: p Z_p (|z|_p < 1)
    const cCodes = refinedPoles.has(-1) ? poleCodes : diskCodes;
    for (let i = 0; i < cCodes.length; i++) {
      const c = cCodes[i];
      const u = digitsToBigInt(c.digits, pBig, 1);
      const [X, Y] = normalizeHomogeneous(u, 1n, pBig, geom.mod, geom.prec);
      balls.push(makeBall(X, Y, "center", -1, c.v, geom, colorScheme));
    }

    // 2. Anillo unitario: Z_p^* (|z|_p = 1)
    for (let k = 0; k < p - 1; k++) {
      const d0 = geom.residueOrder[k];
      const d0Big = BigInt(d0);
      const uCodes = refinedPoles.has(k) ? poleCodes : diskCodes;
      for (let i = 0; i < uCodes.length; i++) {
        const c = uCodes[i];
        const u = d0Big + digitsToBigInt(c.digits, pBig, 1);
        const [X, Y] = normalizeHomogeneous(u, 1n, pBig, geom.mod, geom.prec);
        balls.push(makeBall(X, Y, "unit", k, c.v, geom, colorScheme));
      }
    }

    // 3. Bosque en ∞ (capa v_p(w) = 1): w = a_1 p + a_2 p^2 + ..., a_1 != 0
    for (let k = 0; k < p - 1; k++) {
      const a1 = geom.residueOrder[k];
      const a1Term = BigInt(a1) * pBig;
      for (let i = 0; i < infCodes.length; i++) {
        const c = infCodes[i];
        const w = a1Term + digitsToBigInt(c.digits, pBig, 2);
        const [X, Y] = normalizeHomogeneous(1n, w, pBig, geom.mod, geom.prec);
        balls.push(makeBall(X, Y, "inf", k, c.v, geom, colorScheme));
      }
    }

    // 4. Opcional (densidad Máx): capa externa v_p(w) = 2 para detalle adicional al alejar/acercar ∞
    if (includeShell2) {
      const p2 = pBig * pBig;
      for (let k = 0; k < p - 1; k++) {
        const a2 = geom.residueOrder[k];
        const a2Term = BigInt(a2) * p2;
        for (let i = 0; i < shell2Codes.length; i++) {
          const c = shell2Codes[i];
          const w = a2Term + digitsToBigInt(c.digits, pBig, 3);
          const [X, Y] = normalizeHomogeneous(1n, w, pBig, geom.mod, geom.prec);
          balls.push(makeBall(X, Y, "inf", k, c.v, geom, colorScheme));
        }
      }
    }

    return balls;
  }

  function computeOrbits(balls, geom, evalHomog, nIters) {
    const nPts = balls.length;
    const steps = nIters + 1;
    const re = new Float64Array(steps * nPts);
    const im = new Float64Array(steps * nPts);
    const rad = new Float64Array(steps * nPts);
    const atInf = new Uint8Array(steps * nPts);
    const Xs = new Array(steps);
    const Ys = new Array(steps);
    const pBig = geom.pBig;
    const mod = geom.mod;
    const prec = geom.prec;

    let curX = new Array(nPts);
    let curY = new Array(nPts);
    for (let i = 0; i < nPts; i++) {
      curX[i] = balls[i].X;
      curY[i] = balls[i].Y;
    }

    for (let s = 0; s < steps; s++) {
      Xs[s] = curX;
      Ys[s] = curY;
      const offset = s * nPts;
      for (let i = 0; i < nPts; i++) {
        const emb = geom.embedPoint(curX[i], curY[i]);
        re[offset + i] = emb.re;
        im[offset + i] = emb.im;
        rad[offset + i] = emb.r;
        atInf[offset + i] = emb.atInf ? 1 : 0;
      }
      if (s < nIters) {
        const nextX = new Array(nPts);
        const nextY = new Array(nPts);
        for (let i = 0; i < nPts; i++) {
          const [nx, ny] = evalHomog(curX[i], curY[i]);
          const [nnx, nny] = normalizeHomogeneous(nx, ny, pBig, mod, prec);
          nextX[i] = nnx;
          nextY[i] = nny;
        }
        curX = nextX;
        curY = nextY;
      }
    }

    return { nPts, nIters, steps, re, im, rad, atInf, Xs, Ys };
  }

  const exported = {
    modPos,
    bigAbs,
    bigGcd,
    bigPow,
    modPow,
    modInv,
    vpBig,
    normalizeHomogeneous,
    findPrimitiveRoot,
    COLOR_SCHEMES,
    getSchemeLegend,
    colorForBall,
    colorForBackdrop,
    recolorBalls,
    PadicGeometry,
    generateBackdropCircles,
    detectPoleSectors,
    sampleInitialBalls,
    computeOrbits,
    rgbCss,
  };

  root.QpLab = Object.assign(root.QpLab || {}, exported);
  if (typeof module !== "undefined" && module.exports) {
    module.exports = exported;
  }
})(typeof window !== "undefined" ? window : globalThis);
