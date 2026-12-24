import json

import numpy as np
import pytest

from pipeline.build import build, read_comp
from pipeline.geo import NO_COUNTRY, read_cells
from pipeline.tests.conftest import RAW

POP = {"UZB": {1995: 22e6, 1996: 36e6}, "TWN": {1996: 23e6}}


@pytest.fixture(scope="module")
def web(flows_file, tmp_path_factory):
    out = tmp_path_factory.mktemp("web")
    build(flows_file, RAW, POP, out, slot_countries=["UZB", "TWN"])
    return out


@pytest.fixture(scope="module")
def meta(web):
    return json.loads((web / "meta.json").read_text(encoding="utf-8"))


def by_iso(meta, iso):
    return next((n, c) for n, c in enumerate(meta["countries"]) if c["iso3"] == iso)


def test_names_and_population(meta):
    _, uz = by_iso(meta, "UZB")
    assert (uz["ru"], uz["en"], uz["pop"], uz["status"]) == ("Узбекистан", "Uzbekistan", 36e6, 0)


def test_asia_nes_is_shown_as_taiwan(meta):
    n, tw = by_iso(meta, "TWN")
    assert tw["code"] == 490 and tw["ru"] == "Тайвань"


def test_country_without_trade_is_marked(meta):
    assert by_iso(meta, "DEU")[1]["status"] == 1


def test_seller_only_in_an_early_year_has_no_current_data(meta):
    assert by_iso(meta, "UZB")[1]["status"] == 0
    assert by_iso(meta, "RUS")[1]["status"] == 1  # only bought, in 1995


def test_comp_file_layout(web, meta):
    comp = read_comp(web, meta)
    assert len(list((web / "comp").iterdir())) == 2 * len(meta["years"])
    n, _ = by_iso(meta, "TWN")
    electronics = [g["id"] for g in meta["groups"]].index("electronics")
    assert comp[0, 0, n, electronics] == pytest.approx(2.2)


def test_cells_point_at_the_same_countries(web, meta):
    cells = read_cells(web / "cells-3.bin")
    n, _ = by_iso(meta, "UZB")
    assert (n, 0) in {(c, s) for _, _, c, s in cells}
    with_data = {k for k, c in enumerate(meta["countries"]) if c["status"] == 0}
    assert {c for _, _, c, s in cells if s == 0} == with_data
    assert {c for _, _, c, s in cells if s == 2} == {NO_COUNTRY}


def test_slot_files(web, meta):
    xy = np.fromfile(web / "slots" / "UZB.bin", "<i2").reshape(-1, 2) / 32767
    assert xy.shape == (1000, 2) and np.abs(xy).max() > 0.99
    slot = by_iso(meta, "UZB")[1]["slot"]
    assert slot["km"] == pytest.approx(709, abs=2) and 55 < slot["lon"] < 73


def test_population_by_year(web, meta):
    pop = np.fromfile(web / "pop.bin", "<f4").reshape(len(meta["countries"]), 2)
    assert pop[by_iso(meta, "UZB")[0]].tolist() == [22e6, 36e6]
    assert np.isnan(pop[by_iso(meta, "TWN")[0], 0]) and np.isnan(pop[by_iso(meta, "DEU")[0]]).all()
