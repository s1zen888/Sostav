"""Numbers for reports/stage-1.md: python -I -m pipeline.report"""

import json
import sys

import duckdb
import numpy as np

from pipeline.build import ROOT
from pipeline.composition import SELLS
from pipeline.pick import biggest_shift, single_good

CHECKED = ["UZB", "KAZ", "RUS", "CHN", "DEU", "USA", "SAU", "CHL", "VNM", "BGD"]


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    data = ROOT / "web" / "public" / "data"
    meta = json.loads((data / "meta.json").read_text(encoding="utf-8"))
    n = meta["traders"]
    who, groups = meta["countries"][:n], [g["ru"] for g in meta["groups"]]
    comp = np.fromfile(data / "comp.bin", "<f4").reshape(2, len(meta["years"]), n, len(groups)).astype(float)

    con = duckdb.connect()
    con.execute("create view f as select * from read_parquet('data/work/flows.parquet')")
    kept = dict(con.execute("select year, sum(v) from f group by 1 order by 1").fetchall())
    print("== суммы по годам: BACI, у нас, расхождение")
    for y, total in kept.items():
        raw = con.execute(
            "select sum(v) from read_csv(?, columns={'t':'INT','i':'INT','j':'INT','k':'VARCHAR','v':'DOUBLE','q':'VARCHAR'})",
            [f"data/raw/baci/csv/BACI_HS92_Y{y}_V202601.csv"],
        ).fetchone()[0]
        ours = comp[SELLS, meta["years"].index(y)].sum()
        print(y, f"{raw / 1e9:.3f} трлн", f"{ours / 1e6:.3f}", f"{abs(ours * 1000 / raw - 1):.2e}")

    print("== главные товары, 2024")
    for iso in CHECKED:
        k = next(k for k, c in enumerate(who) if c["iso3"] == iso and c["status"] == 0)
        v = comp[SELLS, -1, k]
        best = np.argsort(-v)[:4]
        print(iso, f"{v.sum() / 1000:.1f} млрд:", ", ".join(f"{groups[g]} {v[g] / v.sum():.1%}" for g in best))

    print("== одна группа от 70%")
    for k, g, s in single_good(comp, len(meta["years"]) - 1):
        c = who[k]
        if c["status"] == 0:
            print(c["iso3"], c["ru"], groups[g], f"{s:.1%}", f"{comp[SELLS, -1, k].sum() / 1000:.2f} млрд", f"{(c['pop'] or 0) / 1e6:.1f} млн чел.")

    print("== самый большой сдвиг 1995 → 2024")
    pop = np.array([(c["pop"] or 0) if c["status"] == 0 else 0 for c in who], float)
    for k, s in biggest_shift(comp, pop, top=12):
        def top(y: int) -> str:
            v = comp[SELLS, y, k]
            return ", ".join(f"{groups[g]} {v[g] / v.sum():.0%}" for g in np.argsort(-v)[:3])
        print(who[k]["iso3"], who[k]["ru"], f"{s:.2f} | {top(0)} → {top(-1)}")

    print("== коды без места на карте или без данных за 2024")
    for k, c in enumerate(who):
        if c["status"] == 1:
            active = [y for y in range(len(meta["years"])) if comp[SELLS, y, k].sum() > 0]
            span = f"{meta['years'][active[0]]}–{meta['years'][active[-1]]}" if active else "только покупал"
            print(c["code"], c["iso3"], c["en"], span, f"{comp[SELLS, -1, k].sum():.1f} млн в 2024")


if __name__ == "__main__":
    main()
