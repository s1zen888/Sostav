"""Clothing and footwear: one trainer with a white sole, toe cap, side stripe and laces."""

import math

from mathutils import Vector
from mathutils.bvhtree import BVHTree

import bmesh

from models.kit import Model, Surface, loft, srgb, tube

CLOTH = Surface(srgb("#2f5a9c"), 0.0, 0.85)
PANEL = Surface(srgb("#f0efe9"), 0.0, 0.5)
SOLE = Surface(srgb("#f3f1ea"), 0.0, 0.6)
GRIP = Surface(srgb("#c8553a"), 0.0, 0.75)
DARK = Surface(srgb("#1d2a42"), 0.0, 0.9)
LACE = Surface(srgb("#f6f5f0"), 0.0, 0.8)


def _foot(n: int, front: float, back: float, wide: float, waist: float = 0.16) -> list[tuple[float, float]]:
    """Outline of a foot in plan, toe towards +x; it is fuller on one side, like a real last."""
    out = []
    for k in range(n):
        a = 2 * math.pi * k / n
        c, s = math.cos(a), math.sin(a)
        x = (front + back) / 2 + (front - back) / 2 * math.copysign(abs(c) ** 0.9, c)
        t = (x + 0.92) / 1.84  # 0 heel, 1 toe
        w = 0.80 + 0.20 * math.sin(math.pi * (t * 1.35 - 0.42)) - waist * math.exp(-((t - 0.42) / 0.16) ** 2)
        y = wide * w * math.copysign(abs(s) ** 0.82, s) + 0.035 * math.sin(math.pi * t) * (1 if s < 0 else 0.4)
        out.append((x, y))
    return out


# Height, toe, heel, half width of the upper: the instep is simply the toe drawing back as it climbs.
UPPER = [(0.20, 0.885, -0.90, 0.365), (0.26, 0.895, -0.915, 0.375), (0.32, 0.87, -0.92, 0.372), (0.38, 0.79, -0.915, 0.36),
         (0.43, 0.66, -0.905, 0.345), (0.49, 0.49, -0.89, 0.325), (0.56, 0.31, -0.875, 0.305), (0.63, 0.15, -0.87, 0.29),
         (0.70, 0.03, -0.875, 0.28), (0.755, -0.05, -0.885, 0.272), (0.775, -0.075, -0.875, 0.25), (0.76, -0.10, -0.845, 0.225),
         (0.68, -0.12, -0.80, 0.205), (0.48, -0.08, -0.77, 0.21)]


def _instep(x: float) -> float:
    for (z0, a, *_), (z1, b, *_) in zip(UPPER[1:9], UPPER[2:10]):
        if b <= x <= a:
            return z0 + (z1 - z0) * (a - x) / (a - b)
    return UPPER[1][0]


def _spring(x: float) -> float:
    return 0.10 * max(0.0, x - 0.45) ** 1.6  # the toe lifts off the ground


def _raise(ring, z: float) -> list[tuple[float, float, float]]:
    return [(x, y, z + _spring(x)) for x, y in ring]


def _patch(rows: list, columns: range, lift: float) -> bmesh.types.BMesh:
    """A piece of leather sewn over the upper: the same surface moved outwards."""
    bm = bmesh.new()
    n = len(rows[0])
    grid = []
    for r, row in enumerate(rows):
        line = []
        for k in columns:
            p = Vector(row[k % n])
            along = Vector(row[(k + 1) % n]) - Vector(row[(k - 1) % n])
            up = Vector(rows[min(r + 1, len(rows) - 1)][k % n]) - Vector(rows[max(r - 1, 0)][k % n])
            line.append(p + along.cross(up).normalized() * lift)
        grid.append(line)
    verts = [[bm.verts.new(p) for p in line] for line in grid]
    for a, b in zip(verts, verts[1:]):
        for k in range(len(a) - 1):
            bm.faces.new((a[k], a[k + 1], b[k + 1], b[k]))
    rim = [e for e in bm.edges if len(e.link_faces) == 1]
    skirt = bmesh.ops.extrude_edge_only(bm, edges=rim)["geom"]
    bm.normal_update()
    centre = {v: v for v in skirt if isinstance(v, bmesh.types.BMVert)}
    for v in centre:
        near = min((p for line in grid for p in line), key=lambda p: (p - v.co).length_squared)
        k = next((i, line.index(near)) for i, line in enumerate(grid) if near in line)
        v.co = Vector(rows[k[0]][columns[k[1]] % n]) - (near - Vector(rows[k[0]][columns[k[1]] % n])) * 0.5
    return bm


def build(detail: int) -> Model:
    m = Model(sharp=50 if detail < 2 else 38)
    if detail == 2:
        m.add(loft([[(x, y, 0.0) for x, y in _foot(6, 0.92, -0.92, 0.46, 0)], [(x, y, 0.66) for x, y in _foot(6, 0.35, -0.9, 0.36, 0)]]), CLOTH)
        return m
    n = 72 if detail == 0 else 18
    sole = [(0.0, 0.80, -0.86, 0.33), (0.02, 0.86, -0.90, 0.365), (0.045, 0.89, -0.92, 0.385), (0.05, 0.90, -0.92, 0.385), (0.09, 0.925, -0.935, 0.402),
            (0.15, 0.935, -0.94, 0.405), (0.20, 0.925, -0.935, 0.395), (0.225, 0.91, -0.92, 0.38), (0.222, 0.86, -0.88, 0.34)]
    if detail:
        sole = [sole[0], sole[4], sole[7]]
    else:
        m.add(loft([_raise(_foot(n, f, b, w), z) for z, f, b, w in sole[:3]]), GRIP)
        sole = sole[3:]
    m.add(loft([_raise(_foot(n, f, b, w), z) for z, f, b, w in sole]), SOLE)

    if detail == 0:
        rows = [tuple(p + (q - p) * t / 3 for p, q in zip(a, b)) for a, b in zip(UPPER, UPPER[1:]) for t in range(3)] + [UPPER[-1]]
    else:
        rows = [UPPER[k] for k in (0, 2, 4, 6, 9, 11, 13)]
    skin = [_raise(_foot(n, f, b, w, 0.10), z) for z, f, b, w in rows]
    outside = 3 * 9 + 1 if detail == 0 else 5
    m.add(loft(skin[: outside + 1], caps=False), CLOTH)
    m.add(loft(skin[outside:], caps=False), DARK if detail else PANEL)
    m.add(loft([[(x, y, 0.5) for x, y in _foot(n, -0.07, -0.78, 0.215, 0.1)], [(-0.42, 0, 0.5)]], caps=False), DARK)

    if detail == 0:
        m.add(_patch(skin[0:9], range(-13, 14), 0.010), PANEL)  # toe cap
        m.add(_patch(skin[10:28], range(33, 40), 0.010), PANEL)  # heel tab
        for side in (17, -17):  # stripe that leans with the instep
            m.add(_patch(skin[1:22], range(side - 2, side + 3), 0.009), PANEL)
        body = loft(skin[:outside], caps=False)
        tree = BVHTree.FromBMesh(body)
        body.free()

    steps = 16 if detail == 0 else 4
    tongue = []
    for k in range(steps + 1):
        t = k / steps
        x = 0.40 - 0.50 * t
        z = _instep(max(x, -0.05)) + 0.014 + 0.17 * max(0.0, t - 0.55) ** 1.3
        w = 0.125 + 0.03 * t - (0.05 if k == steps else 0)
        half = [(-w, -0.02), (-w * 0.8, 0.018), (0, 0.030), (w * 0.8, 0.018), (w, -0.02), (0, -0.03)]
        tongue.append([(x + dz * 0.7, y, z + dz) for y, dz in half])
    m.add(loft(tongue), PANEL)

    count = 5 if detail == 0 else 3
    for k in range(count):
        x = 0.47 - 0.42 * k / (count - 1)
        w = 0.185 + 0.012 * k
        if detail:
            z = _instep(x) + 0.045
            m.add(tube([(x, -w * 0.9, z - 0.05), (x, 0, z), (x, w * 0.9, z - 0.05)], 0.024, 3), LACE)
            continue
        for s in (-1, 1):
            path = []
            for i in range(13):
                t = i / 12
                p = Vector((x - s * 0.045 * (2 * t - 1), w * (2 * t - 1), 2))
                hit = tree.ray_cast(p, Vector((0, 0, -1)))[0]
                over = 0.036 * min(1.0, 5 * min(t, 1 - t))  # the lace climbs over the tongue and dives into its eyelet
                path.append((p.x, p.y, (hit.z if hit else 0.5) + over + 0.006 * s * math.cos(math.pi * (t - 0.5)) - (0.02 if i in (0, 12) else 0)))
            m.add(tube(path, 0.0145, 7, 0.75), LACE)
    if detail == 0:  # bow
        x0, z0 = 0.0, _instep(0.03) + 0.075
        for s in (-1, 1):
            loop = [(x0 + 0.07 * math.sin(2 * math.pi * t), s * 0.20 * math.sin(math.pi * t), z0 + 0.035 * math.sin(math.pi * t) - 0.02 * t) for t in (i / 16 for i in range(17))]
            m.add(tube(loop, 0.0145, 7, 0.8), LACE)
            end = [(x0 + 0.09 * t, s * (0.01 + 0.24 * t), z0 + 0.02 * math.sin(3 * t) - 0.12 * t * t) for t in (i / 8 for i in range(9))]
            m.add(tube(end, 0.0125, 7, 0.8), LACE)
        m.add(tube([(x0, -0.028, z0 + 0.004), (x0, 0.028, z0 + 0.004)], 0.026, 9), LACE)
    return m
