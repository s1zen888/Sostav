"""Other metals: aluminium ingots stacked crosswise, as smelters ship them."""

from mathutils import Matrix

from models.kit import Model, Surface, box, loft, srgb

LONG, WIDE, TALL, LAYERS, IN_ROW = 1.38, 0.31, 0.245, 4, 4
METAL = Surface(srgb("#cfd4d7"), 1.0, 0.33)
ROUGH = Surface(srgb("#b9bec1"), 1.0, 0.52)


def _ingot(detail: int) -> object:
    """Cast bar: narrower at the top, with lugs at the ends and a sunken face."""
    def ring(z: float, dx: float, dy: float, r: float = 0.02) -> list:
        x, y = LONG / 2 - dx, WIDE / 2 - dy
        if detail:
            return [(x, -y, z), (x, y, z), (-x, y, z), (-x, -y, z)]
        out = []
        for sx, sy in ((1, -1), (1, 1), (-1, 1), (-1, -1)):
            pts = [(x - r, y), (x - r * 0.3, y - r * 0.3), (x, y - r)]
            pts = pts if sx * sy > 0 else pts[::-1]
            pts = pts if sx > 0 or sy < 0 else pts
            out += [(sx * a, sy * b, z) for a, b in (pts[::-1] if sx * sy > 0 else pts[::-1])]
        return out
    if detail:
        return loft([ring(0, 0.02, 0.008), ring(TALL, 0.07, 0.04)])
    return loft([ring(0.0, 0.028, 0.016), ring(0.01, 0.02, 0.008), ring(0.05, 0.02, 0.008), ring(TALL - 0.02, 0.066, 0.036),
                 ring(TALL - 0.004, 0.072, 0.042), ring(TALL - 0.002, 0.10, 0.062), ring(TALL - 0.022, 0.13, 0.078)])


def build(detail: int) -> Model:
    m = Model(sharp=30)
    if detail == 2:
        m.add(box((1.38, 1.38, 0.9), (0, 0, 0.45)), METAL)
        return m
    step = (LONG - WIDE) / (IN_ROW - 1)
    for layer in range(LAYERS):
        for k in range(IN_ROW):
            shift = ((layer * 7 + k * 5) % 5 - 2) * 0.007  # nobody stacks perfectly
            at = Matrix.Rotation(1.5707963 * (layer % 2), 4, "Z") @ Matrix.Translation((shift, -(LONG - WIDE) / 2 + k * step, layer * TALL))
            m.add(_ingot(detail), METAL if (layer + k) % 3 else ROUGH, at)
    return m
