"""Purchases of the last year by supplier and 4-digit heading, for the question "what if this trade stopped"."""

from collections.abc import Mapping
from pathlib import Path

import duckdb
import numpy as np

from pipeline.composition import country_index


def code(v: np.ndarray) -> np.ndarray:
    """Thousands of dollars as a logarithm in two bytes, exact to 0.04%; 0 means no trade."""
    v = np.asarray(v, float)
    some = v > 0
    out = np.zeros(v.shape, "<u2")
    out[some] = np.maximum(1, np.rint(1000 * np.log2(v[some]) + 10000))
    return out


def value(c: np.ndarray) -> np.ndarray:
    return np.where(c > 0, 2.0 ** ((np.asarray(c, float) - 10000) / 1000), 0)


def slices(flows: Path, year: int, names: Mapping[int, str], out: Path) -> None:
    """Writes `totals.bin` and a file for every country in `names` (BACI code -> name of the file).

    totals.bin: u16 number of headings, u8 group of each, padded to an even length; one bit for every buyer and
    heading, highest bit first, padded; u16 codes of what is not zero. A country: u16 number of headings each buyer
    takes from it; u16 numbers of these headings, for every buyer the first one and then the steps; u16 codes; padded to four bytes; f4 share of the exports of every
    country that goes to this one.
    """
    d = duckdb.connect().execute(
        "select i, j, hs4, any_value(grp) grp, sum(v) v from read_parquet(?) where year = ? and v > 0 group by i, j, hs4",
        [str(flows), year],
    ).fetchnumpy()
    index = np.array(country_index(flows))
    sellers, buyers = np.searchsorted(index, d["i"]), np.searchsorted(index, d["j"])
    headings, first, heading = np.unique(np.asarray(d["hs4"], str), return_index=True, return_inverse=True)
    v = d["v"]
    totals = np.zeros((len(index), len(headings)))
    np.add.at(totals, (buyers, heading), v)
    exports = np.bincount(sellers, v, len(index))

    out.mkdir(parents=True, exist_ok=True)
    groups = np.asarray(d["grp"])[first].astype("u1")
    (out / "totals.bin").write_bytes(
        np.array([len(headings)], "<u2").tobytes() + _pad(groups.tobytes(), 2) + _pad(np.packbits(totals > 0).tobytes(), 2)
        + code(totals[totals > 0]).tobytes()
    )
    for number, name in names.items():
        me = np.searchsorted(index, number)
        mine = np.flatnonzero(sellers == me)
        mine = mine[np.lexsort((heading[mine], buyers[mine]))]
        to_me = np.bincount(sellers[buyers == me], v[buyers == me], len(index))
        bought = np.divide(to_me, exports, out=np.zeros(len(index)), where=exports > 0)
        steps = np.diff(heading[mine], prepend=0)
        new = np.diff(buyers[mine], prepend=-1) > 0
        steps[new] = heading[mine][new]
        lists = np.concatenate([np.bincount(buyers[mine], minlength=len(index)), steps, code(v[mine])])
        (out / f"{name}.bin").write_bytes(_pad(lists.astype("<u2").tobytes(), 4) + bought.astype("<f4").tobytes())


def read_totals(path: Path, countries: int) -> tuple[np.ndarray, np.ndarray]:
    """Group of every heading and [buyer, heading] in thousands of dollars."""
    raw = path.read_bytes()
    k = int(np.frombuffer(raw, "<u2", 1)[0])
    at = 2 + k + k % 2
    bits = (countries * k + 7) // 8
    some = np.unpackbits(np.frombuffer(raw, "u1", bits, at), count=countries * k).astype(bool)
    out = np.zeros(countries * k)
    out[some] = value(np.frombuffer(raw, "<u2", offset=at + bits + bits % 2))
    return np.frombuffer(raw, "u1", k, 2), out.reshape(countries, k)


def read_slice(path: Path, countries: int, headings: int) -> tuple[np.ndarray, np.ndarray]:
    """What every buyer takes from this country, [buyer, heading], and the share of everybody's exports it takes itself."""
    raw = path.read_bytes()
    counts = np.frombuffer(raw, "<u2", countries)
    n = int(counts.sum())
    steps, c = np.frombuffer(raw, "<u2", 2 * n, 2 * countries).reshape(2, n)
    k = np.concatenate([np.cumsum(part, dtype=int) for part in np.split(steps, np.cumsum(counts, dtype=int)[:-1])])
    out = np.zeros((countries, headings))
    out[np.repeat(np.arange(countries), counts), k] = value(c)
    return out, np.frombuffer(raw[-4 * countries :], "<f4")


def _pad(raw: bytes, to: int) -> bytes:
    return raw + bytes(-len(raw) % to)
