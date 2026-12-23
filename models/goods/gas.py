"""Gas: three 50-litre household cylinders with collars and valves, white with an orange band."""

import math

from mathutils import Matrix

from models.kit import Model, Surface, lathe, rod, srgb

R, H = 0.4, 0.98
SPREAD = 2 * (R + 0.006) / math.sqrt(3)
WHITE = Surface(srgb("#d9dcd8"), 0.0, 0.32)
BAND = Surface(srgb("#c8622a"), 0.0, 0.34)
BRASS = Surface(srgb("#c39a4e"), 1.0, 0.3)
STEEL = Surface(srgb("#8b8e8e"), 1.0, 0.42)


def build(detail: int) -> Model:
    m = Model()
    if detail == 2:
        m.add(lathe([(0.84, 0.0), (0.84, 0.86), (0.0, 1.0)], 6), WHITE)
        return m
    seg = 44 if detail == 0 else 10
    arc = 7 if detail == 0 else 2
    dome = lambda z, up: [(R - 0.17 + 0.17 * math.cos(a), z + up * 0.17 * math.sin(a)) for a in (math.pi / 2 * k / arc for k in range(arc + 1))]
    for k in range(3):
        c = 2 * math.pi * k / 3  # towards the corners of the hexagon
        at = Matrix.Translation((SPREAD * math.cos(c), SPREAD * math.sin(c), 0)) @ Matrix.Rotation(2.2 * k + 0.5, 4, "Z")
        top = 0.78
        body = [(0.0, 0.05)] + dome(0.22, -1)[::-1]
        if detail == 0:
            m.add(lathe([(R * 0.72, 0.0), (R * 0.76, 0.0), (R * 0.76, 0.1), (R * 0.72, 0.1)], seg), STEEL, at)
            m.add(lathe(body + [(R, 0.48), (R + 0.004, 0.486), (R + 0.004, 0.5), (R, 0.506), (R, 0.56)], seg), WHITE, at)
            m.add(lathe([(R, 0.56), (R + 0.001, 0.562), (R + 0.001, 0.668), (R, 0.67)], seg), BAND, at)
            m.add(lathe([(R, 0.67)] + dome(0.7, 1) + [(0.075, 0.88), (0.07, 0.9), (0.0, 0.9)], seg), WHITE, at)
            # collar: a rolled ring on a shroud that shields the valve
            m.add(lathe([(0.235, 0.855), (0.235, 1.09), (0.245, 1.105), (0.232, 1.115), (0.218, 1.1), (0.222, 0.86)], seg), WHITE, at)
            m.add(rod((0, 0, 0.88), (0, 0, 1.0), 0.045, 12), BRASS, at)
            m.add(rod((-0.1, 0, 0.965), (0.05, 0, 0.965), 0.026, 10), BRASS, at)
            m.add(lathe([(0.0, 1.0), (0.062, 1.0), (0.07, 1.012), (0.07, 1.035), (0.058, 1.045), (0.0, 1.045)], 18), STEEL, at)
        else:
            m.add(lathe(body[1:] + [(R, 0.56)], seg), WHITE, at)
            m.add(lathe([(R, 0.56), (R, 0.67)], seg), BAND, at)
            m.add(lathe([(R, 0.67)] + dome(0.7, 1) + [(0.0, 0.9)], seg), WHITE, at)
            m.add(lathe([(0.235, 0.86), (0.235, 1.11), (0.215, 1.11), (0.215, 0.88)], 8), WHITE, at)
    return m
