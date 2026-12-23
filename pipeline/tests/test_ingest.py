import csv

import duckdb
import pytest

from pipeline.groups import GROUPS
from pipeline.ingest import countries, ingest
from pipeline.tests.conftest import RAW


@pytest.fixture
def flows(flows_file):
    con = duckdb.connect()
    con.execute(f"create view flows as select * from read_parquet('{flows_file.as_posix()}')")
    return con


def test_leading_zero_survives(flows):
    assert ("0101",) in flows.query("select distinct hs4 from flows").fetchall()


def test_leading_zero_lands_in_the_right_group(flows):
    meat = [g.id for g in GROUPS].index("meat")
    assert flows.query("select distinct grp from flows where hs4='0101'").fetchall() == [(meat,)]


def test_totals_preserved(flows):
    raw = sum(float(r["v"]) for f in RAW.glob("BACI_*.csv") for r in csv.DictReader(f.open()))
    assert flows.execute("select sum(v) from flows").fetchone()[0] == pytest.approx(raw)


def test_same_heading_is_summed(flows):
    got = flows.query("select v from flows where i=682 and j=842 and hs4='2707'").fetchall()
    assert got == [(3.0,)]  # 270720 + 270730


def test_code_490_is_kept(flows):
    assert flows.execute("select count(*) from flows where i=490").fetchone()[0] > 0


def test_both_years_present(flows):
    assert flows.query("select distinct year from flows order by 1").fetchall() == [(1995,), (1996,)]


def test_country_names():
    assert countries(RAW)[860] == ("UZB", "Uzbekistan")
    assert countries(RAW)[490] == ("S19", "Other Asia, nes")


def test_missing_data_is_an_error(tmp_path):
    with pytest.raises(FileNotFoundError):
        ingest(tmp_path, tmp_path / "x.parquet")
