"""Oil: three 200-litre steel drums strapped together, two of them filled to the brim.

Real drum: 585 mm body, 610 mm over the hoops, 880 mm high. Here 880 mm = 1.2 units.
"""

import math

from mathutils import Matrix

from models.kit import Model, Surface, band, lathe, rod, srgb

H, R, HOOP = 1.2, 0.399, 0.416
SPREAD = 2 * (HOOP + 0.004) / math.sqrt(3)

PAINT = Surface(srgb("#17191b"), 0.0, 0.34)
WORN = Surface(srgb("#36383a"), 0.25, 0.5)  # a chipped lid seen from afar
STEEL = Surface(srgb("#8d8f8f"), 1.0, 0.42)
CRUDE = Surface(srgb("#0b0705"), 0.0, 0.045, liquid=1.0)
ZINC = Surface(srgb("#a9adad"), 1.0, 0.33)


def _wall(detail: int) -> list[tuple[float, float]]:
    if detail == 1:
        return [(R, 0.0), (R, 0.74), (HOOP, 0.79), (R, 0.84), (R, H - 0.03)]
    p = [(0.0, 0.03), (R - 0.03, 0.03), (R - 0.025, 0.004), (R - 0.012, 0.0), (R + 0.006, 0.0), (R + 0.013, 0.008),
         (R + 0.013, 0.026), (R + 0.002, 0.036), (R, 0.05)]
    for z in (0.405, 0.795):  # rolling hoops
        p += [(R, z - 0.034)] + [
            (R + (HOOP - R) * math.sin(math.pi * k / 6), z - 0.022 + 0.044 * k / 6) for k in range(1, 6)
        ] + [(R, z + 0.034)]
        if z < 0.5:
            for zz in (0.53, 0.6, 0.67):  # stiffening beads between the hoops
                p += [(R, zz - 0.016), (R - 0.006, zz), (R, zz + 0.016)]
    p += [(R, 0.95), (R - 0.005, 0.965), (R, 0.98), (R, H - 0.05), (R + 0.002, H - 0.036), (R + 0.013, H - 0.026),
          (R + 0.014, H - 0.008), (R + 0.006, H), (R - 0.010, H), (R - 0.018, H - 0.008), (R - 0.018, H - 0.05)]
    return p


def _dents(seed: float):
    def f(a: float, r: float, z: float) -> tuple[float, float]:
        if r < R - 0.03:
            return 0.0, 0.0
        mid = math.sin(math.pi * min(1, max(0, z / H)))
        return 0.0035 * mid * (math.sin(2 * a + seed) + 0.6 * math.sin(3 * a + seed * 2.3 + 5 * z)), 0.0
    return f


def _hull(seg: int) -> list[tuple[float, float]]:
    out = []
    for k in range(3):
        c = 2 * math.pi * k / 3  # towards the corners of the hexagon
        for i in range(seg + 1):
            a = c - math.pi / 3 + 2 * math.pi / 3 * i / seg
            out.append((SPREAD * math.cos(c) + R * math.cos(a), SPREAD * math.sin(c) + R * math.sin(a)))
    return out


def build(detail: int) -> Model:
    m = Model()
    if detail == 2:
        m.add(lathe([(0.86, 0.0), (0.86, 1.13), (0.0, 1.13)], 6), Surface(srgb("#121314"), 0.0, 0.16))
        return m
    seg = 49 if detail == 0 else 14
    for k in range(3):
        c = 2 * math.pi * k / 3  # towards the corners of the hexagon
        at = Matrix.Translation((SPREAD * math.cos(c), SPREAD * math.sin(c), 0)) @ Matrix.Rotation(1.7 * k, 4, "Z")
        m.add(lathe(_wall(detail), seg, _dents(k * 2.1) if detail == 0 else None), PAINT, at)
        inner = R - 0.018
        if detail == 1:
            m.add(lathe([(R, H - 0.03), (R + 0.014, H - 0.012), (inner, H), (inner, H - 0.04)], seg), STEEL, at)
        if k != 0:
            level = H - (0.022 if k == 1 else 0.034)
            rim = [(inner, level + 0.005), (inner - 0.008, level + 0.001), (inner - 0.03, level), (0.0, level)]
            m.add(lathe(rim if detail == 0 else [(inner, level), (0.0, level)], seg), CRUDE, at)
            continue
        z = H - 0.03
        if detail == 1:
            m.add(lathe([(inner, z), (0.0, z)], seg), WORN, at)
            continue
        lid = [(inner, z), (0.345, z), (0.337, z - 0.007), (0.329, z), (0.225, z), (0.218, z + 0.005), (0.196, z + 0.005), (0.15, z + 0.005), (0.0, z + 0.005)]
        m.add(lathe(lid, seg), PAINT, at)
        for r, x, y in ((0.058, 0.255, 0.0), (0.034, -0.262, 0.0)):  # two-inch and three-quarter-inch bungs
            seat = at @ Matrix.Translation((x, y, z - 0.002))
            m.add(lathe([(r * 1.32, 0.0), (r * 1.3, 0.010), (r * 1.14, 0.014), (r * 1.1, 0.007)], 24), STEEL, seat)
            m.add(lathe([(r * 1.08, 0.006), (r * 1.06, 0.018), (r, 0.021), (r * 0.62, 0.021), (r * 0.56, 0.008), (0.0, 0.008)], 24), ZINC, seat)
            m.add(rod((-r * 0.6, 0, 0.013), (r * 0.6, 0, 0.013), r * 0.13, 6), ZINC, seat)
    if detail == 0:
        for z in (0.29, 0.915):
            m.add(band([(x * 1.008, y * 1.008) for x, y in _hull(20)], z, 0.036, 0.005), STEEL)
    return m
