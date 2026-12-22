import {parseAST} from "../core/latex-parser.js";

export function readInteger(raw,name,min,max) {
  const value=Number(raw);
  if(!raw.trim() || !Number.isSafeInteger(value) || value<min || value>max)
    throw new Error(`Valor fuera de rango en ${name}.`);
  return value;
}

export function parseExactJsonList(raw,name) {
  if(raw.length>2048) throw new Error(`Entrada demasiado larga en ${name}.`);
  if(!raw.trim()) return null;
  const token=/[\t\n\r ]+|[\[\],]|"(?:[^"\\]|\\[\s\S])*"|(-?(?:0|[1-9]\d*))/y;
  const invalid=()=>new Error(`Escribe una lista JSON de enteros o cadenas en ${name}.`);
  let normalized="";
  while(token.lastIndex<raw.length) {
    const match=token.exec(raw);
    if(!match) throw invalid();
    normalized+=match[1]===undefined?match[0]:JSON.stringify(match[1]);
  }
  let result;
  try { result=JSON.parse(normalized); } catch { throw invalid(); }
  if(!Array.isArray(result)) throw invalid();
  return result;
}

export function readDomain({kind,center,m,outer}) {
  const domainM=readInteger(m,"domainM",-30,30);
  const domainOuter=readInteger(outer,"domainOuter",-30,30);
  if(kind==="annulus" && domainM<=domainOuter)
    throw new Error("En un anillo, el exponente interior debe ser mayor que el exterior.");
  return {domainKind:kind,domainCenter:center,domainM,domainOuter};
}

export function readMatrix(raw) {
  const matrix=raw.split(",").map(entry=>entry.trim());
  if(matrix.length!==4 || matrix.some(entry=>!entry)) throw new Error("Escribe las cuatro entradas de la matriz.");
  for(const entry of matrix) parseAST(entry,{maxBytes:256});
  return matrix;
}

export function composeWithInversion(raw) {
  const [a,b,c,d]=readMatrix(raw);
  return [c,d,a,b].join(", ");
}
