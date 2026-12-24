"""Meat and fish: a whole red snapper on a box of crushed ice."""

import math
import random

from mathutils import Matrix, Vector

import bmesh

from models.kit import Model, Surface, ball, box, loft, lump, srgb, tube

BOX = Surface(srgb("#eef0ee"), 0.0, 0.7)
ICE = Surface(srgb("#dfeaf0"), 0.0, 0.16)
FIN = Surface(srgb("#c4553f"), 0.0, 0.45)
EYE = Surface(srgb("#0b0b0c"), 0.0, 0.1)
RING = Surface(srgb("#e0a53a"), 0.0, 0.25)
GILL = Surface(srgb("#a8402f"), 0.0, 0.4)

BACK, SIDE, BELLY = (srgb(c) for c in ("#c4503f", "#e08b78", "#f3d9cf"))

# along the fish from the mouth: half height above the axis, below it, half thickness
BODY = [(0.90, 0.015, 0.015, 0.012), (0.87, 0.05, 0.045, 0.04), (0.78, 0.115, 0.09, 0.075), (0.66, 0.185, 0.14, 0.105), (0.50, 0.245, 0.185, 0.13),
        (0.30, 0.275, 0.215, 0.145), (0.08, 0.265, 0.215, 0.14), (-0.14, 0.22, 0.185, 0.12), (-0.34, 0.155, 0.135, 0.09), (-0.50, 0.095, 0.09, 0.055),
        (-0.62, 0.068, 0.066, 0.035), (-0.70, 0.075, 0.075, 0.022)]


def _skin(p: Vector) -> Surface:
    """Red back, pink side, pale belly, with rows of scales; the fish lies on its side, so y is its height."""
    t = min(1.0, max(0.0, (p.y + 0.20) / 0.42))
    a, b, k = (BELLY, SIDE, t / 0.45) if t < 0.45 else (SIDE, BACK, (t - 0.45) / 0.55)
    c = [x + (y - x) * k for x, y in zip(a, b)]
    scale = 0.90 + 0.10 * math.sin(p.x * 70) * math.sin(p.y * 70 + p.x * 20)
    return Surface(tuple(v * scale for v in c), 0.0, 0.27)


def _ring(x: float, up: float, low: float, thick: float, n: int) -> list[tuple[float, float, float]]:
    out = []
    for k in range(n):
        a = 2 * math.pi * k / n
        y, z = math.cos(a), math.sin(a)
        out.append((x, y * (up if y > 0 else low), thick * math.copysign(abs(z) ** 0.85, z)))
    return out


def _fin(root: list[tuple[float, float]], tip: list[tuple[float, float]], z: float, thick: float, rays: bool):
    """Web between two lines; with rays every second spoke stands proud and the edge is notched."""
    n = len(root)
    top, low = [], []
    for k, (a, b) in enumerate(zip(root, tip)):
        notch = 0.06 if rays and k % 2 else 0.0
        b = (b[0] + (a[0] - b[0]) * notch * 1.5, b[1] + (a[1] - b[1]) * notch * 1.5)
        lift = thick * (1.0 if not rays or k % 2 == 0 else 0.35)
        top.append(((*a, z + lift), (*b, z + lift * 0.4)))
        low.append(((*a, z - lift), (*b, z - lift * 0.4)))
    bm = bmesh.new()
    v = [[[bm.verts.new(p) for p in pair] for pair in side] for side in (top, low)]
    for k in range(n - 1):
        bm.faces.new((v[0][k][0], v[0][k][1], v[0][k + 1][1], v[0][k + 1][0]))
        bm.faces.new((v[1][k][0], v[1][k + 1][0], v[1][k + 1][1], v[1][k][1]))
        bm.faces.new((v[0][k][1], v[1][k][1], v[1][k + 1][1], v[0][k + 1][1]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return bm


def _line(points: list[tuple[float, float]], n: int) -> list[tuple[float, float]]:
    out = []
    for k in range(n):
        t = k / (n - 1) * (len(points) - 1)
        i = min(int(t), len(points) - 2)
        (ax, ay), (bx, by) = points[i], points[i + 1]
        out.append((ax + (bx - ax) * (t - i), ay + (by - ay) * (t - i)))
    return out


def build(detail: int) -> Model:
    m = Model(sharp=50 if detail < 2 else 38)
    pink = Surface(srgb("#dc7d69"), 0.0, 0.35)
    if detail == 2:
        m.add(box((1.66, 0.98, 0.5), (0, 0, 0.25)), pink)
        return m
    L, W, H, T = 1.24, 1.04, 0.24, 0.055  # shallow and short, so that the fish hangs over both ends
    bev = 0.018 if detail == 0 else 0
    for s in (-1, 1):
        m.add(box((L, T, H), (0, s * (W - T) / 2, H / 2), bev), BOX)
        m.add(box((T, W - 2 * T + 0.01, H), (s * (L - T) / 2, 0, H / 2), bev), BOX)
    m.add(box((L - T, W - T, 0.2), (0, 0, 0.105)), ICE)

    rnd = random.Random(5)
    nx, ny = (13, 11) if detail == 0 else (6, 4)
    for i in range(nx):
        for j in range(ny):
            x = (i + 0.5 + rnd.uniform(-0.35, 0.35)) / nx * (L - 2 * T - 0.08) - (L - 2 * T - 0.08) / 2
            y = (j + 0.5 + rnd.uniform(-0.35, 0.35)) / ny * (W - 2 * T - 0.08) - (W - 2 * T - 0.08) / 2
            r = rnd.uniform(0.05, 0.075) if detail == 0 else 0.12
            m.add(lump(rnd, r, 9 if detail == 0 else 6), ICE, Matrix.Translation((x, y, 0.225 + rnd.uniform(-0.01, 0.03) + 0.12 * (1 - (2 * y / W) ** 2) * (1 - (2 * x / L) ** 2))))

    n = 28 if detail == 0 else 8
    cut = 3 if detail == 0 else 1
    rows = []
    for a, b in zip(BODY, BODY[1:]):
        rows += [tuple(p + (q - p) * t / cut for p, q in zip(a, b)) for t in range(cut)]
    rows.append(BODY[-1])
    if detail:
        rows = rows[::2] + [rows[-1]]
    lie = Matrix.Translation((0.03, -0.02, 0.50)) @ Matrix.Rotation(0.16, 4, "Z") @ Matrix.Rotation(-0.10, 4, "X") @ Matrix.Diagonal((1.03, 1.2, 1.15, 1.0))
    m.add(loft([_ring(*r, n) for r in rows]), _skin, lie)
    fine = detail == 0
    pts = 15 if fine else 4
    tail = _fin(_line([(-0.68, 0.075), (-0.70, 0.0), (-0.68, -0.075)], pts), _line([(-0.95, 0.27), (-0.86, 0.09), (-0.83, 0.0), (-0.86, -0.09), (-0.95, -0.27)], pts), 0.0, 0.014, fine)
    m.add(tail, FIN, lie)
    back = _fin(_line([(0.44, 0.245), (0.30, 0.265), (0.08, 0.255), (-0.14, 0.21), (-0.36, 0.145)], pts), _line([(0.34, 0.36), (0.18, 0.415), (0.0, 0.385), (-0.18, 0.32), (-0.44, 0.25)], pts), 0.0, 0.014, fine)
    m.add(back, FIN, lie)
    if fine:
        m.add(_fin(_line([(-0.16, -0.17), (-0.40, -0.115)], 9), _line([(-0.22, -0.30), (-0.46, -0.20)], 9), 0.0, 0.012, True), FIN, lie)
        m.add(_fin(_line([(0.34, -0.20), (0.20, -0.205)], 7), _line([(0.20, -0.33), (0.10, -0.29)], 7), 0.0, 0.012, True), FIN, lie)
        m.add(_fin(_line([(0.40, -0.02), (0.38, -0.10)], 9), _line([(0.17, 0.03), (0.14, -0.07), (0.20, -0.12)], 9), 0.143, 0.007, True), FIN, lie @ Matrix.Rotation(-0.04, 4, "Y"))
        gill = []  # edge of the gill cover, a crease along the cheek
        for k in range(17):
            t = k / 16 * 2 - 1
            x, y = 0.50 - 0.085 * (1 - t * t), 0.165 * t + 0.02
            z = 0.139 * math.sqrt(max(0.0, 1 - (y / (0.245 if y > 0 else 0.185)) ** 2)) ** 0.85
            gill.append((x, y, z + 0.002))
        m.add(tube(gill, [0.002 + 0.007 * math.sin(math.pi * k / 16) for k in range(17)], 6, 0.8), GILL, lie)
        m.add(ball((0.046, 0.046, 0.020), 18, 8), RING, lie @ Matrix.Translation((0.685, 0.055, 0.092)))
        m.add(ball((0.030, 0.030, 0.020), 16, 8), EYE, lie @ Matrix.Translation((0.685, 0.055, 0.101)))
    else:
        m.add(ball((0.05, 0.05, 0.03), 6, 2), EYE, lie @ Matrix.Translation((0.685, 0.055, 0.09)))
    return m
