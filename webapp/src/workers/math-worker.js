import {BigIntEngine} from "../core/engines/bigint-engine.js";
import {executeRequest} from "../core/engines/interface.js";

const engine=new BigIntEngine();
self.addEventListener("message",event=>self.postMessage(executeRequest(engine,event.data)));
