import math
import numpy as np
import pytest

from pipeline.geo import IS_ICE, NO_COUNTRY, Cell, disputed, land_cells, read_cells, shape, slots, write_cells


@pytest.mark.parametrize("iso", ["UZB", "SGP", "MDV", "FJI", "RUS", "CHL", "USA", "NLD"])
def test_exactly_1000_slots(iso):
    s = slots(shape(iso)).xy
    assert s.shape == (1000, 2)
    assert np.isfinite(s).all()
    assert np.abs(s).max() == pytest.approx(1, abs=0.05)


def test_antimeridian_not_stretched():
    s = slots(shape("FJI")).xy
    assert np.ptp(s[:, 0]) / np.ptp(s[:, 1]) < 3


def nearest(xy):
    d = np.linalg.norm(xy[:, None] - xy[None], axis=-1)
    np.fill_diagonal(d, np.inf)
    return d.min(1)


@pytest.mark.parametrize("iso", ["UZB", "RUS"])
def test_slots_are_evenly_spaced(iso):
    s = slots(shape(iso))
    d = nearest(s.xy)
    assert d.min() > 0.98 * np.median(d)
    assert np.median(d) == pytest.approx(s.spacing, rel=0.02)


def test_north_is_up_and_east_is_right():
    s = slots(shape("CHL"))  # Chile is far longer north-south than east-west
    assert np.ptp(s.xy[:, 1]) > 3 * np.ptp(s.xy[:, 0])
    north = s.lonlat[s.xy[:, 1].argmax()][1]
    assert north > -20


@pytest.mark.parametrize("iso", ["MDV", "FSM", "WLF", "KIR", "MNP", "PYF"])
def test_scattered_islands_are_drawn_closer_together(iso):
    s = slots(shape(iso))
    assert s.spacing > 0.0145  # not finer than long Chile, whose items are still told apart


def test_places_moved_with_an_island_keep_their_place_on_the_globe():
    s = slots(shape("FSM"))
    assert np.ptp(s.lonlat[:, 0]) > 4  # Pohnpei and Kosrae really lie 550 km apart
    assert np.ptp(s.xy[:, 0]) * s.half_km < 450  # and are drawn closer


def test_far_territory_is_left_out():
    assert slots(shape("FRA")).half_km < 700  # without French Guiana


@pytest.fixture(scope="module")
def cells():
    return land_cells(3)


def test_antarctica_is_ice_and_belongs_to_nobody(cells):
    assert {(c.iso3, c.status) for c in cells if c.lat < -60} == {(None, IS_ICE)}
    assert min(c.lat for c in cells if c.status != IS_ICE) > -60


def test_every_shape_has_a_cell(cells):
    seen = {c.iso3 for c in cells}
    assert {"SGP", "MDV", "VAT", "MCO", "LIE", "UZB"} <= seen


def test_no_cell_twice(cells):
    assert len({(round(c.lat, 6), round(c.lon, 6)) for c in cells}) == len(cells)


def test_disputed_is_unassigned():
    assert "Crimea" in {n for n, _ in disputed()}
    by_place = {(round(c.lat), round(c.lon)): c for c in land_cells(4)}
    crimea = next(c for (la, lo), c in by_place.items() if la == 45 and lo == 34)
    assert crimea.iso3 is None and crimea.status == 2


def test_places_with_own_trade_data_are_not_disputed():
    assert not {"Taiwan", "Israel", "Belize"} & {n for n, _ in disputed()}


def test_round_trip(tmp_path):
    src = [Cell(41.3, 69.2, "UZB", 0), Cell(-33.4, -70.6, "CHL", 1), Cell(45.0, 34.1, None, 2)]
    write_cells(tmp_path / "c.bin", src, {"UZB": 7, "CHL": 300})
    got = read_cells(tmp_path / "c.bin")
    assert (tmp_path / "c.bin").stat().st_size == 18
    assert [(c, s) for _, _, c, s in got] == [(7, 0), (300, 1), (NO_COUNTRY, 2)]
    assert max(abs(g[0] - c.lat) + abs(g[1] - c.lon) for g, c in zip(got, src)) < 0.01


def test_hexagons_close_ranks():
    """A corner predicted from one cell's turn and size lands on a corner of the real cell."""
    import h3

    from pipeline.geo import HEX_KM, hexagons

    cells = land_cells(3)[::400]
    for c, (turn, size) in zip(cells, hexagons(cells, 3)):
        id_ = h3.latlng_to_cell(c.lat, c.lon, 3)
        if h3.is_pentagon(id_):
            continue
        a, d = math.radians(turn / 256 * 60), size / 255 * HEX_KM[3] / 6371
        lat = c.lat + math.degrees(d * math.sin(a))
        lon = c.lon + math.degrees(d * math.cos(a)) / math.cos(math.radians(c.lat))
        off = min(h3.great_circle_distance((lat, lon), v, unit="km") for v in h3.cell_to_boundary(id_))
        assert off < 0.16 * HEX_KM[3], (c, off)
