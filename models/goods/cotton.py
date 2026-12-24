"""Cotton: a pressed bale, 1400 x 530 x 800 mm in life; five straps bite in and the fibre swells between them."""

import math

from mathutils import Vector
from mathutils.noise import fractal, noise

from models.kit import Model, Surface, box, loft, srgb

L, W, H = 0.9, 0.53, 0.86  # half length, half width, height
STRAPS = 5
FIBRE = Surface(srgb("#efe8db"), 0.0, 0.95)
STRAP = Surface(srgb("#4b5a63"), 0.7, 0.45)


def _pinch(x: float) -> float:
    """1 in the middle of a swelling, 0 under a strap."""
    t = (x + 1) / 2 * STRAPS  # straps sit at t = 0.5, 1.5, …
    return abs(math.sin(math.pi * (t - 0.5))) ** 0.7


def _ring(x: float, n: int, grow: float, fluff: float) -> list[tuple[float, float, float]]:
    end = max(0.0, (abs(x) - 0.86) / 0.14)
    shrink = math.sqrt(max(0.0, 1 - end**2.4)) * 0.16 + 0.84
    swell = 0.075 * _pinch(x)
    out = []
    for k in range(n):
        a = 2 * math.pi * (k + 0.5) / n
        c, s = math.cos(a), math.sin(a)
        y = (W - 0.075 + swell) * math.copysign(abs(c) ** 0.42, c) * shrink + c * grow
        z = (H / 2 - 0.075 + swell) * math.copysign(abs(s) ** 0.42, s) * shrink + s * grow
        if fluff:
            p = Vector((x * 9, y * 9, z * 9))
            d = fluff * (0.55 * fractal(p, 1.0, 2.0, 3) + 0.5 * noise(p * 3.1)) * (0.25 + 0.75 * _pinch(x))
            y, z = y + c * d, z + s * d
        out.append((x * L, y, max(0.0, z + H / 2 - 0.006)))
    return out


def build(detail: int) -> Model:
    m = Model(sharp=60 if detail < 2 else 38)
    if detail == 2:
        m.add(box((1.66, 1.0, 0.8), (0, 0, 0.4)), FIBRE)
        return m
    stations, n, fluff = (96, 60, 0.03) if detail == 0 else (20, 14, 0.0)
    xs = [-1 + 2 * k / stations for k in range(stations + 1)]
    m.add(loft([_ring(x, n, 0.0, fluff) for x in xs]), FIBRE)
    for k in range(STRAPS):
        x = -1 + 2 * (k + 0.5) / STRAPS
        rows = ((-0.02, 0.0), (-0.02, 0.012), (0.02, 0.012), (0.02, 0.0)) if detail == 0 else ((-0.024, 0.012), (0.024, 0.012))
        ring = [_ring(x + dx, n, g + 0.004, 0.0) for dx, g in rows]
        flat = [[(x * L + dx * L, y, z) for _, y, z in r] for r, (dx, _) in zip(ring, rows)]
        m.add(loft(flat, caps=False), STRAP)
    return m
