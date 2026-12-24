"""Medicines: a jar with a white cap and two capsules lying beside it."""

import math

from mathutils import Matrix, Vector

from models.kit import Model, Surface, ball, box, lathe, srgb

JAR = Surface(srgb("#f3f5f4"), 0.0, 0.32)
CAP = Surface(srgb("#fbfbfa"), 0.0, 0.4)
LABEL = Surface(srgb("#2c93a8"), 0.0, 0.5)
CROSS = Surface(srgb("#ffffff"), 0.0, 0.5)
RED = Surface(srgb("#c92d2b"), 0.0, 0.18)
WHITE = Surface(srgb("#f7f6f2"), 0.0, 0.18)


def _capsule(seg: int, detail: int) -> object:
    r, half = 0.185, 0.24
    n = 8 if detail == 0 else 3
    low = [(r * math.sin(math.pi / 2 * k / n), -half - r * math.cos(math.pi / 2 * k / n)) for k in range(n + 1)]
    high = [(a * 1.035, -z) for a, z in low[::-1]]
    if detail:
        high = high[:-1] + [(0.0, high[-1][1])]
    return lathe(low + [(r, 0.0), (r * 1.035, 0.004)] + high, seg)


def build(detail: int) -> Model:
    m = Model(sharp=40)
    if detail == 2:
        m.add(lathe([(0.84, 0.0), (0.84, 0.6), (0.0, 0.64)], 6), JAR)
        return m
    seg = 72 if detail == 0 else 16
    at = Matrix.Translation((-0.30, 0.26, 0))
    r = 0.47
    if detail == 0:
        m.add(lathe([(0.0, 0.03), (0.36, 0.03), (0.40, 0.0), (0.44, 0.006), (r - 0.006, 0.03), (r, 0.06), (r, 0.13)], seg), JAR, at)
        m.add(lathe([(r, 0.129), (r + 0.004, 0.132), (r + 0.004, 0.548), (r, 0.551)], seg), LABEL, at)
        m.add(lathe([(r, 0.55), (r, 0.62), (r - 0.012, 0.67), (r - 0.05, 0.715), (r - 0.09, 0.74), (r - 0.10, 0.78)], seg), JAR, at)
        ribs = lambda a, rr, z: (0.0075 * math.cos(36 * a) if rr > 0.41 and 0.79 < z < 1.10 else 0.0, 0.0)
        m.add(lathe([(0.37, 0.765), (0.418, 0.768), (0.424, 0.78), (0.424, 0.80), (0.42, 0.815), (0.42, 1.08), (0.405, 1.112), (0.37, 1.122), (0.35, 1.114), (0.0, 1.114)], 144, ribs), CAP, at)
        for a in (-1.25, 1.2, 3.4):  # a cross on the label, on three sides
            turn = at @ Matrix.Rotation(a, 4, "Z")
            for w, h in ((0.075, 0.22), (0.22, 0.075)):
                part = box((0.006, w, h), (0, 0, 0))
                import bmesh
                bmesh.ops.subdivide_edges(part, edges=[e for e in part.edges if abs(e.verts[0].co.y - e.verts[1].co.y) > 0.01], cuts=5)
                for v in part.verts:  # bend it round the jar
                    b = v.co.y / r
                    d = r + 0.0045 + v.co.x
                    v.co = Vector((d * math.cos(b), d * math.sin(b), v.co.z + 0.34))
                m.add(part, CROSS, turn)
    else:
        m.add(lathe([(r, 0.0), (r, 0.12), (r, 0.14), (r, 0.54), (r, 0.56), (r, 0.65), (0.37, 0.75)], seg), lambda p: LABEL if 0.13 < p.z < 0.55 else JAR, at)
        m.add(lathe([(0.42, 0.75), (0.42, 1.09), (0.37, 1.12), (0.0, 1.12)], seg), CAP, at)
    for x, y, turn, flip in ((0.50, 0.22, 1.35, 0), (0.18, -0.52, 0.22, 1)):
        lie = Matrix.Translation((x, y, 0.192)) @ Matrix.Rotation(turn + math.pi * flip, 4, "Z") @ Matrix.Rotation(math.pi / 2, 4, "Y")
        m.add(_capsule(36 if detail == 0 else 10, detail), lambda p: RED if p.z > 0.002 else WHITE, lie)
    return m
