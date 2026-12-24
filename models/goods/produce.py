"""Fruit and vegetables: a slatted wooden crate of green apples."""

import math
import random

from mathutils import Matrix, Vector

from models.kit import Model, Surface, ball, box, srgb, tube

L, W, H = 1.62, 1.06, 0.56
WOOD = Surface(srgb("#c79a62"), 0.0, 0.8)
POST = Surface(srgb("#b08450"), 0.0, 0.85)
SHADE = Surface(srgb("#4d3a20"), 0.0, 0.95)
STEM = Surface(srgb("#4a3420"), 0.0, 0.8)
SKINS = [Surface(srgb(c), 0.0, 0.3) for c in ("#7da63a", "#8db445", "#6f9a33")]


def _apple(seg: int, rings: int, r: float):
    def shape(d: Vector) -> float:
        up = d.z
        dip = -0.42 * math.exp(-((1 - up) / 0.09)) - 0.22 * math.exp(-((1 + up) / 0.07))
        return dip + 0.05 * up + 0.015 * math.cos(5 * math.atan2(d.y, d.x)) * (1 - up) * 0.5
    return ball((r, r, r * 0.94), seg, rings, shape)


def build(detail: int) -> Model:
    m = Model(sharp=45)
    if detail == 2:
        m.add(box((1.6, 1.04, 0.62), (0, 0, 0.31)), SKINS[0])
        return m
    bev = 0.007 if detail == 0 else 0.0
    t = 0.035
    for k in range(3):
        z = 0.095 + k * 0.183
        for s in (-1, 1):
            m.add(box((L, t, 0.15), (0, s * (W / 2 - t / 2), z), bev), WOOD)
            m.add(box((t, W - 2 * t - 0.004, 0.15), (s * (L / 2 - t / 2), 0, z), bev), WOOD)
    for sx in (-1, 1):
        for sy in (-1, 1):
            m.add(box((0.07, 0.07, H + 0.03), (sx * (L / 2 - t - 0.036), sy * (W / 2 - t - 0.036), (H + 0.03) / 2), bev), POST)
            if detail == 0:
                for z in (0.095, 0.278, 0.461):
                    for dz in (-0.035, 0.035):  # nail heads
                        m.add(box((0.014, 0.004, 0.014), (sx * (L / 2 - t - 0.036), sy * (W / 2 + 0.001), z + dz), 0), Surface(srgb("#8d8f8f"), 1.0, 0.45))
    m.add(box((L - 0.05, W - 0.05, 0.34), (0, 0, 0.19)), SHADE)

    rnd = random.Random(11)
    r = 0.172
    seg, rings = (18, 13) if detail == 0 else (6, 3)
    rows = [[(-0.60 + 0.30 * i, -0.33 + 0.33 * j, 0.47) for i in range(5)] for j in range(3)]
    rows += [[(-0.45 + 0.30 * i, -0.165 + 0.33 * j, 0.70) for i in range(4)] for j in range(2)]
    for x, y, z in (p for row in rows for p in row):
        x, y, z = x + rnd.uniform(-0.012, 0.012), y + rnd.uniform(-0.012, 0.012), z + rnd.uniform(-0.02, 0.02)
        lean = Matrix.Rotation(rnd.uniform(0, 6.28), 4, "Z") @ Matrix.Rotation(rnd.uniform(-0.7, 0.7), 4, "X")
        at = Matrix.Translation((x, y, z)) @ lean
        size = r * rnd.uniform(0.94, 1.03)
        m.add(_apple(seg, rings, size), rnd.choice(SKINS), at)
        if detail == 0:
            m.add(tube([(0, 0, size * 0.52), (0.004, 0, size * 0.85), (0.02, 0.004, size * 1.14)], [0.009, 0.007, 0.010], 5), STEM, at)
    return m
