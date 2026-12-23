"""Everything else: a 20-foot ISO container, 6058 x 2438 x 2591 mm. The paint is recoloured per item."""

from mathutils import Matrix

from models.kit import Model, Surface, box, rod, sheet, srgb

S = 1.84 / 6.058
L, W, H = 6.058 * S, 2.438 * S, 2.591 * S
PAINT = Surface(srgb("#b9bcb6"), 0.0, 0.5, tint=1.0)
FRAME = Surface(srgb("#a9aca6"), 0.0, 0.46, tint=1.0)
STEEL = Surface(srgb("#9a9c9b"), 1.0, 0.4)
RUBBER = Surface(srgb("#1b1c1c"), 0.0, 0.8)
WOOD = Surface(srgb("#6d5136"), 0.0, 0.85)
POST, RAIL = 0.16 * S, 0.12 * S


def _wave(length: float, waves: int, depth: float) -> list[tuple[float, float]]:
    """Trapezoidal corrugation along x, from -length/2 to length/2, sinking to y = +depth."""
    p, step = [(-length / 2, 0.0)], length / waves
    for k in range(waves):
        x = -length / 2 + k * step
        p += [(x + 0.26 * step, 0.0), (x + 0.5 * step, depth), (x + 0.76 * step, depth), (x + step, 0.0)]
    return p


def build(detail: int) -> Model:
    m = Model()
    if detail == 2:
        m.add(box((L, W, H), (0, 0, H / 2)), PAINT)
        return m
    bev = 0.006 if detail == 0 else 0.0
    side, front, roof = (21, 8, 19) if detail == 0 else (10, 4, 0)
    z0, z1 = 0.13 * S, H - RAIL * 0.7
    inner_l, inner_w = L - 2 * POST, W - 2 * POST

    for s in (-1, 1):
        turn = Matrix.Identity(4) if s < 0 else Matrix.Rotation(3.14159265, 4, "Z")
        m.add(sheet(_wave(inner_l, side, 0.036 * S * 1.5), z0, z1), PAINT, turn @ Matrix.Translation((0, -W / 2 + 0.012, 0)))
        m.add(box((inner_l, 0.06 * S * 1.6, RAIL), (0, s * (W / 2 - 0.0145), H - RAIL / 2), bev), FRAME)
        m.add(box((inner_l, 0.06 * S * 1.6, 0.17 * S), (0, s * (W / 2 - 0.0145), 0.085 * S), bev), FRAME)
    m.add(sheet(_wave(inner_w, front, 0.045 * S * 1.5), z0, z1), PAINT, Matrix.Rotation(-1.57079633, 4, "Z") @ Matrix.Translation((0, -L / 2 + 0.012, 0)))
    for s in (-1, 1):
        m.add(box((POST * 0.7, inner_w, RAIL), (s * (L / 2 - POST * 0.36), 0, H - RAIL / 2), bev), FRAME)
        m.add(box((POST * 0.7, inner_w, 0.17 * S), (s * (L / 2 - POST * 0.36), 0, 0.085 * S), bev), FRAME)
        for t in (-1, 1):
            m.add(box((POST, POST, H - 0.03), (s * (L / 2 - POST / 2 - 0.002), t * (W / 2 - POST / 2 - 0.002), H / 2), bev), FRAME)
            if detail == 0:
                for z in (0.059 * S, H - 0.059 * S):  # corner castings with their lifting holes
                    c = (s * (L / 2 - 0.089 * S), t * (W / 2 - 0.081 * S))
                    m.add(box((0.178 * S, 0.162 * S, 0.118 * S), (*c, z), 0.005, 3), STEEL)
                    m.add(box((0.079 * S, 0.004, 0.058 * S), (c[0], t * (W / 2 + 0.0002), z), 0.0), RUBBER)
                    m.add(box((0.004, 0.064 * S, 0.058 * S), (s * (L / 2 + 0.0002), c[1], z), 0.0), RUBBER)
                    if z > H / 2:
                        m.add(box((0.1 * S, 0.06 * S, 0.004), (*c, H + 0.0002), 0.0), RUBBER)
    if roof:
        for_roof = sheet(_wave(inner_l, roof, 0.03 * S), -inner_w / 2 - 0.02, inner_w / 2 + 0.02)
        m.add(for_roof, PAINT, Matrix.Translation((0, 0, H - 0.012)) @ Matrix.Rotation(-1.57079633, 4, "X"))
    else:
        m.add(box((inner_l + 0.02, inner_w + 0.04, 0.02), (0, 0, H - 0.022)), PAINT)
    m.add(box((inner_l, inner_w, 0.02), (0, 0, 0.15 * S)), WOOD)

    x = L / 2 - 0.030
    dw = inner_w / 2 - 0.004
    for t in (-1, 1):  # doors
        y = t * (inner_w / 4)
        m.add(box((0.018, dw, z1 - z0 - 0.008), (x, y, (z0 + z1) / 2), bev), PAINT)
        if detail:
            continue
        for k in range(3):  # pressed panels
            zc = z0 + (k + 0.5) * (z1 - z0) / 3
            m.add(box((0.010, dw * 0.80, (z1 - z0) / 3 * 0.66), (x + 0.0085, y, zc), 0.004, 2), PAINT)
        m.add(box((0.02, 0.006, z1 - z0), (x + 0.002, t * (inner_w / 2 - 0.001), (z0 + z1) / 2)), RUBBER)
        for off in (-0.28, 0.24):  # locking rods with keepers, guides and handles
            yy, xx = y + off * dw * t, x + 0.024
            m.add(rod((xx, yy, 0.06 * S), (xx, yy, H - 0.05 * S), 0.0062, 12), STEEL)
            for z in (0.085 * S, H - 0.075 * S):
                m.add(box((0.02, 0.034, 0.02), (xx - 0.002, yy, z), 0.003), STEEL)
            for f in (0.22, 0.5, 0.78):
                m.add(box((0.014, 0.03, 0.014), (xx - 0.006, yy, z0 + f * (z1 - z0)), 0.003), STEEL)
            zh = z0 + 0.36 * (z1 - z0)
            m.add(box((0.007, 0.115, 0.013), (xx + 0.006, yy - 0.05 * t, zh), 0.003), STEEL)
            m.add(box((0.014, 0.022, 0.028), (xx - 0.004, yy - 0.098 * t, zh), 0.003), STEEL)
        for f in (0.08, 0.36, 0.64, 0.92):  # hinges
            m.add(rod((x + 0.012, t * (inner_w / 2 + 0.004), z0 + f * (z1 - z0) - 0.015), (x + 0.012, t * (inner_w / 2 + 0.004), z0 + f * (z1 - z0) + 0.015), 0.008, 10), STEEL)
    return m
