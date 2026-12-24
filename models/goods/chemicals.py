"""Chemicals and fertilisers: a jerrycan with a handle, a screw cap and a hazard diamond."""

import math

from mathutils import Matrix

from models.kit import Model, Surface, box, extrude, lathe, loft, oval, srgb, tube

CAN = Surface(srgb("#e6dfae"), 0.0, 0.42)
CAP = Surface(srgb("#b5341f"), 0.0, 0.45)
WHITE = Surface(srgb("#f5f4ee"), 0.0, 0.55)
RED = Surface(srgb("#c8281e"), 0.0, 0.5)
BLACK = Surface(srgb("#141414"), 0.0, 0.6)
L, W = 0.80, 0.50  # half sizes


def build(detail: int) -> Model:
    m = Model(sharp=42)
    if detail == 2:
        m.add(box((1.56, 0.98, 0.86), (0, 0, 0.43)), CAN)
        return m
    n = 64 if detail == 0 else 16
    ring = lambda z, a, b, p: [(x, y, z) for x, y in oval(a, b, n, p)]
    P = 7
    rows = [(0.0, L - 0.07, W - 0.07), (0.012, L - 0.035, W - 0.035), (0.04, L - 0.008, W - 0.008), (0.08, L, W), (0.16, L, W), (0.18, L - 0.018, W - 0.018),
            (0.21, L - 0.018, W - 0.018), (0.23, L, W), (0.60, L, W), (0.62, L - 0.018, W - 0.018), (0.65, L - 0.018, W - 0.018), (0.67, L, W), (0.70, L - 0.004, W - 0.004),
            (0.74, L - 0.03, W - 0.03), (0.775, L - 0.08, W - 0.08), (0.79, L - 0.14, W - 0.14), (0.795, 0.3, 0.12)]
    if detail:
        rows = [rows[k] for k in (0, 3, 11, 14, 16)]
    m.add(loft([ring(z, a, b, P) for z, a, b in rows]), CAN)

    # The handle rises from the shoulder at the back, runs level and drops in front of the neck.
    path = [(-0.62, 0, 0.72), (-0.63, 0, 0.86), (-0.60, 0, 0.99), (-0.52, 0, 1.055), (-0.40, 0, 1.075), (-0.2, 0, 1.078), (0.0, 0, 1.075), (0.09, 0, 1.05), (0.155, 0, 0.98), (0.175, 0, 0.88), (0.17, 0, 0.74)]
    if detail == 0:
        fine = []
        for a, b in zip(path, path[1:]):
            fine += [tuple(p + (q - p) * t / 3 for p, q in zip(a, b)) for t in range(3)]
        path = fine + [path[-1]]
        for _ in range(3):
            path = [path[0]] + [tuple((a + 2 * b + c) / 4 for a, b, c in zip(*t)) for t in zip(path, path[1:], path[2:])] + [path[-1]]
    m.add(tube(path, 0.092, 16 if detail == 0 else 6, 0.72), CAN)

    neck = Matrix.Translation((0.50, 0, 0.78))
    seg = 48 if detail == 0 else 10
    m.add(lathe([(0.25, 0.0), (0.235, 0.03), (0.205, 0.045), (0.195, 0.11)] if detail == 0 else [(0.24, 0.0), (0.2, 0.1)], seg), CAN, neck)
    ribs = (lambda a, r, z: (0.007 * (1 if math.cos(24 * a) > 0 else -1) if r > 0.21 and 0.12 < z < 0.30 else 0.0, 0.0)) if detail == 0 else None
    cap = [(0.20, 0.10), (0.232, 0.103), (0.234, 0.115), (0.23, 0.13), (0.23, 0.29), (0.215, 0.315), (0.17, 0.318), (0.16, 0.308), (0.0, 0.308)]
    m.add(lathe(cap if detail == 0 else [cap[0], cap[3], cap[4], (0, 0.315)], 96 if detail == 0 else seg, ribs), CAP, neck)

    for s in (-1, 1):  # hazard diamond on both sides: red frame, white field, a drop eating into a bar
        side = Matrix.Translation((-0.02, s * (W + 0.0005), 0.415)) @ (Matrix.Rotation(math.pi, 4, "Z") if s > 0 else Matrix.Identity(4)) @ Matrix.Rotation(math.pi / 2, 4, "X")
        d = lambda r: [(r, 0), (0, r), (-r, 0), (0, -r)]
        m.add(extrude(d(0.175), 0.004), RED, side)
        m.add(extrude(d(0.135), 0.006), WHITE, side)
        if detail == 0:
            m.add(extrude([(-0.07, -0.062), (0.07, -0.062), (0.07, -0.040), (0.022, -0.040), (0.012, -0.052), (-0.012, -0.052), (-0.022, -0.040), (-0.07, -0.040)], 0.008), BLACK, side)
            drop = [(0.026 * math.cos(a), 0.0 + 0.026 * math.sin(a)) for a in (math.pi * (0.85 + 1.3 * k / 12) for k in range(13))]
            m.add(extrude(drop + [(0.0, 0.062)], 0.008), BLACK, side)
    return m
