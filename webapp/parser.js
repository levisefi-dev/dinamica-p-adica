/* global window, module, require */
(function (root) {
  "use strict";

  const padic =
    (root.QpLab && root.QpLab.bigGcd ? root.QpLab : null) ||
    (typeof require !== "undefined" ? require("./padic.js") : null);

  const bigAbs = padic.bigAbs;
  const bigGcd = padic.bigGcd;
  const bigPow = padic.bigPow;

  // -------------------------------------------------------------------------
  // Aritmética exacta de polinomios sobre BigInt: [c0, c1, ..., cd]
  // -------------------------------------------------------------------------

  function polyTrim(p) {
    const out = p.slice();
    while (out.length > 1 && out[out.length - 1] === 0n) out.pop();
    return out;
  }

  function polyNeg(a) {
    return a.map((c) => -c);
  }

  function polyAdd(a, b) {
    const n = Math.max(a.length, b.length);
    const out = new Array(n);
    for (let i = 0; i < n; i++) {
      out[i] = (i < a.length ? a[i] : 0n) + (i < b.length ? b[i] : 0n);
    }
    return polyTrim(out);
  }

  function polySub(a, b) {
    const n = Math.max(a.length, b.length);
    const out = new Array(n);
    for (let i = 0; i < n; i++) {
      out[i] = (i < a.length ? a[i] : 0n) - (i < b.length ? b[i] : 0n);
    }
    return polyTrim(out);
  }

  function polyMul(a, b) {
    const out = new Array(a.length + b.length - 1).fill(0n);
    for (let i = 0; i < a.length; i++) {
      if (a[i] === 0n) continue;
      for (let j = 0; j < b.length; j++) {
        if (b[j] !== 0n) out[i + j] += a[i] * b[j];
      }
    }
    return polyTrim(out);
  }

  function polyPow(a, exp) {
    if (exp === 0) return [1n];
    let res = [1n];
    let base = a.slice();
    let e = exp;
    while (e > 0) {
      if (e & 1) res = polyMul(res, base);
      e >>= 1;
      if (e > 0) base = polyMul(base, base);
    }
    return polyTrim(res);
  }

  function ratSimplify(numIn, denIn) {
    let num = polyTrim(numIn);
    let den = polyTrim(denIn);
    if (den.length === 1 && den[0] === 0n) {
      throw new Error("El denominador es idénticamente cero.");
    }
    if (num.length === 1 && num[0] === 0n) {
      return { num: [0n], den: [1n] };
    }
    // Cancelar potencias comunes de z
    let shift = 0;
    while (shift < num.length && shift < den.length && num[shift] === 0n && den[shift] === 0n) {
      shift++;
    }
    if (shift > 0) {
      num = num.slice(shift);
      den = den.slice(shift);
    }
    // Dividir por gcd global
    let g = 0n;
    for (let i = 0; i < num.length; i++) g = bigGcd(g, num[i]);
    for (let i = 0; i < den.length; i++) g = bigGcd(g, den[i]);
    if (g > 1n) {
      num = num.map((c) => c / g);
      den = den.map((c) => c / g);
    }
    if (den[den.length - 1] < 0n) {
      num = num.map((c) => -c);
      den = den.map((c) => -c);
    }
    return { num: polyTrim(num), den: polyTrim(den) };
  }

  // -------------------------------------------------------------------------
  // Tokenizador y parser descendente recursivo con multiplicación implícita
  // -------------------------------------------------------------------------

  const ALLOWED_VARS = new Set(["z", "p", "a", "b", "c"]);

  function tokenize(input) {
    const tokens = [];
    let i = 0;
    const s = input.replace(/\u2212/g, "-").replace(/\u00b7/g, "*");
    while (i < s.length) {
      const ch = s[i];
      if (/\s/.test(ch)) {
        i++;
        continue;
      }
      if (/[0-9]/.test(ch)) {
        let j = i;
        while (j < s.length && /[0-9]/.test(s[j])) j++;
        tokens.push({ type: "NUM", value: BigInt(s.slice(i, j)), raw: s.slice(i, j) });
        i = j;
        continue;
      }
      if (/[a-zA-Z]/.test(ch)) {
        let j = i;
        while (j < s.length && /[a-zA-Z]/.test(s[j])) j++;
        const word = s.slice(i, j).toLowerCase();
        // Si es una palabra desconocida (p.ej. "sin", "cos"), reportar error claro
        if (word.length > 1) {
          let allAllowed = true;
          for (let k = 0; k < word.length; k++) {
            if (!ALLOWED_VARS.has(word[k])) {
              allAllowed = false;
              break;
            }
          }
          if (!allAllowed) {
            throw new Error("Identificador no soportado: '" + word + "'. Usa z, p, a, b, c.");
          }
          for (let k = 0; k < word.length; k++) {
            tokens.push({ type: "VAR", value: word[k], raw: word[k] });
          }
        } else {
          if (!ALLOWED_VARS.has(word)) {
            throw new Error("Variable no soportada: '" + word + "'. Usa z, p, a, b, c.");
          }
          tokens.push({ type: "VAR", value: word, raw: word });
        }
        i = j;
        continue;
      }
      if (ch === "*" && s[i + 1] === "*") {
        tokens.push({ type: "OP", value: "^", raw: "**" });
        i += 2;
        continue;
      }
      if ("+-*/^".includes(ch)) {
        tokens.push({ type: "OP", value: ch, raw: ch });
        i++;
        continue;
      }
      if (ch === "(") {
        tokens.push({ type: "LPAREN", value: "(", raw: "(" });
        i++;
        continue;
      }
      if (ch === ")") {
        tokens.push({ type: "RPAREN", value: ")", raw: ")" });
        i++;
        continue;
      }
      throw new Error("Símbolo no reconocido: '" + ch + "'.");
    }

    // Insertar multiplicación implícita: 2z, az, 2(z+1), (z+1)(z-1), z(z-1)
    const out = [];
    for (let k = 0; k < tokens.length; k++) {
      const cur = tokens[k];
      if (k > 0) {
        const prev = tokens[k - 1];
        const prevEnds = prev.type === "NUM" || prev.type === "VAR" || prev.type === "RPAREN";
        const curStarts = cur.type === "NUM" || cur.type === "VAR" || cur.type === "LPAREN";
        if (prevEnds && curStarts) {
          out.push({ type: "OP", value: "*", raw: "*" });
        }
      }
      out.push(cur);
    }
    return out;
  }

  function parseToAst(exprStr) {
    const tokens = tokenize(exprStr);
    if (tokens.length === 0) {
      throw new Error("Escribe una función racional en z (ej. (z^2 + 1)/(2*z)).");
    }
    let pos = 0;
    const usedParams = new Set();

    function peek() {
      return pos < tokens.length ? tokens[pos] : null;
    }

    function consume() {
      return tokens[pos++];
    }

    function parseExpr() {
      let left = parseTerm();
      while (true) {
        const tok = peek();
        if (tok && tok.type === "OP" && (tok.value === "+" || tok.value === "-")) {
          consume();
          const right = parseTerm();
          left = { kind: "bin", op: tok.value, left, right };
        } else {
          break;
        }
      }
      return left;
    }

    function parseTerm() {
      let left = parseUnary();
      while (true) {
        const tok = peek();
        if (tok && tok.type === "OP" && (tok.value === "*" || tok.value === "/")) {
          consume();
          const right = parseUnary();
          left = { kind: "bin", op: tok.value, left, right };
        } else {
          break;
        }
      }
      return left;
    }

    function parseUnary() {
      const tok = peek();
      if (tok && tok.type === "OP" && (tok.value === "+" || tok.value === "-")) {
        consume();
        const operand = parseUnary();
        return tok.value === "-" ? { kind: "neg", operand } : operand;
      }
      return parsePower();
    }

    function parsePower() {
      const base = parsePrimary();
      const tok = peek();
      if (tok && tok.type === "OP" && tok.value === "^") {
        consume();
        const exp = parseUnary();
        return { kind: "bin", op: "^", left: base, right: exp };
      }
      return base;
    }

    function parsePrimary() {
      const tok = peek();
      if (!tok) throw new Error("Expresión incompleta.");
      if (tok.type === "NUM") {
        consume();
        return { kind: "num", value: tok.value };
      }
      if (tok.type === "VAR") {
        consume();
        if (tok.value === "a" || tok.value === "b" || tok.value === "c") {
          usedParams.add(tok.value);
        }
        return { kind: "var", name: tok.value };
      }
      if (tok.type === "LPAREN") {
        consume();
        const inner = parseExpr();
        const close = peek();
        if (!close || close.type !== "RPAREN") {
          throw new Error("Falta paréntesis de cierre ')'.");
        }
        consume();
        return inner;
      }
      throw new Error("Token inesperado: '" + tok.raw + "'.");
    }

    const ast = parseExpr();
    if (pos < tokens.length) {
      throw new Error("Sobran símbolos desde '" + tokens[pos].raw + "'.");
    }
    return { ast, usedParams };
  }

  function evalAst(node, env) {
    if (node.kind === "num") {
      return { num: [node.value], den: [1n] };
    }
    if (node.kind === "var") {
      if (node.name === "z") return { num: [0n, 1n], den: [1n] };
      const val = env[node.name];
      if (val === undefined) {
        throw new Error("Parámetro faltante: " + node.name);
      }
      return { num: [BigInt(val)], den: [1n] };
    }
    if (node.kind === "neg") {
      const inner = evalAst(node.operand, env);
      return { num: polyNeg(inner.num), den: inner.den };
    }
    // node.kind === "bin"
    const l = evalAst(node.left, env);
    const r = evalAst(node.right, env);
    if (node.op === "+") {
      return ratSimplify(polyAdd(polyMul(l.num, r.den), polyMul(r.num, l.den)), polyMul(l.den, r.den));
    }
    if (node.op === "-") {
      return ratSimplify(polySub(polyMul(l.num, r.den), polyMul(r.num, l.den)), polyMul(l.den, r.den));
    }
    if (node.op === "*") {
      return ratSimplify(polyMul(l.num, r.num), polyMul(l.den, r.den));
    }
    if (node.op === "/") {
      return ratSimplify(polyMul(l.num, r.den), polyMul(l.den, r.num));
    }
    if (node.op === "^") {
      if (r.num.length !== 1 || r.den.length !== 1 || r.den[0] === 0n || r.num[0] % r.den[0] !== 0n) {
        throw new Error("El exponente debe ser una constante entera.");
      }
      const exp = Number(r.num[0] / r.den[0]);
      if (!Number.isSafeInteger(exp) || Math.abs(exp) > 16) {
        throw new Error("Exponente fuera de rango (usa enteros entre −16 y 16).");
      }
      if (exp >= 0) {
        return ratSimplify(polyPow(l.num, exp), polyPow(l.den, exp));
      }
      return ratSimplify(polyPow(l.den, -exp), polyPow(l.num, -exp));
    }
    throw new Error("Operador no soportado: " + node.op);
  }

  function formatPoly(coeffs) {
    const deg = coeffs.length - 1;
    const terms = [];
    for (let k = deg; k >= 0; k--) {
      const c = coeffs[k];
      if (c === 0n) continue;
      const absC = bigAbs(c);
      const sign = c < 0n ? "−" : "+";
      let body;
      if (k === 0) {
        body = absC.toString();
      } else {
        const coeffStr = absC === 1n ? "" : absC.toString();
        body = k === 1 ? coeffStr + "z" : coeffStr + "z^" + k;
      }
      if (terms.length === 0) {
        terms.push(c < 0n ? "−" + body : body);
      } else {
        terms.push(sign + " " + body);
      }
    }
    return terms.length === 0 ? "0" : terms.join(" ");
  }

  function compileRational(exprStr, params) {
    try {
      const cleaned = (exprStr || "").trim();
      const { ast, usedParams } = parseToAst(cleaned);
      const env = {
        p: BigInt(params.p),
        a: BigInt(Math.round(params.a)),
        b: BigInt(Math.round(params.b)),
        c: BigInt(Math.round(params.c)),
      };
      const { num, den } = evalAst(ast, env);
      const degree = Math.max(num.length - 1, den.length - 1);

      const numTerms = [];
      for (let k = 0; k < num.length; k++) {
        if (num[k] !== 0n) numTerms.push({ c: num[k], px: k, py: degree - k });
      }
      const denTerms = [];
      for (let k = 0; k < den.length; k++) {
        if (den[k] !== 0n) denTerms.push({ c: den[k], px: k, py: degree - k });
      }

      const numStr = formatPoly(num);
      const denStr = formatPoly(den);
      const prettyFormula =
        den.length === 1 && den[0] === 1n ? "f(z) = " + numStr : "f(z) = (" + numStr + ") / (" + denStr + ")";

      // Evaluador rápido en coordenadas homogéneas (pre-cacheando potencias X^k, Y^k)
      const xPow = new Array(degree + 1);
      const yPow = new Array(degree + 1);
      xPow[0] = 1n;
      yPow[0] = 1n;

      function evalHomog(X, Y) {
        if (degree === 0) {
          return [num[0], den[0]];
        }
        for (let k = 1; k <= degree; k++) {
          xPow[k] = xPow[k - 1] * X;
          yPow[k] = yPow[k - 1] * Y;
        }
        let nx = 0n;
        for (let i = 0; i < numTerms.length; i++) {
          const t = numTerms[i];
          nx += t.c * xPow[t.px] * yPow[t.py];
        }
        let ny = 0n;
        for (let i = 0; i < denTerms.length; i++) {
          const t = denTerms[i];
          ny += t.c * xPow[t.px] * yPow[t.py];
        }
        return [nx, ny];
      }

      // Evaluador afín exacto en BigInt para pruebas de identidad
      function evalRawBigPow(X, Y) {
        return evalHomog(X, Y);
      }
      void bigPow;

      return {
        ok: true,
        num,
        den,
        degree,
        usedParams,
        prettyFormula,
        evalHomog,
        evalRawBigPow,
      };
    } catch (err) {
      return {
        ok: false,
        error: err && err.message ? err.message : "Error al interpretar la expresión.",
      };
    }
  }

  const exported = {
    compileRational,
    tokenize,
    parseToAst,
    formatPoly,
  };

  root.QpLab = Object.assign(root.QpLab || {}, exported);
  if (typeof module !== "undefined" && module.exports) {
    module.exports = exported;
  }
})(typeof window !== "undefined" ? window : globalThis);
