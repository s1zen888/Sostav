"""Electronics: a processor with a steel lid on a green board, rows of gold legs around it."""

import math

from mathutils import Matrix

from models.kit import Model, Surface, box, extrude, lathe, oval, srgb, tube

BOARD = Surface(srgb("#1f6b45"), 0.0, 0.38)
TRACE = Surface(srgb("#3c9a68"), 0.0, 0.35)
EDGE = Surface(srgb("#b79b5a"), 0.0, 0.7)
BODY = Surface(srgb("#1a1b1d"), 0.0, 0.5)
LID = Surface(srgb("#c3c8ca"), 1.0, 0.3)
GOLD = Surface(srgb("#e0b04a"), 1.0, 0.28)
TINNED = Surface(srgb("#c9cccd"), 1.0, 0.35)
CERAMIC = Surface(srgb("#a98a62"), 0.0, 0.45)

L, W, T = 1.60, 1.10, 0.07
CHIP, CX = 0.70, -0.24


def _leg(m: Model, at: Matrix, top: float) -> None:
    """Gull-wing leg: out of the body, down, and flat on its pad."""
    w = 0.026
    line = [(0.0, top), (0.045, top), (0.066, T + 0.020), (0.115, T + 0.018), (0.115, T + 0.004), (0.054, T + 0.004), (0.034, top - 0.018), (0.0, top - 0.018)]
    bm = extrude([(x, z) for x, z in line], w)
    m.add(bm, GOLD, at @ Matrix.Translation((0, w / 2, 0)) @ Matrix.Rotation(math.pi / 2, 4, "X"))


def build(detail: int) -> Model:
    m = Model(sharp=35)
    if detail == 2:
        m.add(box((1.6, 1.1, 0.24), (0, 0, 0.12)), Surface(srgb("#2f7a55"), 0.1, 0.4))
        return m
    fine = detail == 0
    board = [(x, y) for x, y in oval(L / 2, W / 2, 48 if fine else 12, 14)]
    m.add(extrude(board, T, 0.006 if fine else 0), BOARD)
    h = T + 0.17
    chip = Matrix.Translation((CX, 0, 0))
    m.add(box((CHIP, CHIP, 0.135), (0, 0, T + 0.025 + 0.0675), 0.016 if fine else 0, 1), BODY, chip)
    lid = [(x, y) for x, y in oval(CHIP * 0.395, CHIP * 0.395, 40 if fine else 8, 9 if fine else 40)]
    if fine:
        m.add(extrude([(x * 1.13, y * 1.13) for x, y in lid], 0.012, 0.004), LID, chip @ Matrix.Translation((0, 0, h - 0.012)))
    m.add(extrude(lid, 0.045, 0.012 if fine else 0, 3), LID, chip @ Matrix.Translation((0, 0, h - 0.004)))
    if fine:
        m.add(lathe([(0.018, 0), (0.018, 0.002), (0, 0.002)], 16), Surface(srgb("#d8d8d2"), 0.0, 0.6), chip @ Matrix.Translation((-CHIP * 0.45, -CHIP * 0.45, h - 0.010)))
    count = 13 if fine else 6
    for side in range(4):
        turn = chip @ Matrix.Rotation(side * math.pi / 2, 4, "Z")
        for k in range(count):
            y = (k - (count - 1) / 2) * CHIP * 0.90 / (count - 1)
            if fine:
                m.add(box((0.09, 0.034, 0.003), (CHIP / 2 + 0.095, y, T + 0.0015)), TINNED, turn)
                _leg(m, turn @ Matrix.Translation((CHIP / 2 - 0.004, y, 0)), T + 0.095)
            else:
                m.add(box((0.12, 0.055, 0.06), (CHIP / 2 + 0.055, y, T + 0.03)), GOLD, turn)

    # The right side: a coil, two tall capacitors, a row of small parts and the edge connector.
    for y in (0.33, 0.05):
        at = Matrix.Translation((0.60, y, T))
        r = 0.105
        prof = [(r, 0), (r, 0.03), (r - 0.012, 0.04), (r - 0.012, 0.05), (r, 0.06), (r, 0.225), (r - 0.012, 0.24), (r - 0.03, 0.24), (r - 0.034, 0.234), (0, 0.234)]
        m.add(lathe(prof if fine else [(r, 0), (r, 0.24), (0, 0.24)], 32 if fine else 8), LID, at)
        if fine:
            m.add(lathe([(r + 0.0015, 0.065), (r + 0.002, 0.222)], 32), BODY, at)
    if fine:
        for i in range(6):
            for x, y, turn in ((0.36, -0.36 + 0.115 * i, 0), (-0.60 + 0.145 * i, 0.485, 1.5708), (-0.60 + 0.145 * i, -0.485, 1.5708)):
                if turn and i == 5:
                    continue
                at = Matrix.Translation((x, y, T)) @ Matrix.Rotation(turn, 4, "Z")
                m.add(box((0.05, 0.042, 0.034), (0, 0, 0.018), 0.003, 1), CERAMIC if (i + (turn > 0)) % 3 else BODY, at)
                for s in (-1, 1):
                    m.add(box((0.018, 0.045, 0.037), (s * 0.032, 0, 0.0185), 0.003, 1), TINNED, at)
        for k in range(11):  # traces fan out from the chip
            y = -0.27 + 0.054 * k
            m.add(tube([(CX + CHIP / 2 + 0.14, y, T + 0.001), (0.27, y, T + 0.001), (0.33, y * 1.25, T + 0.001), (0.47, y * 1.25, T + 0.001)], 0.0065, 4, 0.35), TRACE)
    n = 12 if fine else 5
    for k in range(n):
        m.add(box((0.12, 0.38 / n * 0.62 * 1.0, 0.006), (L / 2 - 0.075, -0.33 + (k - (n - 1) / 2) * 0.38 / n, T + 0.002)), GOLD)
    return m
