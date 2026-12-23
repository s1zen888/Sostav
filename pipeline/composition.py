"""What each country sells and buys, by group of goods, and how that turns into whole items."""

from collections.abc import Sequence
from pathlib import Path

import duckdb
import numpy as np

from pipeline.groups import GROUPS

SELLS, BUYS = 0, 1


def allocate(values: Sequence[float], n: int) -> list[int]:
    """Split n items in proportion to values (largest remainder; a tie goes to the lower index)."""
    total = float(sum(values))
    if total <= 0:
        return [0] * len(values)
    quotas = [v * n / total for v in values]
    out = [int(q) for q in quotas]
    by_remainder = sorted(range(len(values)), key=lambda k: (-round(quotas[k] - out[k], 9), k))
    for k in by_remainder[: n - sum(out)]:
        out[k] += 1
    return out


def _column(flows: Path, sql: str) -> list[int]:
    return [r[0] for r in duckdb.connect().execute(sql, [str(flows)]).fetchall()]


def years(flows: Path) -> list[int]:
    return _column(flows, "select distinct year from read_parquet(?) order by 1")


def country_index(flows: Path) -> list[int]:
    """BACI country codes in ascending order; the position is the country number in data files."""
    return _column(flows, "select unnest([i, j]) c from read_parquet(?) group by 1 order by 1")


def composition(flows: Path) -> np.ndarray:
    """[SELLS or BUYS, year, country, group], millions of current US dollars."""
    ys, cs = years(flows), country_index(flows)
    out = np.zeros((2, len(ys), len(cs), len(GROUPS)))
    con = duckdb.connect()
    for direction, col in ((SELLS, "i"), (BUYS, "j")):
        d = con.execute(
            f"select year, {col} c, grp, sum(v) v from read_parquet(?) group by all", [str(flows)]
        ).fetchnumpy()
        out[direction, np.searchsorted(ys, d["year"]), np.searchsorted(cs, d["c"]), d["grp"]] = d["v"] / 1000
    return out
