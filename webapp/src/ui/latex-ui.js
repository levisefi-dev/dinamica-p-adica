import {parseAST} from "../core/latex-parser.js";

const CDN="https://cdn.jsdelivr.net/npm/katex@0.19.1/dist/";

export function loadKatex(onReady) {
  const script=document.createElement("script"), css=document.createElement("link");
  css.rel="stylesheet"; css.href=CDN+"katex.min.css";
  css.integrity="sha384-WwGtaC6ywCHxA5cstpj/3+xIZvTez8dq2IcBQaXRkenHZ7FVVq1ZROtURwfbtTlG";
  script.src=CDN+"katex.min.js"; script.async=true;
  script.integrity="sha384-a1WQdjRj162i159OYq041X6I4K8NenkrI09LlPmiHg0YOb7CR+wJOraXwK9abpnE";
  css.crossOrigin=script.crossOrigin="anonymous";
  script.addEventListener("load",onReady,{once:true});
  document.head.append(css,script);
}

const precedence={"+":10,"-":10,"*":20,"u+":25,"u-":25,"^":30};
const symbols={alpha:"\\alpha_0",alpha_0:"\\alpha_0",pi_K:"\\pi_K"};

function asLatex({operator,args},binding=0) {
  const [left,right]=args;
  if (operator==="literal") return symbols[left]??left;
  if (operator==="/") return `\\frac{${asLatex(left)}}{${asLatex(right)}}`;
  const power=precedence[operator];
  let text;
  if (!right) text=operator[1]+asLatex(left,power);
  else if (operator==="^") text=`{${asLatex(left,power+1)}}^{${asLatex(right)}}`;
  else text=asLatex(left,power)+(operator==="*"?"\\cdot ":operator)+asLatex(right,power+1);
  return power<binding?`\\left(${text}\\right)`:text;
}

export function previewMath(container,source,syntax) {
  container.replaceChildren();
  if (typeof globalThis.katex?.render==="function") {
    try {
      const parsed=parseAST(source);
      globalThis.katex.render(syntax==="latex"?source:asLatex(parsed),container,
        {trust:false,throwOnError:true,strict:"error",maxExpand:128,maxSize:6});
      return;
    } catch { /* Use plain text for incomplete or unavailable rendering. */ }
  }
  container.textContent=source;
}
