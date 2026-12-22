"""Execute the shared JS contract with a standalone JavaScriptCore shell."""
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_JSC = "/System/Library/Frameworks/JavaScriptCore.framework/Versions/A/Helpers/jsc"


def main():
    fixture = (ROOT / "tests/fixtures/math_contract_cases.json").read_text()
    presets = (ROOT / "shared/presets.json").read_text()
    contract = json.dumps(str(ROOT / "webapp/tests/contract.mjs"))
    source = f"""
import {{registerContract}} from {contract};
const tests=[];
registerContract((name,test)=>tests.push([name,test]), {fixture}, {presets});
for(const [name,test] of tests) {{
  await test();
  print("ok "+name);
}}
print(tests.length+" tests passed");
"""
    with TemporaryDirectory() as directory:
        runner = Path(directory, "contract.mjs")
        runner.write_text(source)
        return subprocess.run([sys.argv[1] if len(sys.argv)>1 else DEFAULT_JSC,
                               "-m", str(runner)], check=False).returncode


if __name__ == "__main__":
    sys.exit(main())
