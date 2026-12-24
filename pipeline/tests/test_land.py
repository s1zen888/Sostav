import gzip
from collections import defaultdict

import h3
import numpy as np
import pytest
import shapely
from shapely.geometry import Polygon

from pipeline.geo import IS_ICE, antarctica, land_cells, records, tiny
from pipeline.land import BORDER, COAST, DISPUTED_BORDER, DRAWN, SYMBOL_KM, UNIT_KM, cut, regions, write_land
from pipeline.sphere import EARTH_KM, Frame

RES = 3


@pytest.fixture(scope="module")
def cells():
    return land_cells(RES)


@pytest.fixture(scope="module")
def land(cells):
    return cut(RES, cells)


def km2(iso, cells, land):
    """Area that is drawn for a country: whole hexagons and pieces."""
    whole = sum(h3.cell_area(h3.latlng_to_cell(c.lat, c.lon, RES)) for n, c in enumerate(cells) if c.iso3 == iso and n not in land.seats)
    return whole + sum(Polygon(r.xy).area for r in land.rings if cells[r.cell].iso3 == iso)


def true_km2(geom):
    total = 0.0
    for p in shapely.get_parts(shapely.segmentize(geom, 0.5)):
        for ring, sign in [(p.exterior, 1), *((hole, -1) for hole in p.interiors)]:
            x, y = np.radians(shapely.get_coordinates(ring)).T
            total += sign * abs(np.sum(np.diff(x) * (np.sin(y[1:]) + np.sin(y[:-1])) / 2)) * EARTH_KM**2
    return total


@pytest.mark.parametrize("iso", ["ITA", "JPN", "IDN", "BRA", "FJI", "RUS", "CHL", "NOR"])
def test_a_country_is_as_large_as_its_outline(iso, cells, land):
    assert km2(iso, cells, land) == pytest.approx(true_km2(records()[iso].geometry), rel=0.035)


def line(kind):
    return np.isin(kind, (COAST, BORDER, DISPUTED_BORDER))


def test_a_border_is_drawn_from_one_side_only(land):
    drawn, left = 0.0, 0.0
    for r in land.rings:
        length = np.linalg.norm(np.roll(r.xy, -1, axis=0) - r.xy, axis=1)
        drawn += length[(r.kind == BORDER) | (r.kind == DISPUTED_BORDER)].sum()
        left += length[r.kind == DRAWN].sum()
        assert ((r.other >= 0) == ((r.kind == BORDER) | (r.kind == DISPUTED_BORDER))).all()
    assert drawn == pytest.approx(left, rel=0.01)
    assert drawn > 200_000


def test_both_sides_of_a_border_are_different_countries(cells, land):
    who = lambda n: cells[n].iso3 or "~"
    pairs = {frozenset((who(r.cell), who(int(o)))) for r in land.rings for o in r.other[r.kind == BORDER]}
    assert all(len(p) == 2 for p in pairs)
    assert {frozenset(p) for p in [("FRA", "DEU"), ("USA", "CAN"), ("IND", "BGD"), ("BRA", "ARG")]} <= pairs


def test_no_line_along_the_edge_of_the_map(cells, land):
    """Chukotka and Fiji lie on both sides of 180°; a straight line there would cut them in two."""
    for r in land.rings:
        c = cells[r.cell]
        if abs(c.lon) < 178.5 or c.lat < -86:
            continue
        ll = Frame(c.lon, c.lat).lonlat(r.xy)
        on = np.abs(np.abs(ll[:, 0]) - 180) < 0.01
        length = np.linalg.norm(np.roll(r.xy, -1, axis=0) - r.xy, axis=1)
        assert length[on & np.roll(on, -1) & line(r.kind)].max(initial=0) < 1, c


def test_antarctica_has_no_hole_at_the_pole(cells, land):
    ice = [n for n, c in enumerate(cells) if c.status == IS_ICE]
    ids = {h3.latlng_to_cell(cells[n].lat, cells[n].lon, RES) for n in ice}
    assert h3.latlng_to_cell(-90, 0, RES) in ids
    assert not [r for r in land.rings if cells[r.cell].lat < -86 and line(r.kind).any()]


def test_tiny_countries_can_be_found(cells, land):
    assert {"SGP", "MDV", "VAT", "MCO", "LIE", "MLT"} <= set(tiny(RES))
    area = defaultdict(float)
    for r in land.rings:
        area[cells[r.cell].iso3] += Polygon(r.xy).area
    hexagon = 1.5 * 3**0.5 * SYMBOL_KM[RES] ** 2
    for iso in ("SGP", "MDV", "MLT", "NRU", "TUV"):
        assert area[iso] == pytest.approx(hexagon, rel=0.05)


def test_goods_stand_inside_their_piece(cells, land):
    mine = defaultdict(list)
    for r in land.rings:
        mine[r.cell].append(Polygon(r.xy))
    for n, (x, y, size) in land.seats.items():
        if cells[n].iso3 is None:
            continue
        assert 0.3 < size <= 1
        assert min(p.distance(shapely.Point(x, y)) for p in mine[n]) < 0.5, cells[n]


def test_regions_do_not_overlap(cells):
    parts = [g for g in regions(RES, cells).values() if not g.is_empty]
    assert shapely.coverage_is_valid(parts)
    assert antarctica().bounds[3] > -65


def test_the_file_gives_back_the_same_outlines(tmp_path, cells, land):
    write_land(tmp_path / "land.bin", land, RES)
    raw = gzip.decompress((tmp_path / "land.bin").read_bytes())
    rings, corners, others, seats = np.frombuffer(raw, "<u4", 4)
    assert len(raw) == 16 + others * 4 + rings * 8 + seats * 6 + (corners - rings) * 2 + corners + seats
    at = 16 + others * 4
    cell = np.cumsum(np.frombuffer(raw, "<u2", rings, at).astype(int))
    assert set(cell) <= {r.cell for r in land.rings}
    start = np.frombuffer(raw, "<i2", rings * 2, at + rings * 4).reshape(2, -1).T * UNIT_KM[RES]
    first = next(r for r in land.rings if r.cell == cell[0])
    assert np.linalg.norm(first.xy - start[0], axis=1).min() < UNIT_KM[RES]
