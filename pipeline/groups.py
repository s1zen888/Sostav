"""The 22 groups of goods and the mapping from Harmonized System codes to them.

A 4-digit heading, when listed, wins over its 2-digit chapter.
"""

import re
from typing import NamedTuple


class Group(NamedTuple):
    id: str
    ru: str
    en: str


def _chapters(*parts: int | range) -> list[str]:
    out: list[int] = []
    for p in parts:
        out.extend(p if isinstance(p, range) else [p])
    return [f"{c:02d}" for c in out]


def _to(first: int, last: int) -> range:
    return range(first, last + 1)


# (group, chapters, headings); the order is the group number used in every data file
_TABLE: tuple[tuple[Group, list[str], tuple[str, ...]], ...] = (
    (Group("cotton", "Хлопок и ткани", "Cotton and textiles"), _chapters(_to(50, 60), 63), ()),
    (Group("clothing", "Одежда и обувь", "Clothing and footwear"), _chapters(_to(41, 43), 61, 62, _to(64, 67)), ()),
    (Group("oil", "Нефть и топливо", "Oil and fuels"), _chapters(27), ()),
    (Group("gas", "Газ", "Gas"), [], ("2705", "2711")),
    (Group("coal", "Уголь", "Coal"), [], ("2701", "2702", "2703", "2704", "2706", "2707", "2708")),
    (Group("steel", "Руда и сталь", "Iron ore and steel"), _chapters(72, 73), ("2601", "2602", "2610")),
    (Group("copper", "Медь", "Copper"), _chapters(74), ("2603",)),
    (Group("metals", "Прочие металлы", "Other metals"), _chapters(26, 75, 76, _to(78, 83)), ()),
    (Group("gold", "Золото и драгоценности", "Gold and jewels"), _chapters(71), ("2616",)),
    (Group("grain", "Зерно", "Grain"), _chapters(_to(10, 12)), ()),
    (Group("produce", "Овощи и фрукты", "Fruit and vegetables"), _chapters(_to(6, 8)), ()),
    (Group("coffee", "Кофе, чай, какао", "Coffee, tea, cocoa"), _chapters(9, 18), ()),
    (Group("meat", "Мясо и рыба", "Meat and fish"), _chapters(_to(1, 5), 16), ()),
    (Group("food", "Прочая еда и напитки", "Other food and drinks"), _chapters(_to(13, 15), 17, _to(19, 24)), ()),
    (Group("wood", "Древесина и бумага", "Wood and paper"), _chapters(_to(44, 49)), ()),
    (Group("chemicals", "Химия и удобрения", "Chemicals and fertilisers"), _chapters(28, 29, _to(31, 38)), ("2503", "2510")),
    (Group("medicine", "Лекарства", "Medicines"), _chapters(30), ()),
    (Group("plastics", "Пластик и резина", "Plastics and rubber"), _chapters(39, 40), ()),
    (Group("machines", "Машины и оборудование", "Machinery"), _chapters(84, 90, 91), ()),
    (Group("electronics", "Электроника", "Electronics"), _chapters(85), ("8471", "8473")),
    (Group("transport", "Транспорт", "Vehicles"), _chapters(_to(86, 89)), ()),
    (Group("other", "Прочее", "Everything else"), _chapters(25, _to(68, 70), _to(92, 99)), ("2716",)),
)

GROUPS: tuple[Group, ...] = tuple(g for g, _, _ in _TABLE)
_BY_CHAPTER = {ch: n for n, (_, chapters, _) in enumerate(_TABLE) for ch in chapters}
_BY_HEADING = {hd: n for n, (_, _, headings) in enumerate(_TABLE) for hd in headings}
_HS6 = re.compile(r"[0-9]{6}")


def group_of(hs6: str) -> int:
    """Group number for a 6-digit HS code given as a string (leading zeros matter)."""
    if not _HS6.fullmatch(hs6):
        raise ValueError(f"not a 6-digit HS code: {hs6!r}")
    found = _BY_HEADING.get(hs6[:4], _BY_CHAPTER.get(hs6[:2]))
    if found is None:
        raise ValueError(f"HS chapter without a group: {hs6!r}")
    return found
