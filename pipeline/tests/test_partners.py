import json

import numpy as np
import pytest

from pipeline.build import ROOT, read_comp
from pipeline.composition import country_index
from pipeline.groups import GROUPS
from pipeline.partners import ENDED, NOBODY, SHARED, layer_order, partners

G = {g.id: n for n, g in enumerate(GROUPS)}
SELLS, BUYS, Y1995, Y1996 = 0, 1, 0, 1


@pytest.fixture(scope="module")
def table(flows_file):
    return partners(flows_file)


@pytest.fixture(scope="module")
def row(flows_file):
    return country_index(flows_file).index


def test_partners_are_largest_first(table, row):
    # In 1996 Sudan (682) sold 9000.125 to China (156) and 103 to the USA (842), thousands of dollars.
    sudan = table[SELLS, Y1996, row(682)]
    assert sudan["who"].tolist() == [row(156), row(842)] + [NOBODY] * 10
    assert sudan["share"][:2] == pytest.approx([9000.125 / 9103.125, 103 / 9103.125])
    assert not sudan["share"][2:].any()
    # The other end of the same flow: the USA buys 3000 from Taiwan (490) and 103 from Sudan.
    usa = table[BUYS, Y1996, row(842)]
    assert usa["who"][:3].tolist() == [row(490), row(682), NOBODY]
    assert usa["share"][:2] == pytest.approx([3000 / 3103, 103 / 3103])


def test_partner_mix_sums_to_255(table, row):
    known = table[table["who"] != NOBODY]
    assert len(known) and (known["mix"].sum(1, dtype=int) == 255).all()
    usa = table[SELLS, Y1996, row(682)][1]["mix"]
    assert usa[G["oil"]] == 248 and usa[G["coal"]] == 7  # 100 : 3 of 255 is 247.57 : 7.43


def test_nobody_has_an_empty_mix(table):
    assert not table[table["who"] == NOBODY]["mix"].any()


def test_order_is_a_permutation():
    comp = np.zeros((2, 2, 1, 22))
    comp[0, 0, 0, [3, 7]] = 90, 10  # shares 0.9 and 0.1
    comp[0, 1, 0, [3, 7]] = 0, 5000  # 0 and 1: on average 7 is larger, though 3 led the first year
    order = layer_order(comp)
    assert order.shape == (2, 1, 22) and order.dtype == np.uint8
    assert order[0, 0, :2].tolist() == [7, 3]
    assert sorted(order[0, 0].tolist()) == list(range(22)) == order[1, 0].tolist()


def test_a_year_without_trade_does_not_change_the_order():
    comp = np.zeros((2, 3, 1, 22))
    comp[0, 0, 0, [3, 7]] = 60, 40
    assert layer_order(comp)[0, 0, :2].tolist() == [3, 7]


@pytest.fixture(scope="module")
def site():
    data = ROOT / "web" / "public" / "data"
    meta = json.loads((data / "meta.json").read_text(encoding="utf-8"))
    return data, meta, read_comp(data, meta)


def test_every_merged_code_is_explained(site):
    _, meta, comp = site
    total = comp.sum((0, 3))
    ended = {meta["countries"][n]["code"] for n in range(meta["traders"]) if total[-1, n] == 0 and total[:, n].any()}
    assert ended == set(SHARED) | ENDED


def test_every_name_is_russian(site):
    _, meta, _ = site
    assert [c["ru"] for c in meta["countries"] if c["ru"].isascii()] == []


def test_shared_rows_are_used_only_until_the_split(site):
    _, meta, comp = site
    by = {c["iso3"]: (n, c) for n, c in enumerate(meta["countries"]) if "slot" in c}
    n, belgium = by["BEL"]
    shared = belgium["shared"]
    assert (meta["countries"][shared["code_row"]]["code"], shared["until"], shared["with"]) == (58, 1998, ["BEL", "LUX"])
    years = meta["years"]
    for iso, c in by.items():
        if "shared" in c[1]:
            last = years.index(c[1]["shared"]["until"])
            assert comp[:, : last + 1, c[0]].sum() == 0, iso
            assert comp[0, last, c[1]["shared"]["code_row"]].sum() > 0, iso


def test_partner_files_follow_the_shared_row(site):
    from pipeline.partners import RECORD

    data, meta, _ = site
    files = {f.stem for f in (data / "partners").iterdir()}
    assert files == {c["iso3"] for c in meta["countries"] if "slot" in c}
    belgium = np.fromfile(data / "partners" / "BEL.bin", RECORD).reshape(2, 30, 12)
    luxembourg = np.fromfile(data / "partners" / "LUX.bin", RECORD).reshape(2, 30, 12)
    assert (belgium[:, :4] == luxembourg[:, :4]).all() and (belgium[:, 0, 0]["share"] > 0).all()
    assert (belgium[0, 4]["who"] != luxembourg[0, 4]["who"]).any()


def test_order_and_population_files(site):
    data, meta, _ = site
    order = np.fromfile(data / "order.bin", "u1").reshape(2, meta["traders"], 22)
    assert (np.sort(order, -1) == np.arange(22)).all()
    pop = np.fromfile(data / "pop.bin", "<f4").reshape(len(meta["countries"]), 30)
    uz = next(n for n, c in enumerate(meta["countries"]) if c["iso3"] == "UZB")
    assert 22e6 < pop[uz, 0] < 23.5e6 and 35e6 < pop[uz, -1] < 38e6
