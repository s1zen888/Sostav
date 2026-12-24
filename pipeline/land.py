"""The true outlines of the countries, cut along the hexagons of the planet.

A hexagon that lies inside one country is drawn whole. Every other one is cut: each country gets the pieces of its own
land, and every edge of a piece knows what is behind it, so a coast and a border can be drawn differently and a border
only once.
"""

import gzip
import math
from collections import defaultdict
from collections.abc import Sequence
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
from typing import NamedTuple

import h3
import numpy as np
import shapely
from shapely.geometry import Polygon
from shapely.geometry.base import BaseGeometry

from pipeline.geo import IS_DISPUTED, Cell, antarctica, disputed, records, tiny
from pipeline.sphere import EARTH_KM, Frame, vector

GREY, ICE = "~", "ATA"
# What is behind an edge: more of the same cell, the sea, another country, another country that draws the line itself,
# another cell of the same country, disputed land.
INSIDE, COAST, BORDER, DRAWN, CELL, DISPUTED_BORDER = range(6)
UNIT_KM = {3: 0.5, 4: 0.25}
# Degrees within which an outline may be drawn with fewer corners.
TOLERANCE = {3: 0.05, 4: 0.008}
# A country smaller than a hexagon is drawn as a small hexagon of this radius, otherwise nobody would find it.
SYMBOL_KM = {3: 24.0, 4: 14.0}
# Bare ground between the goods and the edge of the country.
MARGIN_KM = {3: 6.0, 4: 3.2}
LEAST_SEAT = 0.34


class Ring(NamedTuple):
    cell: int
    xy: np.ndarray  # [n, 2] kilometres east and north of the centre of the cell, counter-clockwise
    kind: np.ndarray  # [n] what is behind the edge that starts at each corner
    other: np.ndarray  # [n] the cell behind a border that is drawn from this side, otherwise -1


class Land(NamedTuple):
    rings: list[Ring]
    # for every cell that is not whole: where its goods stand (km) and how large they are, 1 = as in a whole cell
    seats: dict[int, tuple[float, float, float]]


def _outline(cell: str) -> np.ndarray:
    return np.array(h3.cell_to_boundary(cell))[:, ::-1]


def _symbol(iso: str, km: float) -> BaseGeometry:
    p = records()[iso].geometry.representative_point()
    corners = np.array([[math.cos(k * math.pi / 3) * km, math.sin(k * math.pi / 3) * km] for k in range(6)])
    ll = Frame(p.x, p.y).lonlat(corners)
    ll[:, 0] = p.x + (ll[:, 0] - p.x + 180) % 360 - 180
    return Polygon(ll)


def _areal(geom: BaseGeometry) -> BaseGeometry:
    return shapely.union_all([p for p in shapely.get_parts(shapely.get_parts(geom)) if p.geom_type == "Polygon"])


def _unrolled(geom: BaseGeometry) -> BaseGeometry:
    """A country on both sides of the edge of the map in one piece; its longitudes then run beyond 180."""
    parts = shapely.get_parts(geom)
    x0, x1 = shapely.bounds(parts)[:, 0], shapely.bounds(parts)[:, 2]
    if x0.min() > -180 or x1.max() < 180:
        return geom

    def move(c: np.ndarray, east: bool) -> np.ndarray:
        x = c[:, 0] + 360 * east
        return np.column_stack([np.where(np.abs(x - 180) < 0.002, 180, x), c[:, 1]])  # the source misses the seam by up to 80 metres

    return shapely.union_all([shapely.make_valid(shapely.transform(p, lambda c, a=a: move(c, a < -150))) for p, a in zip(parts, x0)], grid_size=1e-6)


def _fitted(shapes: Sequence[BaseGeometry]) -> list[BaseGeometry]:
    """The same shapes with a corner wherever a corner of a neighbour touches them, so that nothing gapes between them."""
    lines = shapely.union_all(shapely.boundary(shapes), grid_size=1e-6)
    faces = shapely.get_parts(shapely.polygonize([lines]))
    face, shape = shapely.STRtree(shapes).query(shapely.point_on_surface(faces), predicate="within")
    face, once = np.unique(face, return_index=True)  # where two shapes overlap by a hair, one of them gets it
    shape = shape[once]
    return [_areal(shapely.coverage_union_all(faces[face[shape == n]])) for n in range(len(shapes))]


def regions(res: int, cells: Sequence[Cell]) -> dict[str, BaseGeometry]:
    """Land that is outlined as one: every country, the disputed land, Antarctica. They do not overlap."""
    grey = shapely.points([(c.lon, c.lat) for c in cells if c.status == IS_DISPUTED])
    all_grey = shapely.union_all([g for _, g in disputed()])
    parts = [p for p in shapely.get_parts(all_grey) if shapely.contains(p, grey).any()]
    # The two sources draw the same coast and the same border a few kilometres apart: the thin strips between belong to the disputed land.
    wide = shapely.buffer(shapely.union_all(parts), 0.12)
    small = tiny(res)
    symbols = {iso: _symbol(iso, SYMBOL_KM[res]) for iso in small}
    marks = shapely.union_all(list(symbols.values()))
    out: dict[str, BaseGeometry] = {}
    strips = []
    for iso, rec in records().items():
        if iso in symbols:
            continue
        g = rec.geometry
        if g.intersects(wide):
            rest = g.difference(shapely.union_all(parts))
            thin = [p for p in shapely.get_parts(_areal(rest.intersection(wide))) if p.buffer(-0.045).is_empty]
            thin = [p for p in thin if p.distance(shapely.union_all(parts)) < 1e-6]
            strips += thin
            g = rest.difference(shapely.union_all(thin)) if thin else rest
        out[iso] = _areal(shapely.set_precision(g.difference(marks), 1e-6))
    land = shapely.union_all([r.geometry for r in records().values()])
    out[GREY] = _areal(shapely.set_precision(shapely.union_all([*parts, *strips]).intersection(land.buffer(0.02)).difference(marks), 1e-6))
    done = shapely.Polygon()
    for iso, g in symbols.items():  # two symbols may touch, the first one stays whole
        out[iso] = _areal(shapely.set_precision(g.difference(done), 1e-6))
        done = done.union(g)
    names = [n for n, g in out.items() if not g.is_empty]
    # Neighbours are thinned out together, so they still share every border.
    thin = shapely.coverage_simplify(_fitted([_unrolled(out[n]) for n in names]), TOLERANCE[res])
    return dict(zip(names, thin)) | {ICE: antarctica()}


def _clip(geom: BaseGeometry, frame: Frame, reach: float) -> list[BaseGeometry]:
    """Parts of a shape within about `reach` degrees, flattened; both sides of the edge of the map."""
    wide = min(180.0, reach / max(0.02, math.cos(math.radians(min(89.0, abs(frame.lat) + reach)))))
    out = []
    for turn in (-360, 0, 360):
        x0, x1 = frame.lon - wide + turn, frame.lon + wide + turn
        near = shapely.clip_by_rect(geom, x0, frame.lat - reach, x1, frame.lat + reach)
        for p in shapely.get_parts(shapely.get_parts(near)):
            if p.geom_type == "Polygon" and not p.is_empty:
                out.append(shapely.make_valid(shapely.transform(p, frame.flat)))
    return out


def _border_cells(geom: BaseGeometry, res: int) -> set[str]:
    out = set()
    step = 0.05 if res == 4 else 0.12
    for p in shapely.get_parts(geom):
        for ring in (p.exterior, *p.interiors):
            c = shapely.get_coordinates(ring)
            for (x0, y0), (x1, y1) in zip(c[:-1], c[1:]):
                n = 1 + int(math.hypot((x1 - x0) * math.cos(math.radians((y0 + y1) / 2)), y1 - y0) / step)
                for k in range(n):
                    out.add(h3.latlng_to_cell(y0 + (y1 - y0) * k / n, x0 + (x1 - x0) * k / n, res))
    return out


def _cut(job: tuple[str, BaseGeometry, int, frozenset[str]]) -> list[tuple[str, str, BaseGeometry]]:
    """Pieces of one region in all hexagons that are not whole."""
    name, geom, res, foreign = job
    shapely.prepare(geom)
    edge = _border_cells(geom, res)
    # A neighbour that the outline only grazes would be left out by the steps above.
    edge |= {n for c in edge for n in h3.grid_disk(c, 1)}
    edge |= foreign
    reach = 0.42 if res == 4 else 1.1
    out = []
    for c in sorted(edge):  # the same files come out every time
        lat, lon = h3.cell_to_latlng(c)
        if lat < -86:  # the shape of Antarctica ends along the edge of the map, which on the ground is one point: all of it is land
            continue
        frame = Frame(lon, lat)
        near = _clip(geom, frame, reach)
        if not near:
            continue
        # Shapes are split where the map ends; a millimetre of overlap closes that seam.
        flat = shapely.union_all(near, grid_size=1e-4) if len(near) > 1 else near[0]
        piece = shapely.intersection(flat, Polygon(frame.flat(_outline(c))))
        for p in shapely.get_parts(shapely.get_parts(piece)):
            if p.geom_type == "Polygon" and p.area > 0.4:
                out.append((c, name, p))
    return out


def _without_holes(p: BaseGeometry) -> list[BaseGeometry]:
    if not p.interiors:
        return [p]
    x0, y0, x1, y1 = p.bounds
    x = p.interiors[0].centroid.x
    halves = [shapely.clip_by_rect(p, x0 - 1, y0 - 1, x, y1 + 1), shapely.clip_by_rect(p, x, y0 - 1, x1 + 1, y1 + 1)]
    return [q for h in halves for g in shapely.get_parts(shapely.get_parts(h)) if g.geom_type == "Polygon" and g.area > 1e-3 for q in _without_holes(g)]


def cut(res: int, cells: Sequence[Cell]) -> Land:
    ids = [h3.latlng_to_cell(c.lat, c.lon, res) for c in cells]
    index = {c: n for n, c in enumerate(ids)}
    owner = {i: c.iso3 or (GREY if c.status == IS_DISPUTED else ICE) for i, c in zip(ids, cells)}
    lands = regions(res, cells)
    mine: dict[str, set[str]] = defaultdict(set)
    for i, who in owner.items():
        mine[who].add(i)

    # Hexagons in the middle of a country that stand for a tiny one nearby are cut for the country around them too.
    small = [i for iso in tiny(res) for i in mine[iso]]
    around = frozenset(n for c in small for n in h3.grid_disk(c, 1))
    jobs = [(name, g, res, around) for name, g in sorted(lands.items(), key=lambda kv: -shapely.get_num_coordinates(kv[1]))]
    with ProcessPoolExecutor(max_workers=8) as pool:
        found = [piece for part in pool.map(_cut, jobs, chunksize=4) for piece in part]

    places = np.array([(c.lon, c.lat) for c in cells])
    vectors = vector(places)
    # The browser knows the centres only as precisely as they are written down.
    written = np.column_stack([np.round(places[:, 0] * 32767 / 180) * 180 / 32767, np.round(places[:, 1] * 32767 / 90) * 90 / 32767])
    of_region = {who: np.array(sorted(index[i] for i in hexes)) for who, hexes in mine.items()}

    by_hex: dict[str, list[tuple[str, BaseGeometry, int]]] = defaultdict(list)
    whole_area = {}
    for c, name, p in found:
        if c not in whole_area:
            lat, lon = h3.cell_to_latlng(c)
            whole_area[c] = Polygon(Frame(lon, lat).flat(_outline(c))).area
        if owner.get(c) == name:
            if p.area > whole_area[c] * 0.9999:
                continue
            cell = index[c]
        else:
            lat, lon = h3.cell_to_latlng(c)
            v = Frame(lon, lat).vector(np.array([p.representative_point().coords[0]]))[0]
            own = of_region[name]
            cell = int(own[np.argmax(vectors[own] @ v)])
        for q in _without_holes(p):
            by_hex[c].append((name, shapely.geometry.polygon.orient(q), cell))

    behind: dict[tuple[str, str], list[tuple[BaseGeometry, int]]] = defaultdict(list)
    for c, pieces in by_hex.items():
        for name, p, cell in pieces:
            behind[(c, name)].append((p, cell))

    rings: list[Ring] = []
    cut_cells: dict[int, list[BaseGeometry]] = defaultdict(list)
    for c, pieces in by_hex.items():
        lat, lon = h3.cell_to_latlng(c)
        frame = Frame(lon, lat)
        side = Polygon(frame.flat(_outline(c))).exterior
        shapely.prepare(side)
        for name, p, cell in pieces:
            xy = shapely.get_coordinates(p.exterior)[:-1]
            nxt = np.roll(xy, -1, axis=0)
            mid = (xy + nxt) / 2
            way = nxt - xy
            out = np.column_stack([way[:, 1], -way[:, 0]]) / np.maximum(np.linalg.norm(way, axis=1, keepdims=True), 1e-9)
            on_side = shapely.distance(shapely.points(mid), side) < 1e-3
            kind = np.full(len(xy), COAST)
            other = np.full(len(xy), -1)
            probe = shapely.points(mid + out * 0.06)
            seen = np.zeros(len(xy), bool)
            for name2, q, cell2 in pieces:
                if q is p:
                    continue
                hit = ~seen & ~on_side & (shapely.distance(probe, q) < 0.05)
                if not hit.any():
                    continue
                seen |= hit
                if name2 == name:
                    kind[hit] = INSIDE if cell2 == cell else CELL
                elif cell > cell2:
                    kind[hit] = DRAWN
                else:
                    kind[hit], other[hit] = DISPUTED_BORDER if GREY in (name, name2) else BORDER, cell2
            for k in np.flatnonzero(on_side):
                (lo, la), = frame.lonlat(mid[k : k + 1] + out[k : k + 1] * 0.06)
                there = h3.latlng_to_cell(la, lo, res)
                kind[k] = INSIDE
                if (there, name) in behind:
                    x = Frame(*h3.cell_to_latlng(there)[::-1])
                    at = shapely.points(x.flat(np.array([[lo, la]])))[0]
                    cell2 = min(behind[(there, name)], key=lambda qc: shapely.distance(qc[0], at))[1]
                    if cell != cell2:
                        kind[k] = CELL
                elif owner.get(there) == name:
                    kind[k] = CELL
            own = Frame(*written[cell]).of(frame.vector(xy))
            rings.append(Ring(cell, own, kind, other))
            if owner.get(c) == name and index[c] == cell:
                cut_cells[cell].append(Polygon(own))

    seats = {}
    for cell in {r.cell for r in rings}:
        c = ids[cell]
        if c not in by_hex:  # a whole hexagon that has only taken in a splinter from next door
            continue
        if cell not in cut_cells:  # the tiny country lies in the next hexagon
            cut_cells[cell] = [Polygon(r.xy) for r in rings if r.cell == cell]
        if owner[c] == ICE or owner[c] == GREY:
            seats[cell] = (0.0, 0.0, 1.0)
            continue
        p = max(cut_cells[cell], key=lambda g: g.area)
        circle = shapely.maximum_inscribed_circle(p if p.is_valid else p.buffer(0), 0.4)
        (x, y), rim = circle.coords
        room = math.hypot(rim[0] - x, rim[1] - y)
        lat, lon = h3.cell_to_latlng(c)
        full = shapely.distance(shapely.Point(0, 0), Polygon(Frame(lon, lat).flat(_outline(c))).exterior)
        seats[cell] = (x, y, min(1.0, max(LEAST_SEAT, (room - MARGIN_KM[res]) / (full - MARGIN_KM[res] / 2))))
    whole = [n for n, c in enumerate(ids) if n not in seats and c in by_hex and any(name == owner[c] and cell == n for name, _, cell in by_hex[c])]
    assert not whole, f"{len(whole)} cut cells without a seat"
    rings.sort(key=lambda r: r.cell)
    return Land(rings, seats)


def pack(raw: bytes) -> bytes:
    """The host sends these files as they are, so they are packed here and unpacked by the browser."""
    return gzip.compress(raw, 9, mtime=0)


def write_land(path: Path, land: Land, res: int) -> None:
    """Counts, then one array after another: numbers of a kind side by side are packed far better."""
    unit = UNIT_KM[res]
    heads, starts, steps, kinds, others = [], [], [], [], []
    for r in land.rings:
        q = np.rint(r.xy / unit).astype(int)
        corners, kind, other = [], [], []
        for k in range(len(q)):  # corners that fall together are one
            a, b = q[k], q[(k + 1) % len(q)]
            if (a == b).all():
                continue
            n = 1 + int(np.abs(b - a).max() // 127)
            for j in range(n):  # a step has to fit into one byte
                corners.append(np.rint(a + (b - a) * j / n).astype(int))
                kind.append(r.kind[k])
                other.append(r.other[k])
        if len(corners) < 3:
            continue
        c = np.array(corners)
        area = (c[:, 0] * np.roll(c[:, 1], -1) - np.roll(c[:, 0], -1) * c[:, 1]).sum()
        if area <= 0:
            continue
        heads.append((r.cell, len(c)))
        starts.append(c[0])
        steps.append(np.roll(c, -1, axis=0)[:-1] - c[:-1])
        kinds.append(kind)
        others += [o - r.cell for o in other if o >= 0]
    heads = np.array(heads)
    step = np.concatenate(steps)
    seats = sorted(land.seats.items())
    where = np.array([s for _, s in seats])
    assert np.abs(step).max() <= 127 and np.abs(np.array(starts)).max() < 32768 and np.diff(heads[:, 0], prepend=0).max() < 65536
    arrays = [
        np.array([len(heads), int(heads[:, 1].sum()), len(others), len(seats)], "<u4"),
        np.array(others, "<i4"),
        np.diff(heads[:, 0], prepend=0).astype("<u2"), heads[:, 1].astype("<u2"), np.array(starts).astype("<i2").T.ravel(),
        np.diff([n for n, _ in seats], prepend=0).astype("<u2"), np.rint(where[:, :2] / unit).astype("<i2").T.ravel(),
        step.astype("i1").T.ravel(), np.concatenate(kinds).astype("u1"), np.rint(where[:, 2] * 255).astype("u1"),
    ]
    path.write_bytes(pack(b"".join(a.tobytes() for a in arrays)))


DEPTHS = (1024, 512)
DEEP_KM = 900.0


def write_depths(path: Path) -> None:
    """How far every place on the sea is from land, one byte each, from west to east and from south to north; 0 = land, 255 = `DEEP_KM` or more.

    The byte grows with the root of the distance, so the shallows get most of the steps.
    """
    wide, tall = DEPTHS
    lon, lat = np.meshgrid((np.arange(wide) + 0.5) / wide * 360 - 180, (np.arange(tall) + 0.5) / tall * 180 - 90)
    here = np.column_stack([lon.ravel(), lat.ravel()])
    land = shapely.union_all([*(r.geometry for r in records().values()), antarctica()])
    shapely.prepare(land)
    dry = shapely.contains_xy(land, here[:, 0], here[:, 1])
    coast = shapely.get_coordinates(shapely.segmentize(land, 0.3))
    shore = vector(np.unique(np.round(coast / 0.2) * 0.2, axis=0)).astype("f4")
    place = vector(here).astype("f4")
    near = np.full(len(place), -1.0, "f4")
    for k in range(0, len(place), 8192):
        near[k : k + 8192] = (place[k : k + 8192] @ shore.T).max(1)
    km = np.where(dry, 0, np.arccos(np.clip(near, -1, 1)) * EARTH_KM)
    path.write_bytes(pack((np.rint(np.sqrt(np.minimum(1, km / DEEP_KM)) * 63).astype("u1") * 4).tobytes()))
