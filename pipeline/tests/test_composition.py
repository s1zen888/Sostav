import numpy as np
import pytest

from pipeline.composition import allocate, composition, country_index, years
from pipeline.groups import GROUPS

G = {g.id: n for n, g in enumerate(GROUPS)}


def test_exact_sum():
    assert sum(allocate([1, 1, 1], 1000)) == 1000


def test_largest_remainder():
    assert allocate([50, 30, 20], 10) == [5, 3, 2]
    assert allocate([6, 3, 1], 4) == [3, 1, 0]  # quotas 2.4, 1.2, 0.4: the tie goes to the first


def test_tie_prefers_first():
    assert allocate([1, 1], 1) == [1, 0]


def test_no_exports_is_empty():
    assert allocate([0, 0, 0], 1000) == [0, 0, 0]


def test_one_good_takes_everything():
    assert allocate([0, 7.5, 0], 1000) == [0, 1000, 0]


@pytest.fixture(scope="module")
def comp(flows_file):
    return composition(flows_file)


def test_shape(comp, flows_file):
    assert comp.shape == (2, len(years(flows_file)), len(country_index(flows_file)), 22)


def test_world_sells_what_it_buys(comp):
    assert np.allclose(comp[0].sum((1, 2)), comp[1].sum((1, 2)), rtol=1e-6)


def test_no_nan(comp):
    assert np.isfinite(comp).all()


def test_values_are_millions_in_the_right_place(comp, flows_file):
    idx = country_index(flows_file)
    y = years(flows_file).index(1996)
    assert comp[0, y, idx.index(682), G["oil"]] == pytest.approx(9.100125)
    assert comp[1, y, idx.index(156), G["oil"]] == pytest.approx(9.000125)
    assert comp[0, y, idx.index(682), G["coal"]] == pytest.approx(0.003)


def test_country_order_is_ascending(flows_file):
    assert country_index(flows_file) == [156, 490, 643, 682, 842, 860]
