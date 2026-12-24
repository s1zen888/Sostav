"""Grain: an open burlap sack with a rolled edge, heaped with wheat, three ears stuck in the top."""

import math
import random

from mathutils import Matrix, Vector
from mathutils.noise import noise

from models.kit import Model, Surface, ball, lathe, srgb, tube

SACK = Surface(srgb("#b08d5c"), 0.0, 0.95)
ROLL = Surface(srgb("#c3a271"), 0.0, 0.95)
WHEAT = Surface(srgb("#d9a441"), 0.0, 0.62)
DEEP = Surface(srgb("#a8752a"), 0.0, 0.8)
PALE = Surface(srgb("#e6bc62"), 0.0, 0.55)


def _folds(a: float, r: float, z: float) -> tuple[float, float]:
    low = max(0.0, 1 - z / 0.8)
    d = 0.022 * math.sin(5 * a + 3 * z) + 0.016 * math.sin(9 * a - 7 * z) * (1 - low) + 0.022 * noise(Vector((3 * math.cos(a), 3 * math.sin(a), z * 4)))
    return d, 0.012 * math.sin(3 * a + 1) * (1 if z > 0.6 else 0)


def _dome(r: float) -> float:
    return 0.66 + 0.30 * (1 - (r / 0.62) ** 1.7)


def build(detail: int) -> Model:
    m = Model(sharp=70 if detail < 2 else 38)
    if detail == 2:
        m.add(lathe([(0.86, 0.0), (0.8, 0.56), (0.0, 0.84)], 6), WHEAT)
        return m
    seg = 56 if detail == 0 else 16
    wall = [(0.0, 0.02), (0.60, 0.0), (0.74, 0.03), (0.83, 0.14), (0.86, 0.30), (0.80, 0.42), (0.70, 0.52), (0.655, 0.57)]
    roll = [(0.655, 0.57), (0.72, 0.545), (0.79, 0.57), (0.815, 0.625), (0.80, 0.69), (0.75, 0.725), (0.68, 0.715), (0.62, 0.65)]
    if detail:
        wall, roll = [wall[1], wall[3], wall[5], wall[7]], [roll[0], roll[3], roll[5], roll[7]]
    fold = _folds if detail == 0 else None
    m.add(lathe(wall, seg, fold), SACK)
    m.add(lathe(roll, seg, fold), ROLL)
    rings = 9 if detail == 0 else 4
    heap = [(0.70 * (1 - k / rings), _dome(0.70 * (1 - k / rings)) - (0.025 if detail == 0 else 0)) for k in range(rings + 1)]
    m.add(lathe(heap, 36 if detail == 0 else 12), DEEP if detail == 0 else WHEAT)
    rnd = random.Random(3)
    if detail == 0:
        for k in range(210):  # single grains on a sunflower spiral, so they cover the heap evenly
            r, a = 0.655 * math.sqrt((k + 0.5) / 210), k * 2.39996
            r += rnd.uniform(-0.012, 0.012)
            slope = math.atan2(_dome(r + 0.01) - _dome(r - 0.01), 0.02)
            at = Matrix.Translation((r * math.cos(a), r * math.sin(a), _dome(r) - 0.008)) @ Matrix.Rotation(a, 4, "Z") @ Matrix.Rotation(-slope, 4, "Y")
            lie = at @ Matrix.Rotation(rnd.uniform(0, 6.28), 4, "Z") @ Matrix.Rotation(rnd.uniform(-0.35, 0.35), 4, "Y")
            m.add(ball((0.060, 0.029, 0.025), 6, 4), rnd.choice((WHEAT, WHEAT, PALE)), lie)
    # Ears: two rows of grains along a leaning stalk, with short beards.
    for turn, lean, size in ((-0.9, 0.55, 0.96), (0.5, 0.62, 0.92), (2.5, 0.40, 0.95)):
        root = Matrix.Rotation(turn, 4, "Z") @ Matrix.Translation((0.10, 0, 0.86)) @ Matrix.Rotation(lean, 4, "Y") @ Matrix.Diagonal((size, size, size, 1))
        m.add(tube([(0, 0, 0), (0, 0, 0.12)], 0.012 if detail == 0 else 0.02, 6 if detail == 0 else 3), PALE, root)
        if detail:
            m.add(ball((0.06, 0.045, 0.14), 5, 4), PALE, root @ Matrix.Translation((0, 0, 0.21)))
            continue
        for k in range(12):
            s = 1 if k % 2 else -1
            w = 0.036 - 0.0014 * k
            seat = root @ Matrix.Translation((s * w, 0, 0.10 + 0.018 * k)) @ Matrix.Rotation(s * 0.42, 4, "Y")
            m.add(ball((0.024, 0.028, 0.044), 7, 5), PALE if k % 3 else WHEAT, seat)
            if k > 5:
                m.add(tube([(0, 0, 0.03), (0.004 * s, 0, 0.085)], [0.004, 0.0015], 4), PALE, seat)
    return m
