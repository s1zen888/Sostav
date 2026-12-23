"""Vehicles: a small hatchback, 4.0 m long. The paint is recoloured per item."""

import bmesh
from mathutils import Matrix, Vector

from models.kit import Model, Surface, box, lathe, srgb

L = 1.84
S = L / 4.0
PAINT = Surface(srgb("#b9bcb6"), 0.0, 0.22, tint=1.0)
GLASS = Surface(srgb("#0c1214"), 0.0, 0.1)
BLACK = Surface(srgb("#161718"), 0.0, 0.6)
TYRE = Surface(srgb("#151515"), 0.0, 0.85)
ALLOY = Surface(srgb("#b4b7b8"), 1.0, 0.3)
LAMP = Surface(srgb("#e9eef0"), 0.0, 0.12)
TAIL = Surface(srgb("#8f1512"), 0.0, 0.16)

# station x (m, front positive): half width, sill, belt line, hood or roof height, half width at the top
BODY = [
    (2.00, 0.60, 0.34, 0.56, 0.60, 0.50), (1.95, 0.72, 0.25, 0.62, 0.68, 0.62), (1.80, 0.81, 0.21, 0.70, 0.78, 0.70),
    (1.40, 0.86, 0.20, 0.78, 0.89, 0.72), (0.95, 0.87, 0.20, 0.84, 0.98, 0.72), (0.30, 0.875, 0.20, 0.88, 0.94, 0.80),
    (-0.40, 0.875, 0.20, 0.90, 0.96, 0.80), (-1.10, 0.87, 0.20, 0.93, 0.99, 0.79), (-1.55, 0.86, 0.22, 0.96, 1.02, 0.76),
    (-1.85, 0.81, 0.26, 0.95, 1.01, 0.72), (-1.97, 0.74, 0.32, 0.88, 0.95, 0.66), (-2.00, 0.66, 0.40, 0.78, 0.84, 0.58),
]
CABIN = [(0.98, 0.70, 0.96, 0.97), (0.62, 0.70, 0.93, 1.19), (0.28, 0.67, 0.92, 1.39), (-0.10, 0.64, 0.93, 1.46),
         (-0.70, 0.63, 0.94, 1.47), (-1.25, 0.62, 0.95, 1.43), (-1.60, 0.61, 0.97, 1.30), (-1.90, 0.62, 0.98, 1.0)]


def _skin(rings: list[list[tuple[float, float, float]]], caps: bool = True) -> bmesh.types.BMesh:
    """Skin across stations; every ring lists points from the left sill over the top to the right sill."""
    bm = bmesh.new()
    rows = [[bm.verts.new(Vector(p) * S) for p in ring] for ring in rings]
    for a, b in zip(rows, rows[1:]):
        for k in range(len(a) - 1):
            bm.faces.new((a[k], a[k + 1], b[k + 1], b[k]))
    if caps:
        bm.faces.new(rows[0][::-1])
        bm.faces.new(rows[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return bm


def _body(stations) -> list:
    out = []
    for x, w, sill, belt, top, tw in stations:
        mid = sill + (belt - sill) * 0.55
        half = [(w * 0.93, sill), (w, sill + 0.09), (w * 1.012, mid), (w * 0.985, belt), ((w + tw) / 2, (belt + top * 2) / 3), (tw, top), (tw * 0.5, top + 0.018)]
        out.append([(x, y, z) for y, z in half] + [(x, 0, top + 0.022)] + [(x, -y, z) for y, z in half[::-1]])
    return out


def _cabin(stations, grow: float = 0.0, low: float = 0.0, high: float = 1.0) -> list:
    out = []
    for x, w, base, roof in stations:
        z = lambda t: base - 0.05 + (roof - base + 0.05) * t
        half = [(w + 0.10 + grow, z(low)), (w + 0.045 + grow, z(low + (high - low) * 0.5)), (w - 0.02 + grow, z(low + (high - low) * 0.88)), (w * 0.8, z(high) + grow)]
        out.append([(x, y, zz) for y, zz in half] + [(x, 0, z(high) + 0.02 + grow)] + [(x, -y, zz) for y, zz in half[::-1]])
    return out


def _wheel(seg: int, detail: int) -> list:
    tyre = [(0.19, -0.095), (0.29, -0.1), (0.308, -0.08), (0.312, 0.0), (0.308, 0.08), (0.29, 0.1), (0.19, 0.095)]
    rim = [(0.0, 0.055), (0.05, 0.06), (0.07, 0.045), (0.17, 0.062), (0.185, 0.085), (0.195, 0.088), (0.2, 0.08)][::-1]
    scale = lambda p: [(r * S, z * S) for r, z in p]
    return [(lathe(scale(tyre if detail == 0 else [tyre[0], tyre[2], tyre[4], tyre[6]]), seg), TYRE),
            (lathe(scale(rim if detail == 0 else [rim[-1], (0.19, 0.09)][::-1]), seg), ALLOY)]


def build(detail: int) -> Model:
    m = Model()
    if detail == 2:
        m.add(box((L * 0.97, 1.7 * S, 0.62 * S), (0, 0, 0.6 * S)), PAINT)
        return m
    pick = (lambda s: s) if detail == 0 else (lambda s: [s[0], s[2], s[4], s[7], s[-1]] if len(s) > 8 else [s[0], s[2], s[5], s[-1]])
    body = _skin(_body(pick(BODY)))
    cabin = _skin(_cabin(pick(CABIN)), caps=False)
    if detail == 0:
        for bm in (body, cabin):
            bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=1, use_grid_fill=True, smooth=0.6)
    m.add(body, PAINT)
    m.add(cabin, GLASS)
    if detail == 0:
        roof = [(x, w, b, r) for x, w, b, r in CABIN[3:7]]
        lid = _skin([ring[2:-2] for ring in _cabin(roof, 0.022)], caps=False)
        bmesh.ops.subdivide_edges(lid, edges=lid.edges[:], cuts=1, use_grid_fill=True, smooth=0.6)
        m.add(lid, PAINT)
        for x0, x1 in ((0.10, -0.02), (-0.92, -1.06)):  # door pillars
            for s in (-1, 1):
                p = box((0.09 * S, 0.02 * S, 0.5 * S), (0, 0, 0))
                p.transform(Matrix.Translation(((x0 + x1) / 2 * S, s * 0.703 * S, 1.17 * S)) @ Matrix.Rotation(s * 0.2, 4, "X"))
                m.add(p, PAINT)
        for s in (-1, 1):
            m.add(box((0.2 * S, 0.34 * S, 0.13 * S), (1.90 * S, s * 0.56 * S, 0.64 * S), 0.012, 3), LAMP)
            m.add(box((0.12 * S, 0.24 * S, 0.24 * S), (-1.94 * S, s * 0.61 * S, 0.84 * S), 0.012, 3), TAIL)
            m.add(box((0.13 * S, 0.16 * S, 0.11 * S), (0.62 * S, s * 0.93 * S, 1.0 * S), 0.012, 3), PAINT)
        m.add(box((0.1 * S, 1.0 * S, 0.14 * S), (1.96 * S, 0, 0.40 * S), 0.01), BLACK)
        m.add(box((0.08 * S, 1.1 * S, 0.12 * S), (-1.97 * S, 0, 0.38 * S), 0.01), BLACK)
    m.add(box((3.3 * S, 1.45 * S, 0.12 * S), (0, 0, 0.24 * S)), BLACK)
    for x in (1.27, -1.27):
        for s in (-1, 1):
            at = Matrix.Translation((x * S, s * 0.79 * S, 0.352 * S)) @ Matrix.Rotation(-s * 1.57079633, 4, "X")
            if detail == 0:
                m.add(lathe([(0.35 * S, 0.105 * S), (0.0, 0.105 * S)], 28), BLACK, at @ Matrix.Translation((0, 0, -0.012 * S)))
            for part, surf in _wheel(28 if detail == 0 else 8, detail):
                m.add(part, surf, at @ Matrix.Translation((0, 0, 0.02 * S)))
    return m
