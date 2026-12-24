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
from pipeline.land import cut, write_depths, write_land
from pipeline.partners import SHARED, layer_order, partners
from pipeline.whatif import slices

ROOT = Path(__file__).parent.parent
# UN Comtrade has no row for Taiwan; CEPII recommends "Asia, not elsewhere specified" as a proxy.
_ISO = {"S19": "TWN"}
# Rows of BACI that Natural Earth has no name for, and the common records of several countries.
_RU = {
    58: "Бельгия и Люксембург", 162: "Остров Рождества", 166: "Кокосовые острова", 175: "Майотта", 292: "Гибралтар",
    530: "Нидерландские Антилы", 535: "Бонайре", 697: "Прочие страны ЕАСТ", 711: "Южноафриканский таможенный союз",
    736: "Судан до разделения", 772: "Токелау", 849: "Малые острова США", 891: "Сербия и Черногория",
}

DIRECTIONS = ("sells", "buys")


def read_comp(data: Path, meta: dict) -> np.ndarray:
    """The whole table [direction, year, country, group], millions of dollars."""
    shape = (meta["traders"], len(meta["groups"]))
    return np.array([[np.fromfile(data / "comp" / f"{d}-{y}.bin", "<f4").reshape(shape) for y in meta["years"]] for d in DIRECTIONS])


def population(path: Path, first: int = 1995, last: int = 2024) -> dict[str, dict[int, float]]:
    """Country -> year -> people."""
    out: dict[str, dict[int, float]] = {}
    with gzip.open(path, "rt", encoding="utf-8-sig", newline="") as fh:
        for r in csv.DictReader(fh):
            if r["ISO3_code"] and r["Variant"] == "Medium" and first <= int(r["Time"]) <= last:
                out.setdefault(r["ISO3_code"], {})[int(r["Time"])] = float(r["PopTotal"]) * 1000
    return out


def _slots_of(iso3: str) -> Slots:
    return slots(shape(iso3))


def build(
    flows: Path, raw: Path, pop: Mapping[str, Mapping[int, float]], out: Path, slot_countries: Sequence[str] | None = None
) -> None:
    comp = composition(flows)
    all_years = years(flows)
    people = lambda iso: pop.get(iso, {}).get(all_years[-1])
    names = countries(raw)
    traders = []
    for n, code in enumerate(country_index(flows)):
        iso, name = names[code]
        iso = _ISO.get(iso, iso)
        rec = records().get(iso)
        current = rec is not None and comp[SELLS, -1, n].sum() > 0
        traders.append({
            "code": code, "iso3": iso, "ru": _RU.get(code) or (rec.ru if rec else name),
            "en": rec.en if rec and code not in SHARED else name, "pop": people(iso), "status": HAS_DATA if current else NO_DATA,
        })
    listed = {c["iso3"] for c in traders}
    silent = [
        {"code": None, "iso3": r.iso3, "ru": r.ru, "en": r.en, "pop": people(r.iso3), "status": NO_DATA}
        for r in records().values() if r.iso3 not in listed
    ]
    everyone = traders + silent
    # Former countries can share a code with a present one; the one with current data wins.
    index: dict[str, int] = {}
    for n, c in sorted(enumerate(everyone), key=lambda nc: nc[1]["status"]):
        index.setdefault(c["iso3"], n)

    # Countries that once reported together point at the common record of those years.
    row = {c["code"]: n for n, c in enumerate(traders)}
    row_of = np.tile(np.arange(len(everyone)), (len(all_years), 1))
    for code, (until, members) in SHARED.items():
        for iso in members if code in row else ():
            everyone[index[iso]]["shared"] = {"code_row": row[code], "until": until, "with": members}
            row_of[[y <= until for y in all_years], index[iso]] = row[code]

    (out / "slots").mkdir(parents=True, exist_ok=True)
    wanted = slot_countries or [c["iso3"] for c in traders if c["status"] == HAS_DATA]
    with ProcessPoolExecutor(max_workers=6) as pool:
        for iso, s in zip(wanted, pool.map(_slots_of, wanted)):
            np.clip(np.rint(s.xy * 32767), -32767, 32767).astype("<i2").tofile(out / "slots" / f"{iso}.bin")
            everyone[index[iso]]["slot"] = {
                "spacing": round(s.spacing, 5), "km": round(s.half_km, 1),
                "lon": round(s.centre[0], 4), "lat": round(s.centre[1], 4),
                "box": [round(float(v), 3) for v in np.abs(s.xy).max(0)],
            }
    for res in (3, 4):
        cells = [
            c if c.iso3 is None else c._replace(status=everyone[index[c.iso3]]["status"]) for c in land_cells(res)
        ]
        write_cells(out / f"cells-{res}.bin", cells, index)
        hexagons(cells, res).tofile(out / f"hex-{res}.bin")
        write_land(out / f"land-{res}.bin", cut(res, land_cells(res)), res)
    write_depths(out / "sea.bin")
    # One file per direction and year, so that a page loads only what it shows.
    (out / "comp").mkdir(exist_ok=True)
    for d, name in enumerate(DIRECTIONS):
        for y, year in enumerate(all_years):
            comp[d, y].astype("<f4").tofile(out / "comp" / f"{name}-{year}.bin")
    seen = np.stack([comp[:, y, row_of[y, : len(traders)]] for y in range(len(all_years))], axis=1)
    layer_order(seen).tofile(out / "order.bin")

    table = partners(flows)
    (out / "partners").mkdir(exist_ok=True)
    for iso in wanted:
        n = index[iso]
        np.stack([table[:, y, row_of[y, n]] for y in range(len(all_years))], axis=1).tofile(out / "partners" / f"{iso}.bin")

    slices(flows, all_years[-1], {everyone[index[iso]]["code"]: iso for iso in wanted}, out / "what")

    heads = np.array([[pop.get(c["iso3"], {}).get(y, np.nan) for y in all_years] for c in everyone])
    for code, (_, members) in SHARED.items():
        if code in row:
            heads[row[code]] = np.nansum([heads[index[iso]] for iso in members], 0)
    heads.astype("<f4").tofile(out / "pop.bin")
    meta = {
        "source": "CEPII BACI HS92, version 202601", "years": all_years, "traders": len(traders),
        "groups": [g._asdict() for g in GROUPS], "countries": everyone,
    }
    (out / "meta.json").write_text(json.dumps(meta, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


if __name__ == "__main__":
    build(
        ROOT / "data" / "work" / "flows.parquet", RAW / "baci" / "csv",
        population(RAW / "wpp" / "WPP2024_TotalPopulationBySex.csv.gz"), ROOT / "web" / "public" / "data",
    )
