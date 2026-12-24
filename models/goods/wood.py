"""Wood and paper: a pyramid of six logs with bark, pale ends and year rings."""

import math

from mathutils import Matrix, Vector
from mathutils.noise import fractal

from models.kit import Model, Surface, box, lathe, loft, srgb

R, L = 0.205, 1.50
BARK = Surface(srgb("#8a6545"), 0.0, 0.95)
PALE = Surface(srgb("#dcb27a"), 0.0, 0.8)
LATE = Surface(srgb("#b98348"), 0.0, 0.85)
HEART = Surface(srgb("#8d5a2c"), 0.0, 0.85)


def _log(m: Model, y: float, z: float, k: int, detail: int) -> None:
    n = 40 if detail == 0 else 10
    steps = 14 if detail == 0 else 1
    slide = (0.02, -0.025, 0.01, -0.01, 0.025, 0.0)[k]
    r0 = R * (0.985, 1.0, 0.97, 0.98, 1.0, 0.99)[k]
    at = Matrix.Translation((slide, y, z)) @ Matrix.Rotation(1.3 * k, 4, "X")

    def edge(x: float, a: float) -> float:
        if detail:
            return r0
        p = Vector((x * 2.2 + 9 * k, math.cos(a) * 1.6, math.sin(a) * 1.6))
        # bark splits along the trunk, so the grooves are stretched along x
        groove = abs(fractal(Vector((x * 1.8, math.cos(a) * 5 + k, math.sin(a) * 5)), 1.0, 2.0, 3))
        return r0 - 0.02 + 0.010 * fractal(p, 1.0, 2.0, 2) + 0.03 * min(0.6, groove)

    rows = [[(-L / 2 + L * i / steps, edge(-L / 2 + L * i / steps, 2 * math.pi * j / n) * math.cos(2 * math.pi * j / n), edge(-L / 2 + L * i / steps, 2 * math.pi * j / n) * math.sin(2 * math.pi * j / n)) for j in range(n)] for i in range(steps + 1)]
    m.add(loft(rows, caps=False), BARK, at)
    for s in (-1, 1):
        face = at @ Matrix.Translation((s * L / 2, 0, 0)) @ Matrix.Rotation(s * math.pi / 2, 4, "Y")
        if detail:
            m.add(lathe([(r0, 0.0), (0.0, 0.001)], n), PALE, face)
            continue
        rim = r0 - 0.012
        m.add(lathe([(rim + 0.008, -0.004), (rim - 0.012, 0.004)], n), HEART, face)
        rings = [rim - 0.012, 0.155, 0.145, 0.118, 0.110, 0.083, 0.076, 0.050, 0.044, 0.018]
        off = lambda a, r, z: (0.05 * r * math.sin(a + k) + 0.03 * r * math.sin(3 * a + 2 * k), 0.0)
        for q, (a, b) in enumerate(zip(rings, rings[1:])):
            m.add(lathe([(a, 0.004), (b, 0.004)], 26, off), PALE if q % 2 == 0 else LATE, face)
        m.add(lathe([(0.018, 0.004), (0.0, 0.004)], 26, off), HEART, face)


def build(detail: int) -> Model:
    m = Model(sharp=50 if detail < 2 else 38)
    if detail == 2:
        m.add(box((1.5, 1.2, 0.8), (0, 0, 0.4)), Surface(srgb("#a87c50"), 0.0, 0.8))
        return m
    d, k = 2 * R, 0
    for row, count in enumerate((3, 2, 1)):
        for i in range(count):
            _log(m, (i - (count - 1) / 2) * d, R + 0.004 + row * d * math.sqrt(3) / 2, k, detail)
            k += 1
    return m
