"""Raw BACI CSV files -> one Parquet file of flows by country pair and 4-digit heading."""

import csv
import re
import sys
from pathlib import Path

import duckdb

from pipeline.groups import group_of

_YEAR = re.compile(r"_Y(\d{4})_")


def year_files(raw_dir: Path) -> dict[int, Path]:
    files = {int(_YEAR.search(f.name)[1]): f for f in raw_dir.glob("BACI_HS92_Y*.csv")}
    if not files:
        raise FileNotFoundError(f"no BACI_HS92_Y*.csv files in {raw_dir}")
    return dict(sorted(files.items()))


def countries(raw_dir: Path) -> dict[int, tuple[str, str]]:
    """BACI country code -> (iso3, name)."""
    path = next(iter(raw_dir.glob("country_codes*.csv")), None)
    if path is None:
        raise FileNotFoundError(f"no country_codes*.csv in {raw_dir}")
    with path.open(encoding="utf-8-sig", newline="") as fh:
        return {int(r["country_code"]): (r["country_iso3"], r["country_name"]) for r in csv.DictReader(fh)}


def ingest(raw_dir: Path, out: Path) -> None:
    """Write flows(year, i, j, hs4, grp, v); v is in thousands of current US dollars."""
    con = duckdb.connect()
    con.execute("create table flows(year int, i int, j int, hs4 varchar, grp int, v double)")
    con.execute("create table groups(k varchar primary key, grp int)")
    for year, path in year_files(raw_dir).items():
        # The product code is read as text: as a number it would lose its leading zero.
        con.execute(
            "create or replace temp table raw as select t, i, j, k, v from read_csv(?, header=true, "
            "columns={'t':'INT','i':'INT','j':'INT','k':'VARCHAR','v':'DOUBLE','q':'VARCHAR'})",
            [str(path)],
        )
        new = con.execute("select distinct k from raw where k not in (select k from groups)").fetchall()
        if new:
            con.executemany("insert into groups values (?, ?)", [(k, group_of(k)) for (k,) in new])
        con.execute(
            "insert into flows select t, i, j, left(k, 4), grp, sum(v) from raw join groups using (k) "
            "group by all"
        )
        print(year, con.execute("select count(*) from raw").fetchone()[0], flush=True)
    out.parent.mkdir(parents=True, exist_ok=True)
    con.execute(f"copy (from flows order by year, i, j, hs4) to '{out.as_posix()}' (format parquet, compression zstd)")


if __name__ == "__main__":
    ingest(Path(sys.argv[1]), Path(sys.argv[2]))
