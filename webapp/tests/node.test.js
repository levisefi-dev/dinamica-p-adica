import {readFileSync} from "node:fs";
import {test} from "node:test";
import {registerContract} from "./contract.mjs";
const json=path=>JSON.parse(readFileSync(new URL(path,import.meta.url),"utf8"));
registerContract(test,json("../../tests/fixtures/math_contract_cases.json"),json("../../shared/presets.json"));
