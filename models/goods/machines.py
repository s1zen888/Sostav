"""Machinery: two gears in mesh on their shafts, over a base plate."""

import math

from mathutils import Matrix

import bmesh

from models.kit import Model, Surface, box, lathe, loft, srgb

STEEL = Surface(srgb("#9aa5a3"), 1.0, 0.34)
DARK = Surface(srgb("#5e6a69"), 0.75, 0.5)
BRASS = Surface(srgb("#c39a4a"), 1.0, 0.33)
PLATE = Surface(srgb("#4c5f5e"), 0.2, 0.5)
BOLT = Surface(srgb("#b9bec0"), 1.0, 0.35)

MODULE = 0.0635  # pitch diameter / teeth
BIG, SMALL = 18, 11
R1, R2 = MODULE * BIG / 2, MODULE * SMALL / 2


def _outline(teeth: int, per: int) -> list[tuple[float, float]]:
    """Trapezoid teeth with a rounded crest: close enough to an involute at this size."""
    r = MODULE * teeth / 2
    top, foot = r + MODULE * 0.95, r - MODULE * 1.15
    steps = [(-0.5, foot), (-0.34, foot), (-0.25, r), (-0.135, top - 0.004), (-0.10, top), (0.10, top), (0.135, top - 0.004), (0.25, r), (0.34, foot)] if per == 9 else [(-0.36, foot), (-0.13, top), (0.13, top), (0.36, foot)]
    return [(d * math.cos(a), d * math.sin(a)) for k in range(teeth) for t, d in steps for a in (2 * math.pi * (k + t) / teeth,)]


def _gear(m: Model, teeth: int, hole: float, z: float, thick: float, at: Matrix, s: Surface, detail: int) -> None:
    line = _outline(teeth, 9 if detail == 0 else 4)
    n = len(line)
    foot = MODULE * teeth / 2 - MODULE * 1.15
    circle = lambda r, h: [(r * math.cos(math.atan2(y, x)), r * math.sin(math.atan2(y, x)), h) for x, y in line]
    shrink = lambda e, h: [(x * (1 - e / math.hypot(x, y)), y * (1 - e / math.hypot(x, y)), h) for x, y in line]
    rim, hub = foot * 0.84, hole + 0.085
    if detail == 0:
        c = 0.007
        half = [shrink(0, thick / 2 - c), shrink(c, thick / 2), circle(foot * 0.985, thick / 2), circle(rim, thick / 2), circle(rim - 0.012, thick / 2 - 0.012), circle(rim - 0.016, thick * 0.22), circle(hub + 0.02, thick * 0.22), circle(hub + 0.004, thick * 0.3),
                circle(hub, thick * 0.72), circle(hub - 0.008, thick * 0.76), circle(hole + 0.008, thick * 0.76), circle(hole, thick * 0.73)]
        rings = [[(x, y, -h) for x, y, h in r] for r in half[::-1][4:]] + half
        m.add(loft(rings, caps=False), s, at @ Matrix.Translation((0, 0, z)))
        holes = 6 if teeth > 12 else 0
        for k in range(holes):  # lightening holes are shown by dark discs with a bright rim
            a, d = 2 * math.pi * k / holes + 0.26, (rim + hub) / 2
            spot = at @ Matrix.Translation((d * math.cos(a), d * math.sin(a), z + thick * 0.22))
            w = (rim - hub) * 0.29
            m.add(lathe([(w + 0.012, -0.002), (w + 0.010, 0.007), (w, 0.007), (w - 0.004, -0.002)], 24), s, spot)
            m.add(lathe([(w, 0.0015), (0, 0.0015)], 24), Surface(srgb("#101414"), 0.0, 0.9), spot)
    else:
        m.add(loft([[(x, y, -thick / 2) for x, y in line], [(x, y, thick / 2) for x, y in line]]), s, at @ Matrix.Translation((0, 0, z)))
        m.add(lathe([(hub, thick / 2), (hub, thick * 0.76), (0, thick * 0.76)], 10), s, at @ Matrix.Translation((0, 0, z)))


def build(detail: int) -> Model:
    m = Model(sharp=32)
    if detail == 2:
        m.add(box((1.76, 1.12, 0.6), (0, 0, 0.3)), Surface(srgb("#85928f"), 0.6, 0.42))
        return m
    x1, x2 = -(R2 + 0.02) + 0.04, R1 + 0.02 + 0.04
    a1 = Matrix.Translation((x1 - 0.005, 0, 0)) @ Matrix.Rotation(0.0, 4, "Z")
    a2 = Matrix.Translation((x2 - 0.035, 0, 0)) @ Matrix.Rotation(math.pi + math.pi / SMALL, 4, "Z")
    bev = 0.018 if detail == 0 else 0
    m.add(box((1.66, 0.98, 0.10), (0.0, 0, 0.05), bev, 3), PLATE)
    z, t = 0.50, 0.26
    _gear(m, BIG, 0.10, z, t, a1, STEEL, detail)
    _gear(m, SMALL, 0.08, z, t * 1.12, a2, BRASS, detail)
    seg = 32 if detail == 0 else 8
    for at, r, h in ((a1, 0.10, 0.98), (a2, 0.08, 0.86)):
        if detail == 0:
            m.add(lathe([(r + 0.12, 0.10), (r + 0.12, 0.17), (r + 0.10, 0.19), (r + 0.055, 0.20), (r + 0.05, 0.28), (r, 0.285)], seg), DARK, at)
            m.add(lathe([(r, 0.2), (r, h - 0.02), (r - 0.015, h), (0.022, h), (0.012, h - 0.02), (0, h - 0.02)], seg), BOLT, at)
            m.add(box((0.05, 0.034, 0.12), (r + 0.004, 0, z + t * 0.72), 0.004), DARK, at)
        else:
            m.add(lathe([(r, 0.1), (r, h), (0, h)], seg), BOLT, at)
    if detail == 0:
        for sx in (-1, 1):
            for sy in (-1, 1):
                spot = Matrix.Translation((sx * 0.74, sy * 0.40, 0.10))
                m.add(lathe([(0.052, 0), (0.052, 0.008), (0.03, 0.009)], 20), BOLT, spot)
                m.add(lathe([(0.036, 0.008), (0.036, 0.036), (0.030, 0.042), (0, 0.042)], 6), BOLT, spot)
    return m
