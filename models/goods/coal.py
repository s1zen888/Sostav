"""Coal: a heap of broken lumps, dull black with sharp faces."""

import math
import random

from mathutils import Matrix, Vector

from models.kit import Model, Surface, lathe, lump, srgb

COAL = Surface(srgb("#1b1b1e"), 0.0, 0.5)
DULL = Surface(srgb("#242427"), 0.0, 0.8)
DUST = Surface(srgb("#151517"), 0.0, 0.95)


def build(detail: int) -> Model:
    m = Model(sharp=12)
    rnd = random.Random(7)
    if detail == 2:
        m.add(lathe([(0.88, 0.0), (0.62, 0.42), (0.0, 0.62)], 6), DULL)
        return m
    # Rings of a heap: how many lumps, how far out, how high, how large.
    heap = [(9, 0.68, 0.17, 0.25), (6, 0.40, 0.30, 0.27), (4, 0.24, 0.52, 0.25), (1, 0.03, 0.72, 0.25)]
    if detail == 1:
        heap = [(6, 0.62, 0.17, 0.33), (4, 0.30, 0.42, 0.31), (1, 0.0, 0.68, 0.28)]
    # Small dust fills the heart of the heap, so the ground never shows between the lumps.
    m.add(lathe([(0.78, 0.0), (0.62, 0.14), (0.3, 0.42), (0.0, 0.6)], 12 if detail == 0 else 7), DUST)
    for count, away, z, size in heap:
        for k in range(count):
            a = 2 * math.pi * (k + rnd.uniform(-0.2, 0.2)) / count + away * 5
            r = size * rnd.uniform(0.85, 1.15)
            stone = lump(rnd, r, 26 if detail == 0 else 11, 0.008 if detail == 0 else 0.0)
            stretch = Matrix.Diagonal((1.0, rnd.uniform(0.75, 1.0), rnd.uniform(0.7, 0.95), 1))
            turn = Matrix.Rotation(rnd.uniform(0, 6.28), 4, Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), 1)).normalized())
            low = min((stretch @ (turn @ v.co)).z for v in stone.verts)
            at = Vector((away * math.cos(a), away * math.sin(a), max(z, -low)))
            m.add(stone, COAL if rnd.random() < 0.65 else DULL, Matrix.Translation(at) @ stretch @ turn)
    for _ in range(46 if detail == 0 else 0):  # crumbs around the foot
        a, d = rnd.uniform(0, 6.28), rnd.uniform(0.55, 0.92)
        m.add(lump(rnd, rnd.uniform(0.025, 0.06), 9), DUST, Matrix.Translation((d * math.cos(a), d * math.sin(a), 0.03)))
    return m
