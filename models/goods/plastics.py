"""Plastics and rubber: the one-piece garden chair, slots in its back."""

import math

from mathutils import Matrix, Vector

import bmesh

from models.kit import Model, Surface, box, srgb, tube

PLASTIC = Surface(srgb("#9ec3de"), 0.0, 0.3)
SEAT, BACK = 0.55, 1.19


def _slab(point, us: list[float], vs: list[float], thick: float, holes: set[tuple[int, int]] = frozenset()):
    """A bent plate given by point(u, v); cells listed in `holes` stay open."""
    bm = bmesh.new()
    eps = 1e-3

    def normal(u, v):
        a = Vector(point(u + eps, v)) - Vector(point(u - eps, v))
        b = Vector(point(u, v + eps)) - Vector(point(u, v - eps))
        return a.cross(b).normalized()

    top = [[bm.verts.new(Vector(point(u, v)) + normal(u, v) * thick / 2) for v in vs] for u in us]
    low = [[bm.verts.new(Vector(point(u, v)) - normal(u, v) * thick / 2) for v in vs] for u in us]
    solid = lambda i, j: 0 <= i < len(us) - 1 and 0 <= j < len(vs) - 1 and (i, j) not in holes
    for i in range(len(us) - 1):
        for j in range(len(vs) - 1):
            if not solid(i, j):
                continue
            bm.faces.new((top[i][j], top[i + 1][j], top[i + 1][j + 1], top[i][j + 1]))
            bm.faces.new((low[i][j], low[i][j + 1], low[i + 1][j + 1], low[i + 1][j]))
            for (di, dj), (a, b) in (((-1, 0), ((i, j + 1), (i, j))), ((1, 0), ((i + 1, j), (i + 1, j + 1))), ((0, -1), ((i, j), (i + 1, j))), ((0, 1), ((i + 1, j + 1), (i, j + 1)))):
                if not solid(i + di, j + dj):
                    bm.faces.new((top[a[0]][a[1]], low[a[0]][a[1]], low[b[0]][b[1]], top[b[0]][b[1]]))
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return bm


def build(detail: int) -> Model:
    m = Model(sharp=40)
    if detail == 2:
        # Seat and back are what the eye catches from far above.
        m.add(box((1.24, 1.24, 0.5), (0, 0, 0.25)), PLASTIC)
        return m
    fine = detail == 0
    span = lambda a, b, n: [a + (b - a) * k / n for k in range(n + 1)]

    def seat(u: float, v: float):  # u: back to front, v: right to left
        wide = (0.52 + 0.05 * u) * (1 - 0.16 * (max(0.0, abs(u) - 0.6) / 0.4) ** 2.5)
        dip = -0.045 * (1 - v * v) * math.sin(math.pi * min(1.0, max(0.0, (u + 1.05) / 1.9)))
        roll = -0.10 * max(0.0, u - 0.72) ** 2 / 0.08
        return (0.06 + 0.60 * u - 0.05 * max(0.0, u) * v**4, wide * v, SEAT + dip + roll * 0.4)

    m.add(_slab(seat, span(-1, 1, 24 if fine else 4), span(-1, 1, 22 if fine else 4), 0.035), PLASTIC)

    def back(u: float, v: float):  # u: up, v: across
        t = (u + 1) / 2
        crown = 0.06 * (1 - v * v) * t
        wide = 0.50 + 0.03 * math.sin(math.pi * t) - 0.05 * t * t
        return (-0.55 - 0.20 * t - 0.07 * (1 - v * v) + 0.05 * t * t, wide * v, SEAT - 0.02 + (BACK - SEAT - 0.06) * t + crown)

    cols = 26 if fine else 9
    rows_ = [-1, -0.82, -0.64, -0.60, -0.3, 0.0, 0.3, 0.56, 0.60, 0.74, 0.88, 1] if fine else [-1, -0.6, 0.6, 1]
    if fine:
        slots = {(i, j) for i in range(3, 8) for j in range(3, cols - 3) if (j - 3) % 4 in (1, 2)}
    else:
        slots = {(1, j) for j in (1, 3, 5, 7)}
    m.add(_slab(back, rows_, span(-1, 1, cols), 0.032, slots), PLASTIC)

    for s in (-1, 1):
        # Legs are bent sheets in life; from any side they read as an open angle.
        for x0, x1, lean in ((0.56, 0.70, 1), (-0.50, -0.72, -1)):
            for wx, wy, dx, dy in ((0.13, 0.03, -lean * 0.055, 0.0), (0.03, 0.12, 0.0, -s * 0.05)):
                bm = box((1, 1, 1), (0, 0, 0.5))
                if fine:
                    bmesh.ops.bevel(bm, geom=[e for e in bm.edges if abs(e.verts[0].co.z - e.verts[1].co.z) > 0.5], offset=0.18 * min(wx, wy) / max(wx, wy) + 0.05, segments=2, profile=0.5, affect="EDGES")
                for v in bm.verts:
                    t = v.co.z
                    narrow = 0.72 + 0.28 * t
                    v.co = Vector((x1 + (x0 - x1) * t + dx * narrow + v.co.x * wx * narrow, s * (0.575 - 0.065 * t) + dy * narrow + v.co.y * wy * narrow, t * (SEAT - 0.005)))
                bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
                m.add(bm, PLASTIC)
        arm = [(0.52, s * 0.535, SEAT - 0.01), (0.50, s * 0.565, 0.66), (0.44, s * 0.58, 0.775), (0.32, s * 0.585, 0.82), (0.05, s * 0.58, 0.828), (-0.25, s * 0.565, 0.825), (-0.52, s * 0.53, 0.82), (-0.68, s * 0.49, 0.83)]
        if fine:
            for _ in range(2):
                pts = [arm[0]]
                for a, b in zip(arm, arm[1:]):
                    pts += [tuple(p * 0.75 + q * 0.25 for p, q in zip(a, b)), tuple(p * 0.25 + q * 0.75 for p, q in zip(a, b))]
                arm = pts + [arm[-1]]
        m.add(tube(arm, 0.055 if fine else 0.06, 12 if fine else 4, 0.45), PLASTIC)
    return m
