"""Coffee, tea, cocoa: three large roasted coffee beans."""

import math

from mathutils import Matrix, Vector
from mathutils.noise import noise

from models.kit import Model, Surface, ball, box, srgb

ROAST = Surface(srgb("#5b3319"), 0.0, 0.42)
SEAM = Surface(srgb("#a8794a"), 0.0, 0.8)
A, B, C = 0.60, 0.42, 0.36


def _bean(seg: int, rings: int):
    """Half-round body with a flat face up and an S-shaped furrow in it."""
    def shape(d: Vector) -> float:
        # d.x runs along the bean
        flat = -0.42 * max(0.0, d.z) ** 1.5
        line = 0.16 * math.sin(d.x * 3.0) * (1 - d.x * d.x)
        gap = (d.y - line) / 0.085
        cut = -0.40 * math.exp(-gap * gap) * (1 if d.z > 0 else 0) * min(1.0, max(0.0, d.z) * 3)
        return flat + cut + 0.018 * noise(d * 4)
    # poles on the ends of the bean, so that the furrow follows the mesh
    bm = ball((1, 1, 1), seg, rings)
    bm.transform(Matrix.Rotation(math.pi / 2, 4, "Y"))
    for v in bm.verts:
        d = v.co.normalized()
        f = 1 + shape(d)
        v.co = Vector((d.x * A * (1 + (f - 1) * 0.25), d.y * B * (1 + (f - 1) * 0.12), d.z * C * f))
    return bm


def _colour(p: Vector) -> Surface:
    x, y = p.x / A, p.y / B
    line = 0.16 * math.sin(x * 3.0) * (1 - x * x)
    return SEAM if p.z > 0 and abs(y - line) < 0.05 and abs(x) < 0.93 and p.z < 0.14 * (1 - x * x) else ROAST


def build(detail: int) -> Model:
    m = Model(sharp=80 if detail < 2 else 38)
    if detail == 2:
        m.add(box((1.5, 1.24, 0.5), (0, 0, 0.25)), ROAST)
        return m
    seg, rings = (64, 34) if detail == 0 else (16, 8)
    lie = lambda x, y, z, turn, tilt, roll: Matrix.Translation((x, y, z)) @ Matrix.Rotation(turn, 4, "Z") @ Matrix.Rotation(tilt, 4, "Y") @ Matrix.Rotation(roll, 4, "X")
    for at in (lie(-0.10, -0.42, 0.355, 0.12, 0.0, 0.14), lie(-0.18, 0.42, 0.355, -0.35, 0.02, -0.2), lie(0.26, 0.05, 0.71, 1.25, -0.16, 0.22)):
        m.add(_bean(seg, rings), _colour if detail == 0 else ROAST, at)
    return m
