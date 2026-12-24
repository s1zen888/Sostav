import numpy as np
import pytest

from pipeline.build import ROOT, read_comp
from pipeline.composition import BUYS, SELLS, country_index
from pipeline.groups import GROUPS
from pipeline.whatif import code, read_slice, read_totals, slices, value

G = {g.id: n for n, g in enumerate(GROUPS)}
NAMES = {860: "UZB", 643: "RUS", 490: "TWN", 842: "USA", 682: "SAU", 156: "CHN"}


@pytest.fixture(scope="module")
def what(flows_file, tmp_path_factory):
    out = tmp_path_factory.mktemp("what")
    slices(flows_file, 1996, NAMES, out)
    return out


@pytest.fixture(scope="module")
def row(flows_file):
    return country_index(flows_file).index


def test_code_keeps_value_within_a_thousandth():
    v = np.geomspace(0.001, 1e9, 5000)
    assert np.abs(value(code(v)) / v - 1).max() < 0.0004
    assert code(np.zeros(2)).tolist() == [0, 0] and value(np.zeros(2, "<u2")).tolist() == [0, 0]
    assert code(np.array([0.001]))[0] >= 1


def test_totals_of_the_small_example(what, row):
    groups, totals = read_totals(what / "totals.bin", len(NAMES))
    # 0101, 2707, 2709, 5201, 8471
    assert groups.tolist() == [G["meat"], G["coal"], G["oil"], G["cotton"], G["electronics"]]
    assert totals[row(842)] == pytest.approx([0, 3, 100, 0, 3000], rel=4e-4)
    assert totals[row(860)] == pytest.approx([4, 0, 0, 0, 0], rel=4e-4)
    assert not totals[row(682)].any()  # it only sells


def test_slice_of_the_small_example(what, row):
    sold, _ = read_slice(what / "SAU.bin", len(NAMES), 5)
    assert sold[row(156)] == pytest.approx([0, 0, 9000.125, 0, 0], rel=4e-4)
    assert sold[row(842)] == pytest.approx([0, 3, 100, 0, 0], rel=4e-4)
    assert not np.delete(sold, [row(156), row(842)], 0).any()


def test_market_share(what, row):
    _, bought = read_slice(what / "USA.bin", len(NAMES), 5)
    assert bought[row(682)] == pytest.approx(103 / 9103.125)
    assert bought[row(490)] == 1
    assert bought[row(860)] == 0
    _, bought = read_slice(what / "TWN.bin", len(NAMES), 5)
    assert not bought.any()  # nobody sells to it


# ---- the files of the site


@pytest.fixture(scope="module")
def site():
    import json

    data = ROOT / "web" / "public" / "data"
    meta = json.loads((data / "meta.json").read_text(encoding="utf-8"))
    return data, meta, *read_totals(data / "what" / "totals.bin", meta["traders"])


def test_totals_match_composition(site):
    data, meta, groups, totals = site
    comp = read_comp(data, meta)[BUYS, -1]
    mine = np.stack([totals[:, groups == g].sum(1) for g in range(len(GROUPS))], 1) / 1000
    buyers = comp.sum(1) > 0
    assert buyers.sum() > 200
    assert mine[buyers].sum(1) == pytest.approx(comp[buyers].sum(1), rel=1e-3)
    big = comp > 0.01  # below ten thousand dollars a group is one or two flows, and only the code decides
    assert mine[big] == pytest.approx(comp[big], rel=1e-3)


def test_every_country_that_can_be_chosen_has_a_slice(site):
    data, meta, *_ = site
    assert {c["iso3"] for c in meta["countries"] if "slot" in c} == {f.stem for f in (data / "what").iterdir()} - {"totals"}


def test_slices_add_up_to_totals(site):
    data, meta, groups, totals = site
    total = np.zeros_like(totals)
    for f in (data / "what").iterdir():
        if f.stem != "totals":
            total += read_slice(f, meta["traders"], len(groups))[0]
    # A few islands sell something but have no land on the map, so they cannot be chosen and have no file.
    mapped = np.array(["slot" in c for c in meta["countries"][: meta["traders"]]])
    islands = read_comp(data, meta)[SELLS, -1, ~mapped].sum() * 1000
    assert 0 < islands < 1e-3 * totals.sum()
    assert totals.sum() - total.sum() == pytest.approx(islands, abs=2e-5 * totals.sum())
    assert (total <= totals * 1.001).all()
    close = total > 0.99 * totals
    assert close[totals > 1000].mean() > 0.99
