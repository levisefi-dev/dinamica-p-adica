/* global window, module */
(function (root) {
  "use strict";

  function findSingerC(p) {
    for (let c = 1; c < p; c++) {
      const visited = new Set();
      let x = 1;
      let y = 0; // ∞
      let ok = true;
      for (let step = 0; step < p + 1; step++) {
        const key = x + "," + y;
        if (visited.has(key)) {
          ok = false;
          break;
        }
        visited.add(key);
        const nx = (x + c * y) % p;
        const ny = x % p;
        if (nx === 0) {
          x = 0;
          y = 1;
        } else if (ny === 0) {
          x = 1;
          y = 0;
        } else {
          // inverso modular en F_p pequeño
          let inv = 1;
          while ((ny * inv) % p !== 1) inv++;
          x = (nx * inv) % p;
          y = 1;
        }
      }
      if (ok && visited.size === p + 1 && x === 1 && y === 0) return c;
    }
    return 1;
  }

  const PRESETS = [
    {
      id: "newton_param",
      name: "Newton parametrizado",
      chip: "Newton",
      expr: "(z^2 + a) / (b*z + c)",
      a: 1,
      b: 2,
      c: 0,
      iters: 6,
      featured: true,
      desc: "Mueve a para cambiar la raíz, b y c para deformar polos y atracción.",
      legend: [
        ["#ff9f68", "Centro 0"],
        ["#ff5e5b", "Atractores"],
        ["#a3e635", "±2 → 0 → ∞"],
        ["#60c8e8", "Bosque ∞"],
      ],
    },
    {
      id: "newton_cubic",
      name: "Newton cúbico",
      chip: "Newton³",
      expr: "(2*z^3 + a) / (3*z^2)",
      a: 1,
      b: 0,
      c: 0,
      iters: 6,
      featured: true,
      desc: "Raíces cúbicas de a. En p = 7 muestra exactamente 3 cuencas atractoras.",
      legend: [
        ["#ff5e5b", "Cuencas cúbicas"],
        ["#a3e635", "Órbitas hacia ∞"],
        ["#60c8e8", "Bosque ∞"],
      ],
    },
    {
      id: "cayley_param",
      name: "Ciclo de Cayley",
      chip: "Cayley",
      expr: "(z - a) / (z + b)",
      a: 1,
      b: 1,
      c: 0,
      iters: 8,
      featured: true,
      desc: "Orden 4 cuando a = b = 1: 0 → −1 → ∞ → +1 → 0 con ±2 girando 90°.",
      legend: [
        ["#ff9f68", "0 → −1 → ∞ → +1"],
        ["#a3e635", "±2 giran 90°"],
        ["#60c8e8", "Bosque ∞"],
      ],
    },
    {
      id: "quadratic_param",
      name: "Familia cuadrática",
      chip: "Cuadrática",
      expr: "z^2 + a*z + b",
      a: 0,
      b: -1,
      c: 0,
      iters: 6,
      featured: true,
      desc: "Por defecto es la Basílica (z² − 1): ciclo 0 ↔ −1 y remolino en −2.",
      legend: [
        ["#ff9f68", "Ciclo 0 ↔ −1"],
        ["#a3e635", "Remolino en −2"],
        ["#60c8e8", "Escape a ∞"],
      ],
    },
    {
      id: "horseshoe_param",
      name: "Herradura de Smale",
      chip: "Herradura",
      expr: "(z^2 + a) / (p*z + b)",
      a: -1,
      b: 0,
      c: 0,
      iters: 5,
      featured: true,
      desc: "Caos no arquimediano: ±1 se estiran y mezclan sobre todo Zₚ.",
      legend: [
        ["#ff9f68", "Centro → ∞"],
        ["#ff5e5b", "Mezcla caótica de ±1"],
        ["#60c8e8", "Escape a ∞"],
      ],
    },
    {
      id: "mobius_param",
      name: "Möbius general",
      chip: "Möbius",
      expr: "(a*z + b) / (c*z + 1)",
      a: 0,
      b: 1,
      c: -1,
      iters: 6,
      featured: true,
      desc: "Biyección global de P¹(Qₚ). Por defecto es 1/(1 − z) de orden 3.",
      legend: [
        ["#ff9f68", "0 → +1 → ∞ → 0"],
        ["#a3e635", "Anillo unitario"],
        ["#60c8e8", "Bosque ∞"],
      ],
    },
    {
      id: "singer_cycle",
      name: "Ciclo de Singer (p+1)",
      chip: "Singer",
      expr: "(z + a) / z",
      exprForP: (p) => "(z + " + findSingerC(p) + ") / z",
      a: 3,
      b: 0,
      c: 0,
      iters: 6,
      featured: true,
      desc: "Un único ciclo recorre todas las (p + 1) regiones de P¹(Fₚ).",
      legend: [
        ["#ff9f68", "Único ciclo p+1"],
        ["#a3e635", "Visita todo P¹(Fₚ)"],
        ["#60c8e8", "Precesión"],
      ],
    },
    {
      id: "breathing_4cycle",
      name: "Pulso cósmico (orden 4)",
      expr: "1 / (z^2 + a)",
      a: 1,
      b: 0,
      c: 0,
      iters: 8,
      featured: false,
      desc: "Ciclo superatractivo que alterna implosión ∞ → 0 y explosión.",
      legend: [
        ["#ff9f68", "0 → +1"],
        ["#ff5e5b", "Ciclo orden 4"],
        ["#60c8e8", "∞ → 0"],
      ],
    },
    {
      id: "loxodromic",
      name: "Flujo dipolar loxodrómico",
      expr: "((p + 1)*z + (p - 1)) / ((p - 1)*z + (p + 1))",
      a: 1,
      b: 1,
      c: 0,
      iters: 6,
      featured: false,
      desc: "Fuente repulsora en +1 (×1/p) y sumidero atractor en −1 (×p).",
      legend: [
        ["#ff5e5b", "+1 repulsor"],
        ["#38d9e6", "−1 atractor"],
        ["#a3e635", "Flujo global"],
      ],
    },
    {
      id: "teichmuller_newton",
      name: "Newton de Teichmüller",
      expr: "((p - 2)*z^(p - 1) + 1) / ((p - 1)*z^(p - 2))",
      a: 1,
      b: 1,
      c: 0,
      iters: 6,
      featured: false,
      desc: "Todas las unidades colapsan a las (p − 1) raíces de la unidad.",
      legend: [
        ["#ff9f68", "Centro → ∞"],
        ["#ff5e5b", "Colapso simultáneo"],
        ["#60c8e8", "Bosque ∞ rota"],
      ],
    },
    {
      id: "inv_square",
      name: "Inversión cuadrática",
      expr: "a / z^2",
      a: 1,
      b: 0,
      c: 0,
      iters: 6,
      featured: false,
      desc: "El centro 0 y el bosque ∞ se intercambian indefinidamente.",
      legend: [
        ["#ff9f68", "0 ↔ ∞"],
        ["#ff5e5b", "Isometría unitaria"],
        ["#60c8e8", "∞ ↔ 0"],
      ],
    },
    {
      id: "odometer",
      name: "Odómetro (z + a)",
      expr: "z + a",
      a: 1,
      b: 0,
      c: 0,
      iters: 6,
      featured: false,
      desc: "Máquina de sumar p-ádica: traslación cíclica de orden p en Zₚ.",
      legend: [
        ["#ff9f68", "Ciclo de orden p"],
        ["#a3e635", "Isometría en Zₚ"],
        ["#60c8e8", "Cizalla en ∞"],
      ],
    },
    {
      id: "implosion_2cycle",
      name: "Implosión a ciclo 2",
      expr: "(z^2 - a) / (z^2 + a)",
      a: 1,
      b: 0,
      c: 0,
      iters: 6,
      featured: false,
      desc: "Todo el bosque ∞ implosiona hacia +1 → 0 ↔ −1.",
      legend: [
        ["#ff9f68", "Ciclo 0 ↔ −1"],
        ["#a3e635", "±2 → ∞"],
        ["#60c8e8", "∞ → +1 → 0"],
      ],
    },
    {
      id: "lattes",
      name: "Mapa de Lattès",
      expr: "(z^2 + 1)^2 / (4*z*(z^2 - 1))",
      a: 1,
      b: 1,
      c: 0,
      iters: 6,
      featured: false,
      desc: "Duplicación en la curva elíptica y² = x³ − x; refleja ∞ a 180°.",
      legend: [
        ["#ff9f68", "0, ±1 → ∞"],
        ["#a3e635", "±2 → 0 → ∞"],
        ["#60c8e8", "Reflejo 180° en ∞"],
      ],
    },
    {
      id: "julia_bad",
      name: "Mala reducción",
      expr: "(z^2 - a*z) / p",
      a: 1,
      b: 0,
      c: 0,
      iters: 4,
      featured: false,
      desc: "Expansión p-ádica severa: casi toda órbita escapa a ∞.",
      legend: [
        ["#ff9f68", "Expansión desde 0"],
        ["#ff5e5b", "Expansión desde +1"],
        ["#60c8e8", "Escape a ∞"],
      ],
    },
  ];

  const exported = {
    PRESETS,
    findSingerC,
  };

  root.QpLab = Object.assign(root.QpLab || {}, exported);
  if (typeof module !== "undefined" && module.exports) {
    module.exports = exported;
  }
})(typeof window !== "undefined" ? window : globalThis);
