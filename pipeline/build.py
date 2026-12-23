"""Everything the browser loads: python -I -m pipeline.build"""

import csv
import gzip
import json
from collections.abc import Mapping, Sequence
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np

from pipeline.composition import SELLS, composition, country_index, years
from pipeline.geo import HAS_DATA, NO_DATA, RAW, Slots, hexagons, land_cells, records, shape, slots, write_cells
from pipeline.groups import GROUPS
from pipeline.ingest import countries

ROOT = Path(__file__).parent.parent
# UN Comtrade has no row for Taiwan; CEPII recommends "Asia, not elsewhere specified" as a proxy.
_ISO = {"S19": "TWN"}


DIRECTIONS = ("sells", "buys")


def read_comp(data: Path, meta: dict) -> np.ndarray:
    """The whole table [direction, year, country, group], millions of dollars."""
    shape = (meta["traders"], len(meta["groups"]))
    return np.array([[np.fromfile(data / "comp" / f"{d}-{y}.bin", "<f4").reshape(shape) for y in meta["years"]] for d in DIRECTIONS])


def population(path: Path, year: int = 2024) -> dict[str, float]:
    with gzip.open(path, "rt", encoding="utf-8-sig", newline="") as fh:
        return {
            r["ISO3_code"]: float(r["PopTotal"]) * 1000
            for r in csv.DictReader(fh)
            if r["ISO3_code"] and r["Time"] == str(year) and r["Variant"] == "Medium"
        }


def _slots_of(iso3: str) -> Slots:
    return slots(shape(iso3))


def build(
    flows: Path, raw: Path, pop: Mapping[str, float], out: Path, slot_countries: Sequence[str] | None = None
) -> None:
    comp = composition(flows)
    names = countries(raw)
    traders = []
    for n, code in enumerate(country_index(flows)):
        iso, name = names[code]
        iso = _ISO.get(iso, iso)
        rec = records().get(iso)
        current = rec is not None and comp[SELLS, -1, n].sum() > 0
        traders.append({
            "code": code, "iso3": iso, "ru": rec.ru if rec else name, "en": rec.en if rec else name,
            "pop": pop.get(iso), "status": HAS_DATA if current else NO_DATA,
        })
    listed = {c["iso3"] for c in traders}
    silent = [
        {"code": None, "iso3": r.iso3, "ru": r.ru, "en": r.en, "pop": pop.get(r.iso3), "status": NO_DATA}
        for r in records().values() if r.iso3 not in listed
    ]
    everyone = traders + silent
    # Former countries can share a code with a present one; the one with current data wins.
    index: dict[str, int] = {}
    for n, c in sorted(enumerate(everyone), key=lambda nc: nc[1]["status"]):
        index.setdefault(c["iso3"], n)

    (out / "slots").mkdir(parents=True, exist_ok=True)
    wanted = slot_countries or [c["iso3"] for c in traders if c["status"] == HAS_DATA]
    with ProcessPoolExecutor(max_workers=6) as pool:
        for iso, s in zip(wanted, pool.map(_slots_of, wanted)):
            np.clip(np.rint(s.xy * 32767), -32767, 32767).astype("<i2").tofile(out / "slots" / f"{iso}.bin")
            everyone[index[iso]]["slot"] = {
                "spacing": round(s.spacing, 5), "km": round(s.half_km, 1),
                "lon": round(s.centre[0], 4), "lat": round(s.centre[1], 4),
            }
    for res in (3, 4):
        cells = [
            c if c.iso3 is None else c._replace(status=everyone[index[c.iso3]]["status"]) for c in land_cells(res)
        ]
        write_cells(out / f"cells-{res}.bin", cells, index)
        hexagons(cells, res).tofile(out / f"hex-{res}.bin")
    # One file per direction and year, so that a page loads only what it shows.
    (out / "comp").mkdir(exist_ok=True)
    for d, name in enumerate(DIRECTIONS):
        for y, year in enumerate(years(flows)):
            comp[d, y].astype("<f4").tofile(out / "comp" / f"{name}-{year}.bin")
    meta = {
        "source": "CEPII BACI HS92, version 202601", "years": years(flows), "traders": len(traders),
        "groups": [g._asdict() for g in GROUPS], "countries": everyone,
    }
    (out / "meta.json").write_text(json.dumps(meta, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


if __name__ == "__main__":
    build(
        ROOT / "data" / "work" / "flows.parquet", RAW / "baci" / "csv",
        population(RAW / "wpp" / "WPP2024_TotalPopulationBySex.csv.gz"), ROOT / "web" / "public" / "data",
    )
