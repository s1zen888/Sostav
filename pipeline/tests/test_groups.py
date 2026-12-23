import pytest

from pipeline.groups import GROUPS, group_of


@pytest.mark.parametrize(
    "hs,gid",
    [
        ("520100", "cotton"), ("270900", "oil"), ("271121", "gas"), ("270112", "coal"),
        ("260300", "copper"), ("740311", "copper"), ("260111", "steel"), ("710812", "gold"),
        ("100190", "grain"), ("010121", "meat"), ("847130", "electronics"), ("841112", "machines"),
        ("271600", "other"), ("870323", "transport"), ("251010", "chemicals"), ("252329", "other"),
    ],
)
def test_known_codes(hs, gid):
    assert GROUPS[group_of(hs)].id == gid


def test_there_are_22_unique_groups():
    assert len({g.id for g in GROUPS}) == len(GROUPS) == 22


def test_every_chapter_has_a_group():
    for ch in range(1, 100):
        if ch != 77:  # chapter 77 is reserved in the Harmonized System
            assert 0 <= group_of(f"{ch:02d}9999") < 22


@pytest.mark.parametrize("bad", ["10121", "", "abcdef", "2709"])
def test_rejects_malformed(bad):
    with pytest.raises(ValueError):
        group_of(bad)
