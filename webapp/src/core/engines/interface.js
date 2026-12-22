/** Protocol messages carry version, jobId, operation and a JSON-encoded payload. */
export const PROTOCOL_VERSION=1;

export const encodeExact=value=>JSON.stringify(value,(_name,item)=>{
  if (typeof item==="bigint") return {$bigint:item.toString()};
  if (item===Infinity) return {$infinity:1};
  return item;
});

export const decodeExact=source=>JSON.parse(source,(_name,item)=>{
  if (!item || typeof item!=="object" || Object.keys(item).length!==1) return item;
  if (typeof item.$bigint==="string" && /^-?\d+$/.test(item.$bigint)) return BigInt(item.$bigint);
  if (item.$infinity===1) return Infinity;
  return item;
});

export class MathEngine {
  execute(operation,_payload) { throw new Error(`unsupported operation: ${operation}`); }
}

export function executeRequest(engine,message) {
  const {version,jobId,operation,payload}=message;
  const response={version:PROTOCOL_VERSION,jobId};
  try {
    if (version!==PROTOCOL_VERSION || !Number.isSafeInteger(jobId)) throw new Error("PROTOCOL_VERSION_MISMATCH");
    return {...response,ok:true,payload:encodeExact(engine.execute(operation,decodeExact(payload)))};
  } catch (error) {
    return {...response,ok:false,error:{message:error.message,code:error.code??error.name}};
  }
}
