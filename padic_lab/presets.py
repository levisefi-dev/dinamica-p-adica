"""Instantiate the same declarative presets as the browser."""
import json
from pathlib import Path

from .algebra import parse_rational
from .field import LocalField

CATALOG = Path(__file__).resolve().parents[1] / "shared/presets.json"


def load_presets(path=CATALOG):
    catalog = json.loads(Path(path).read_text(encoding="utf-8"))
    if catalog.get("version") != 1:
        raise ValueError("unsupported preset catalog version")
    return catalog["presets"]


def preset_map(name, *, p=None, parameters=None, path=CATALOG):
    try:
        preset = next(item for item in load_presets(path) if item["id"] == name)
    except StopIteration:
        raise KeyError(name) from None
    prime = preset.get("p", 3) if p is None else p
    defaults = preset.get("parameters", {})
    if "parametersByPrime" in preset:
        try:
            defaults = preset["parametersByPrime"][str(prime)]
        except KeyError:
            raise ValueError("the catalog does not specify Singer parameters for this prime") from None
    field = LocalField(prime, preset.get("e", 1), preset.get("f_K", 1),
                       g=preset.get("g"), E=preset.get("E"))
    return parse_rational(preset["expression"], field, {**defaults, **(parameters or {})})
