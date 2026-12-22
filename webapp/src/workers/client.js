import {BigIntEngine} from "../core/engines/bigint-engine.js";
import {PROTOCOL_VERSION,decodeExact,encodeExact,executeRequest} from "../core/engines/interface.js";

export class MathWorkerClient {
  constructor({timeout=12000}={}) {
    this.worker=null; this.active=null; this.sequence=0; this.workerBlocked=false;
    this.timeout=timeout; this.fallbackEngine=new BigIntEngine();
  }
  cancel() {
    if (!this.active) return;
    clearTimeout(this.active.timer);
    this.active.reject(new DOMException("job superseded","AbortError"));
    this.active=null;
    this.worker?.terminate();
    this.worker=null;
  }
  execute(operation,payload) {
    this.cancel();
    const jobId=++this.sequence;
    const message={version:PROTOCOL_VERSION,jobId,operation,payload:encodeExact(payload)};
    return new Promise((resolve,reject)=>{
      const finish=(response)=>{
        if (this.active?.jobId!==response.jobId || response.version!==PROTOCOL_VERSION) return;
        clearTimeout(this.active.timer); this.active=null;
        if (response.ok) resolve(decodeExact(response.payload));
        else reject(Object.assign(new Error(response.error.message),{code:response.error.code}));
      };
      const fallBack=()=>{
        if (this.active?.jobId!==jobId) return;
        this.workerBlocked=true;
        this.worker?.terminate(); this.worker=null;
        clearTimeout(this.active.timer);
        this.active.timer=setTimeout(()=>{
          if (this.active?.jobId===jobId) finish(executeRequest(this.fallbackEngine,message));
        },0);
      };
      this.active={jobId,reject,timer:null};
      if (this.workerBlocked || typeof Worker==="undefined") { fallBack(); return; }
      try {
        this.worker??=new Worker(new URL("./math-worker.js",import.meta.url),{type:"module"});
        this.worker.onmessage=event=>finish(event.data);
        this.worker.onerror=event=>{event.preventDefault();fallBack();};
        this.worker.onmessageerror=fallBack;
        this.active.timer=setTimeout(()=>{
          if (this.active?.jobId!==jobId) return;
          this.worker.terminate(); this.worker=null; this.active=null;
          reject(new Error("COMPUTATION_TIME_BUDGET_EXCEEDED"));
        },this.timeout);
        this.worker.postMessage(message);
      } catch {
        fallBack();
      }
    });
  }
}
