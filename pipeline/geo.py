"""Land cells of the planet and the 1,000 places a country is built from."""

import functools
import math
from collections.abc import Mapping, Sequence
from pathlib import Path
from typing import NamedTuple

import h3
import numpy as np
import shapefile
import shapely
from shapely.geometry.base import BaseGeometry

from pipeline.sphere import Frame

RAW = Path(__file__).parent.parent / "data" / "raw"
COUNTRIES = RAW / "ne_countries" / "ne_50m_admin_0_countries.zip"
DISPUTED = RAW / "ne_disputed" / "ne_10m_admin_0_disputed_areas.zip"

HAS_DATA, NO_DATA, IS_DISPUTED, IS_ICE = 0, 1, 2, 3
NO_COUNTRY = 0x3FFF
EARTH_KM = 6371.0088

# Listed by Natural Earth as disputed as a whole, but they report trade of their own (or, for
# Taiwan, have the "Asia, not elsewhere specified" row), so they are shown as economies.
_OWN_TRADE_DATA = {
    "Taiwan", "Israel", "Belize", "Gaza", "West Bank", "Gibraltar",
    "Falkland Is.", "Mayotte", "Br. Indian Ocean Ter.",
}


class Cell(NamedTuple):
    lat: float
    lon: float
    iso3: str | None
    status: int


class Slots(NamedTuple):
    xy: np.ndarray  # [n, 2], east and north, longest side spans -1..1
    lonlat: np.ndarray  # [n, 2] where each place lies on the globe
    spacing: float  # distance between neighbours in xy units
    half_km: float  # what 1.0 in xy means on the ground
    centre: tuple[float, float]  # lon, lat


class Record(NamedTuple):
    iso3: str
    ru: str
    en: str
    geometry: BaseGeometry


@functools.cache
def _everything() -> dict[str, Record]:
    out = {}
    with shapefile.Reader(str(COUNTRIES), encoding="utf-8") as src:
        for sr in src.iterShapeRecords():
            r = sr.record.as_dict()
            iso = r["ISO_A3_EH"] if r["ISO_A3_EH"] != "-99" else r["ADM0_A3"]
            geom = shapely.make_valid(shapely.geometry.shape(sr.shape.__geo_interface__))
            if iso in out:  # several map units can share one ISO code
                geom = shapely.union(out[iso].geometry, geom)
                out[iso] = out[iso]._replace(geometry=geom)
            else:
                out[iso] = Record(iso, r["NAME_RU"], r["NAME_EN"], geom)
    return out


@functools.cache
def records() -> dict[str, Record]:
    return {iso: r for iso, r in _everything().items() if iso != "ATA"}


def antarctica() -> BaseGeometry:
    """Nobody trades there, but a planet without it has a hole at the bottom."""
    return _everything()["ATA"].geometry


def shape(iso3: str) -> BaseGeometry:
    return records()[iso3].geometry


@functools.cache
def disputed() -> tuple[tuple[str, BaseGeometry], ...]:
    out = []
    with shapefile.Reader(str(DISPUTED), encoding="utf-8") as src:
        for sr in src.iterShapeRecords():
            r = sr.record.as_dict()
            name = r["BRK_NAME"].strip("\ufeff ")
            if r["TYPE"] in {"Disputed", "Breakaway", "Indeterminate"} and name not in _OWN_TRADE_DATA:
                geom = shapely.geometry.shape(sr.shape.__geo_interface__)
                out.append((name, shapely.make_valid(geom)))
    return tuple(out)


# --- order along a Hilbert curve: neighbours in the list are neighbours on the ground ---


def hilbert(lonlat: np.ndarray, bits: int = 20) -> np.ndarray:
    side = 1 << bits
    x = np.clip((lonlat[:, 0] + 180) / 360 * side, 0, side - 1).astype(np.int64)
    y = np.clip((lonlat[:, 1] + 90) / 180 * side, 0, side - 1).astype(np.int64)
    d = np.zeros(len(x), np.int64)
    s = side >> 1
    while s:
        rx, ry = (x & s > 0).astype(np.int64), (y & s > 0).astype(np.int64)
        d += s * s * ((3 * rx) ^ ry)
        flip = (ry == 0) & (rx == 1)
        x, y = np.where(flip, side - 1 - x, x), np.where(flip, side - 1 - y, y)
        x, y = np.where(ry == 0, y, x), np.where(ry == 0, x, y)
        s >>= 1
    return d


# --- planet ---


def _cells_in(geom: BaseGeometry, res: int) -> set[str]:
    out: set[str] = set()
    for p in shapely.get_parts(shapely.get_parts(geom)):
        if p.geom_type == "Polygon" and not p.is_empty:
            out.update(h3.geo_to_cells(p, res))
    return out


@functools.cache
def tiny(res: int) -> tuple[str, ...]:
    """Countries smaller than a cell."""
    return tuple(iso for iso, rec in sorted(records().items()) if not _cells_in(rec.geometry, res))


def _lonely_islands(owner: Mapping[str, str], res: int) -> dict[str, str]:
    """Cells for islands that no cell of their country is near to; without one they would belong to a cell far away."""
    out: dict[str, str] = {}
    for iso, rec in sorted(records().items()):
        if iso in tiny(res):
            continue
        for part in sorted(shapely.get_parts(rec.geometry), key=lambda g: -g.area):
            p = part.representative_point()
            home = h3.latlng_to_cell(p.y, p.x, res)
            near = {owner.get(c, out.get(c)) for c in h3.grid_disk(home, 1)}
            if iso not in near and home not in owner and home not in out:
                out[home] = iso
    return out


@functools.cache
def land_cells(res: int) -> tuple[Cell, ...]:
    """Cells ordered by country, then along the Hilbert curve."""
    owner: dict[str, str] = {}
    for iso, rec in sorted(records().items()):
        for c in _cells_in(rec.geometry, res):
            owner.setdefault(c, iso)
    owner |= _lonely_islands(owner, res)
    grey = set().union(*(_cells_in(g, res) for _, g in disputed()))
    held = {iso: sum(o == iso for o in owner.values()) for iso in set(owner.values())}
    grey = {c for c in grey if c in owner and held[owner[c]] > 1}
    reserved: set[str] = set()
    for iso in tiny(res):  # a country smaller than a cell still gets one, its own or the nearest free
        p = shape(iso).representative_point()
        home = h3.latlng_to_cell(p.y, p.x, res)
        k = 0
        while True:
            free = [c for c in h3.grid_ring(home, k) if c not in reserved and held.get(owner.get(c), 2) > 1]
            if free:
                break
            k += 1
        pick = min(free)
        if pick in owner:
            held[owner[pick]] -= 1
        owner[pick] = iso
        held[iso] = 1
        reserved.add(pick)
        grey.discard(pick)
    ids = list(owner)
    latlon = np.array([h3.cell_to_latlng(c) for c in ids])
    curve = hilbert(latlon[:, ::-1])
    rows = [
        Cell(float(la), float(lo), None, IS_DISPUTED) if c in grey else Cell(float(la), float(lo), owner[c], HAS_DATA)
        for c, (la, lo) in zip(ids, latlon)
    ]
    order = sorted(range(len(rows)), key=lambda n: (rows[n].iso3 or "~", curve[n]))
    south = np.array([p for top in h3.get_res0_cells() for c in h3.cell_to_children(top, res) if (p := h3.cell_to_latlng(c))[0] < -60])
    # H3 cannot fill a shape around a pole, and the shape itself ends just short of it.
    ice = sorted(map(tuple, south[shapely.contains_xy(antarctica(), south[:, 1], south[:, 0]) | (south[:, 0] < -86)]))
    return tuple(rows[n] for n in order) + tuple(Cell(float(la), float(lo), None, IS_ICE) for la, lo in ice)


_CELL = np.dtype([("lat", "<i2"), ("lon", "<i2"), ("tag", "<u2")])


def write_cells(path: Path, cells: Sequence[Cell], index: Mapping[str, int]) -> None:
    a = np.zeros(len(cells), _CELL)
    a["lat"] = [round(c.lat * 32767 / 90) for c in cells]
    a["lon"] = [round(c.lon * 32767 / 180) for c in cells]
    a["tag"] = [(NO_COUNTRY if c.iso3 is None else index[c.iso3]) | c.status << 14 for c in cells]
    path.write_bytes(a.tobytes())


def read_cells(path: Path) -> list[tuple[float, float, int, int]]:
    a = np.frombuffer(path.read_bytes(), _CELL)
    return [
        (int(r["lat"]) * 90 / 32767, int(r["lon"]) * 180 / 32767, int(r["tag"]) & NO_COUNTRY, int(r["tag"]) >> 14)
        for r in a
    ]


# --- one country ---


def _project(lonlat: np.ndarray, centre: tuple[float, float]) -> np.ndarray:
    """Lambert azimuthal equal-area, kilometres."""
    lon, lat = np.radians(lonlat[:, 0]), np.radians(lonlat[:, 1])
    lon0, lat0 = map(math.radians, centre)
    dl = lon - lon0
    c = np.sin(lat0) * np.sin(lat) + np.cos(lat0) * np.cos(lat) * np.cos(dl)
    k = EARTH_KM * np.sqrt(2 / np.maximum(1 + c, 1e-9))
    x = k * np.cos(lat) * np.sin(dl)
    y = k * (np.cos(lat0) * np.sin(lat) - np.sin(lat0) * np.cos(lat) * np.cos(dl))
    return np.column_stack([x, y])


def _unproject(xy: np.ndarray, centre: tuple[float, float]) -> np.ndarray:
    lon0, lat0 = map(math.radians, centre)
    x, y = xy[:, 0], xy[:, 1]
    rho = np.maximum(np.hypot(x, y), 1e-9)
    c = 2 * np.arcsin(np.clip(rho / (2 * EARTH_KM), -1, 1))
    lat = np.arcsin(np.clip(np.cos(c) * np.sin(lat0) + y * np.sin(c) * np.cos(lat0) / rho, -1, 1))
    lon = lon0 + np.arctan2(x * np.sin(c), rho * np.cos(lat0) * np.cos(c) - y * np.sin(lat0) * np.sin(c))
    return np.column_stack([(np.degrees(lon) + 540) % 360 - 180, np.degrees(lat)])


def _centre(geom: BaseGeometry) -> tuple[float, float]:
    """Centre of the largest part, so distant territories do not pull the map aside."""
    p = max(shapely.get_parts(geom), key=lambda g: g.area * math.cos(math.radians(g.centroid.y)))
    return p.centroid.x, p.centroid.y


def _home_parts(geom: BaseGeometry) -> BaseGeometry:
    """The main land and what lies near it; France without French Guiana."""
    parts = sorted(shapely.get_parts(geom), key=lambda g: -g.area)
    kept, rest = parts[0], parts[1:]
    while True:
        x0, y0, x1, y1 = kept.bounds
        reach = max(600.0, 0.35 * math.hypot(x1 - x0, y1 - y0))
        near = [p for p in rest if p.distance(kept) <= reach]
        if not near:
            return kept
        rest = [p for p in rest if p.distance(kept) > reach]
        kept = shapely.union_all([kept, *near])


MIN_FILL = 0.15


def _scattered(geom: BaseGeometry) -> bool:
    """Islands with so much sea between them that on the screen they would be dots."""
    return geom.area < MIN_FILL * geom.convex_hull.area


def _thicken(geom: BaseGeometry, min_fill: float = MIN_FILL) -> BaseGeometry:
    """Scattered islands are enlarged until they fill a visible part of their outline."""
    hull = geom.convex_hull
    lo, hi = 0.0, math.sqrt(hull.area)
    for _ in range(30):
        mid = (lo + hi) / 2
        lo, hi = (lo, mid) if geom.buffer(mid, quad_segs=4).area >= min_fill * hull.area else (mid, hi)
    return geom.buffer(hi, quad_segs=4)


def _gather(geom: BaseGeometry, widest: float = 0.6) -> tuple[list[BaseGeometry], np.ndarray]:
    """Draws scattered islands together: no strait stays wider than `widest` sides of a square as large as the main island.

    Directions between neighbours are kept. Returns the islands and how far each of them was moved, [n, 2].
    """
    parts = list(shapely.get_parts(geom))
    limit = widest * math.sqrt(max(p.area for p in parts))
    moved = np.zeros((len(parts), 2))
    first = max(range(len(parts)), key=lambda n: parts[n].area)
    placed, waiting = [first], set(range(len(parts))) - {first}
    out = {first: parts[first]}
    while waiting:
        # The nearest island on the real map goes next and keeps to the one it is nearest to.
        gap, n, to = min((parts[n].distance(parts[p]), n, p) for n in waiting for p in placed)
        a, b = shapely.shortest_line(parts[n], parts[to]).coords
        way = np.subtract(b, a) / max(gap, 1e-9)
        step = max(0.0, gap - limit)
        near = min(gap, limit)
        while step > 0:  # not onto an island that has been moved here before
            shift = moved[to] + way * step
            there = shapely.transform(parts[n], lambda c: c + shift)
            if all(there.distance(o) >= 0.5 * near for o in out.values()):
                break
            step = step - 0.05 * gap
        moved[n] = moved[to] + way * max(0.0, step)
        out[n] = shapely.transform(parts[n], lambda c: c + moved[n])
        placed.append(n)
        waiting.remove(n)
    return [out[n] for n in range(len(parts))], moved


def _hex_grid(geom: BaseGeometry, step: float) -> np.ndarray:
    x0, y0, x1, y1 = geom.bounds
    row = step * math.sqrt(3) / 2
    ys = np.arange(y0 + row / 2, y1 + row, row)
    xs = np.arange(x0 - step, x1 + step, step)
    gx, gy = np.meshgrid(xs, ys)
    gx = gx + (np.arange(len(ys)) % 2)[:, None] * step / 2
    pts = np.column_stack([gx.ravel(), gy.ravel()])
    return pts[shapely.contains_xy(geom, pts[:, 0], pts[:, 1])]


def slots(geom: BaseGeometry, n: int = 1000) -> Slots:
    centre = _centre(geom)
    flat = shapely.transform(geom, lambda c: _project(c, centre))
    flat = _home_parts(shapely.union_all(shapely.get_parts(shapely.make_valid(flat))).buffer(0.01))
    parts, moved = [flat], np.zeros((1, 2))
    if _scattered(flat):
        parts, moved = _gather(_thicken(flat))
        flat = shapely.union_all(parts)
    shapely.prepare(flat)
    hi = 1.3 * math.sqrt(flat.area / n)
    lo = hi / 3
    for _ in range(24):  # the widest spacing that still leaves room for n places
        mid = (lo + hi) / 2
        lo, hi = (mid, hi) if len(_hex_grid(flat, mid)) >= n else (lo, mid)
    pts = _hex_grid(flat, lo)
    edge = shapely.distance(flat.boundary, shapely.points(pts))
    pts = pts[np.sort(np.argsort(-edge, kind="stable")[:n])]
    whose = np.zeros(n, int)
    for k, p in enumerate(parts if len(parts) > 1 else ()):
        whose[shapely.contains_xy(p, pts[:, 0], pts[:, 1])] = k
    ll = _unproject(pts - moved[whose], centre)
    order = np.argsort(hilbert(ll), kind="stable")
    pts, ll = pts[order], ll[order]
    mid_xy = (pts.min(0) + pts.max(0)) / 2
    half = float(np.ptp(pts, axis=0).max() / 2)
    here = _unproject((mid_xy - moved.mean(0))[None], centre)[0]
    return Slots((pts - mid_xy) / half, ll, lo / half, half, (float(here[0]), float(here[1])))


HEX_KM = {3: 100.0, 4: 40.0}  # circumradius that a size byte of 255 stands for


def hexagons(cells: Sequence[Cell], res: int) -> np.ndarray:
    """[n, 2] bytes: direction of the first corner (0..256 = 0..60 degrees, counter-clockwise from east), circumradius."""
    out = np.zeros((len(cells), 2), np.uint8)
    for n, c in enumerate(cells):
        corners = np.array(h3.cell_to_boundary(h3.latlng_to_cell(c.lat, c.lon, res)))
        z = Frame(c.lon, c.lat).flat(corners[:, ::-1]) @ (1, 1j)
        # Averaged over the corners as a sixth harmonic, so that no single corner decides.
        turn = np.angle(np.sum((z / np.abs(z)) ** 6)) / (2 * math.pi) % 1
        out[n] = int(turn * 256) % 256, min(255, round(float(np.abs(z).mean()) / HEX_KM[res] * 255))
    return out
