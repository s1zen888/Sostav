"""Iron ore and steel: three I-beams in red primer, strapped together; the cut ends are bare."""

from mathutils import Matrix

from models.kit import Model, Surface, box, loft, srgb

L = 0.80  # half length
H, B, WEB, FLANGE, ROOT = 0.50, 0.46, 0.055, 0.075, 0.045
PRIMER = Surface(srgb("#93402c"), 0.0, 0.55)
CUT = Surface(srgb("#a2a5a6"), 1.0, 0.38)
STRAP = Surface(srgb("#2b3033"), 1.0, 0.4)
TIMBER = Surface(srgb("#a98457"), 0.0, 0.85)


def _section(round_: bool) -> list[tuple[float, float]]:
    """Outline of the beam, counter-clockwise, centred on the axis."""
    h, b, w, f, r = H / 2, B / 2, WEB / 2, FLANGE, ROOT
    corner = [(b, h - f), (w + r, h - f), (w + r * 0.42, h - f - r * 0.12), (w + r * 0.12, h - f - r * 0.42), (w, h - f - r)] if round_ else [(b, h - f), (w, h - f)]
    right = [(y, -z) for y, z in corner] + [(y, z) for y, z in corner[::-1]]
    e = 0.012
    top = [(b, h - e), (b - e, h), (-b + e, h), (-b, h - e)] if round_ else [(b, h), (-b, h)]
    low = [(-y, -z) for y, z in top]
    return low + right + top + [(-y, -z) for y, z in right]


def _beam(detail: int, y: float, z: float, slide: float) -> list:
    s = _section(detail == 0)
    ends = (-L, -L + 0.004, L - 0.004, L) if detail == 0 else (-L, L)
    skin = loft([[(x + slide, y + a, z + b) for a, b in s] for x in ends], caps=False)
    parts = [(skin, PRIMER)]
    # The end face is split into web and flanges, so that light on it stays flat.
    for x in (-L + slide - 0.0005, L + slide + 0.0005):
        for size, dz in (((0.002, B - 0.004, FLANGE - 0.004), (H - FLANGE) / 2), ((0.002, B - 0.004, FLANGE - 0.004), -(H - FLANGE) / 2), ((0.002, WEB, H - 2 * FLANGE + 0.006), 0)):
            parts.append((box(size, (x, y, z + dz)), CUT))
    return parts


def build(detail: int) -> Model:
    m = Model()
    if detail == 2:
        m.add(box((1.64, 1.0, 0.78), (0, 0, 0.39)), PRIMER)
        return m
    low = 0.07
    z1, z2 = low + H / 2, low + H * 1.5 + 0.006
    for y, z, slide in ((-B / 2 - 0.012, z1, 0.02), (B / 2 + 0.012, z1, -0.025), (0.0, z2, 0.01)):
        for part, s in _beam(detail, y, z, slide):
            m.add(part, s)
    for x in (-0.52, 0.52):
        m.add(box((0.13, 1.02, low), (x, 0, low / 2), 0.006 if detail == 0 else 0), TIMBER)
    for x in (-0.36, 0.36):  # a strap pulled tight over the outer corners
        b, top, mid = B + 0.018, z2 + H / 2 + 0.004, z1 + H / 2 + 0.004
        hull = [(-b, low - 0.004), (b, low - 0.004), (b, mid), (B / 2 + 0.006, top), (-B / 2 - 0.006, top), (-b, mid)]
        rows = ((-0.022, 0.0), (-0.022, 0.009), (0.022, 0.009), (0.022, 0.0)) if detail == 0 else ((-0.026, 0.009), (0.026, 0.009))
        m.add(loft([[(x + dx, y * (1 + g), z + (g if z > 0.2 else -g)) for y, z in hull] for dx, g in rows], caps=False), STRAP)
    if detail == 0:  # bolt holes with bare rims
        for y in (-0.15, 0.15):
            for x in (-0.68, 0.68):
                m.add(loft([[(x + r * c, y + r * s, z2 + H / 2 + dz) for c, s in _circle] for r, dz in ((0.034, 0.0), (0.032, 0.0025), (0.024, 0.0025))], caps=False), CUT)
                m.add(loft([[(x + 0.024 * c, y + 0.024 * s, z2 + H / 2 + 0.001) for c, s in _circle], [(x, y, z2 + H / 2 + 0.001)]], caps=False), Surface(srgb("#0d0a09"), 0.0, 0.9))
    return m


def _ring() -> list[tuple[float, float]]:
    import math

    return [(math.cos(k * math.pi / 10), math.sin(k * math.pi / 10)) for k in range(20)]


_circle = _ring()
