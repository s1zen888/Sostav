"""Other food and drinks: a bottle and two tins."""

import math

from mathutils import Matrix

from models.kit import Model, Surface, lathe, srgb, tube

GLASS = Surface(srgb("#3f2412"), 0.0, 0.1)
LABEL = Surface(srgb("#f0e2c0"), 0.0, 0.75)
STRIPE = Surface(srgb("#c8641f"), 0.0, 0.6)
CAP = Surface(srgb("#d9a336"), 1.0, 0.35)
TIN = Surface(srgb("#cdd0d1"), 1.0, 0.27)
PAPER = [Surface(srgb("#d2691e"), 0.0, 0.5), Surface(srgb("#c9452b"), 0.0, 0.5)]
CREAM = Surface(srgb("#f3e6cb"), 0.0, 0.55)


def _tin(m: Model, at: Matrix, r: float, h: float, detail: int, paper: Surface) -> None:
    seg = 44 if detail == 0 else 14
    if detail:
        m.add(lathe([(r, 0), (r, 0.05), (r * 0.97, 0.06), (r * 0.97, h - 0.06), (r, h - 0.05), (r, h), (r * 0.9, h - 0.03), (0, h - 0.03)], seg), lambda p: paper if 0.055 < p.z < h - 0.055 else TIN, at)
        return
    m.add(lathe([(0, 0.02), (r - 0.03, 0.02), (r - 0.02, 0.0), (r, 0.0), (r + 0.006, 0.012), (r, 0.026), (r - 0.008, 0.034), (r - 0.008, 0.05)], seg), TIN, at)
    wall = [(r - 0.008, 0.05)]
    m.add(lathe([(r - 0.008, 0.046), (r - 0.002, 0.05), (r - 0.002, h * 0.30)], seg), paper, at)
    m.add(lathe([(r - 0.002, h * 0.30), (r - 0.002, h * 0.62)], seg), CREAM, at)
    m.add(lathe([(r - 0.002, h * 0.62), (r - 0.002, h - 0.05), (r - 0.008, h - 0.046)], seg), paper, at)
    top = wall[:0] + [(r - 0.008, h - 0.05), (r - 0.008, h - 0.034), (r, h - 0.026), (r + 0.006, h - 0.012), (r, h), (r - 0.018, h), (r - 0.022, h - 0.03),
                      (r - 0.05, h - 0.034), (r - 0.06, h - 0.026), (r - 0.09, h - 0.026), (r - 0.10, h - 0.034), (r - 0.13, h - 0.034), (r - 0.14, h - 0.026), (0, h - 0.026)]
    m.add(lathe(top, seg), TIN, at)
    ring = [(0.06 * math.cos(a) + r * 0.42, 0.045 * math.sin(a), h - 0.012 + 0.004 * math.cos(a)) for a in (2 * math.pi * k / 18 for k in range(19))]
    m.add(tube(ring, 0.009, 7, 0.7), TIN, at)
    m.add(tube([(r * 0.42 + 0.055, 0, h - 0.014), (r * 0.42 + 0.13, 0, h - 0.018)], [0.024, 0.018], 8, 0.35), TIN, at)


def build(detail: int) -> Model:
    m = Model(sharp=40)
    if detail == 2:
        m.add(lathe([(0.84, 0.0), (0.84, 0.68), (0.0, 0.72)], 6), Surface(srgb("#c9743a"), 0.0, 0.5))
        return m
    seg = 56 if detail == 0 else 14
    b = 0.335
    at = Matrix.Translation((0.44, 0.06, 0))
    if detail == 0:
        low = [(0.0, 0.05), (0.16, 0.035), (0.27, 0.004), (0.30, 0.0), (0.325, 0.012), (b, 0.04), (b, 0.13)]
        shoulder = [(b, 0.52), (b, 0.60), (0.328, 0.65), (0.305, 0.705), (0.262, 0.755), (0.205, 0.80), (0.158, 0.845), (0.132, 0.90), (0.122, 0.96), (0.12, 1.03)]
        m.add(lathe(low, seg), GLASS, at)
        m.add(lathe([(b, 0.13), (b + 0.004, 0.133), (b + 0.004, 0.52), (b, 0.523)], seg), LABEL, at)
        for z0, z1 in ((0.16, 0.20), (0.27, 0.41), (0.455, 0.495)):
            m.add(lathe([(b + 0.004, z0 - 0.001), (b + 0.0055, z0), (b + 0.0055, z1), (b + 0.004, z1 + 0.001)], seg), STRIPE, at)
        m.add(lathe(shoulder, seg), GLASS, at)
        m.add(lathe([(0.12, 1.02), (0.142, 1.025), (0.146, 1.045), (0.13, 1.055)], 40), GLASS, at)
        ribs = lambda a, r, z: ((0.004 * math.cos(24 * a) if r > 0.12 and z > 1.06 else 0.0), 0.0)
        m.add(lathe([(0.13, 1.055), (0.136, 1.062), (0.136, 1.17), (0.124, 1.19), (0.0, 1.19)], 48, ribs), CAP, at)
    else:
        m.add(lathe([(b, 0.0), (b, 0.12), (b, 0.14), (b, 0.52), (b, 0.54), (b, 0.62), (0.26, 0.75), (0.14, 0.87), (0.125, 1.04)], seg), lambda p: LABEL if 0.13 < p.z < 0.53 else GLASS, at)
        m.add(lathe([(0.135, 1.04), (0.135, 1.19), (0.0, 1.19)], 8), CAP, at)
    _tin(m, Matrix.Translation((-0.34, -0.37, 0)) @ Matrix.Rotation(0.6, 4, "Z"), 0.37, 0.62, detail, PAPER[0])
    _tin(m, Matrix.Translation((-0.38, 0.41, 0)) @ Matrix.Rotation(-0.9, 4, "Z"), 0.345, 0.46, detail, PAPER[1])
    return m
