"""Copper: a coil of 8 mm wire rod with four steel straps, as rolling mills ship it."""

import math

from mathutils import Matrix, Vector

from models.kit import Model, Surface, lathe, srgb

OUT, IN, H = 0.93, 0.47, 0.84
COPPER = Surface(srgb("#d5734a"), 1.0, 0.27)
STRAP = Surface(srgb("#3b4145"), 1.0, 0.45)


def _turns(rows: int, cols: int, inner: int, pts: int) -> list[tuple[float, float]]:
    """Section of the coil: every wire on the surface shows as a half-round bump."""
    out: list[tuple[float, float]] = []

    def run(a: tuple[float, float], b: tuple[float, float], n: int) -> None:
        (r0, z0), (r1, z1) = a, b
        d = Vector((r1 - r0, z1 - z0)) / n
        nrm = Vector((d.y, -d.x))
        for i in range(n):
            for k in range(pts):
                t = k / pts
                bulge = math.sqrt(max(0.0, 0.25 - (t - 0.5) ** 2)) * 0.9
                p = Vector(a) + d * (i + t) + nrm * bulge
                out.append((p.x, p.y))

    w = (H - 0.06) / rows
    e = w * 0.45
    run((OUT - e, 0.03), (OUT - e, H - 0.03), rows)
    run((OUT - e, H - e), (IN + e, H - e), cols)
    run((IN + e, H - 0.03), (IN + e, 0.03), inner)
    out.append((IN + e, 0.0))
    return [(OUT - e, 0.0)] + out


def _lay(a: float, r: float, z: float) -> tuple[float, float]:
    """Wire never lies in perfect rings: rows climb and wander a little."""
    w = 0.010 * math.sin(a + 21 * z) + 0.007 * math.sin(2 * a - 33 * z + 9 * r) + 0.004 * math.sin(5 * a + 47 * (z + r))
    if z < 0.05:
        return 0.0, 0.0
    return w * 0.55, w * 0.7 - (0.006 if z > H - 0.05 else 0)


def _strap(lift: float) -> list[tuple[float, float]]:
    g = 0.003 + lift
    return [(OUT + g, 0.0), (OUT + g, H - 0.05), (OUT - 0.02, H - 0.012), (OUT - 0.07, H + g), (IN + 0.07, H + g),
            (IN + 0.02, H - 0.012), (IN - g, H - 0.05), (IN - g, 0.0)]


def _strap_mesh(width: float):
    import bmesh

    bm = bmesh.new()
    h = width / 2
    rows = [[bm.verts.new((r, y, z)) for r, z in _strap(lift)] for y, lift in ((-h, 0), (-h, 0.007), (h, 0.007), (h, 0))]
    for a, b in zip(rows, rows[1:]):
        for k in range(len(a) - 1):
            bm.faces.new((a[k], b[k], b[k + 1], a[k + 1]))
    return bm


def build(detail: int) -> Model:
    m = Model()
    if detail == 2:
        m.add(lathe([(0.9, 0.0), (0.9, H), (0.0, H - 0.1)], 6), COPPER)
        return m
    if detail == 1:
        m.add(lathe([(OUT, 0.0), (OUT, H * 0.25), (OUT - 0.02, H * 0.28), (OUT, H * 0.5), (OUT - 0.02, H * 0.55), (OUT, H * 0.8),
                     (OUT - 0.05, H), (0.75, H - 0.02), (0.7, H), (IN + 0.05, H), (IN, H - 0.05), (IN, 0.0)], 30), COPPER)
        return m
    m.add(lathe(_turns(13, 7, 7, 4), 64, _lay), COPPER)
    for k in range(4):
        m.add(_strap_mesh(0.07), STRAP, Matrix.Rotation(math.pi / 2 * k + 0.4, 4, "Z"))
    return m
