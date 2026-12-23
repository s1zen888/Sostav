"""Candidates for the intro scenes, chosen by data."""

import numpy as np

from pipeline.composition import SELLS


def _shares(x: np.ndarray) -> np.ndarray:
    total = x.sum(-1, keepdims=True)
    return np.divide(x, total, out=np.zeros_like(x), where=total > 0)


def single_good(comp: np.ndarray, year: int, min_share: float = 0.7) -> list[tuple[int, int, float]]:
    """(country, group, share) where one group brings in at least min_share of exports, largest first."""
    s = _shares(comp[SELLS, year])
    top = s.argmax(1)
    share = s.max(1)
    found = [(int(c), int(top[c]), float(share[c])) for c in np.flatnonzero(share >= min_share - 1e-12)]
    return sorted(found, key=lambda r: -r[2])


def biggest_shift(
    comp: np.ndarray, population: np.ndarray, min_pop: float = 10_000_000, top: int = 5
) -> list[tuple[int, float]]:
    """(country, shift) between the first and last year; 0 = same mix, 1 = nothing in common."""
    first, last = comp[SELLS, 0], comp[SELLS, -1]
    shift = np.abs(_shares(last) - _shares(first)).sum(1) / 2
    ok = (population >= min_pop) & (first.sum(1) > 0) & (last.sum(1) > 0)
    order = sorted(np.flatnonzero(ok), key=lambda c: -shift[c])[:top]
    return [(int(c), float(shift[c])) for c in order]
