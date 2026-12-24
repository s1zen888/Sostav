"""Who each country trades with most, and which countries once reported together."""

from pathlib import Path

import duckdb
import numpy as np

from pipeline.composition import BUYS, SELLS, allocate, country_index, years
from pipeline.groups import GROUPS

TOP = 12
NOBODY = 0xFFFF
RECORD = np.dtype([("who", "<u2"), ("share", "<f4"), ("mix", "u1", len(GROUPS))])  # packed, 28 bytes

# BACI code of the common record: its last year and the present countries it covered, largest seller first.
SHARED: dict[int, tuple[int, list[str]]] = {
    58: (1998, ["BEL", "LUX"]),
    711: (1999, ["ZAF", "BWA", "NAM", "LSO", "SWZ"]),
    736: (2011, ["SDN", "SSD"]),
    891: (2005, ["SRB", "MNE"]),
    530: (2010, ["CUW", "SXM"]),
}
# Records that stop before the last year and have no country of their own on the map:
# Mayotte (counted as France since 2014), the rest of EFTA, small Pacific islands of the USA.
ENDED = {175, 697, 849}


def partners(flows: Path) -> np.ndarray:
    """[SELLS or BUYS, year, country, place]: the largest partners, `who` being a country number."""
    ys, cs = years(flows), country_index(flows)
    out = np.zeros((2, len(ys), len(cs), TOP), RECORD)
    out["who"] = NOBODY
    con = duckdb.connect()
    for direction, me, other in ((SELLS, "i", "j"), (BUYS, "j", "i")):
        rows = con.execute(
            f"""
            with pairs as (
                select year, {me} me, {other} other, grp, sum(v) v from read_parquet(?) group by all
            ), sums as (
                select year, me, other, sum(v) v from pairs group by all
            ), ranked as (
                select *, row_number() over (partition by year, me order by v desc, other) place,
                       v / sum(v) over (partition by year, me) share
                from sums
            )
            select year, me, other, any_value(place) - 1 place, any_value(share) share,
                   list(grp order by grp) grps, list(pairs.v order by grp) vs
            from ranked join pairs using (year, me, other) where place <= {TOP} and ranked.v > 0 group by all
            """,
            [str(flows)],
        ).fetchall()
        for year, me_, other_, place, share, grps, vs in rows:
            mix = np.zeros(len(GROUPS))
            mix[grps] = vs
            at = direction, ys.index(year), np.searchsorted(cs, me_), place
            out[at] = np.searchsorted(cs, other_), share, allocate(mix.tolist(), 255)
    return out


def layer_order(comp: np.ndarray) -> np.ndarray:
    """[SELLS or BUYS, country, 22]: groups by their average share over the years with trade, largest first.

    The order never changes from year to year, so only the borders between the layers move.
    """
    total = comp.sum(-1, keepdims=True)
    share = np.divide(comp, total, out=np.zeros_like(comp), where=total > 0).sum(1)
    return np.argsort(-share, axis=-1, kind="stable").astype("u1")
