"""Gold: six 400-ounce bars, 3 + 2 + 1. A real bar is about 250 x 70 x 35 mm with sloping sides."""

import bmesh
import bpy
from mathutils import Matrix

from models.kit import Model, Surface, srgb

L, W, T = 1.52, 0.42, 0.25
GOLD = Surface(srgb("#f2b63c"), 1.0, 0.21)
SHADE = Surface(srgb("#c98a22"), 1.0, 0.38)


def _bar(detail: int) -> bmesh.types.BMesh:
    bm = bmesh.new()
    low = [bm.verts.new((x * L / 2, y * W / 2, 0)) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    top = [bm.verts.new((x * (L / 2 - 0.055), y * (W / 2 - 0.05), T)) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    bm.faces.new(low[::-1])
    lid = bm.faces.new(top)
    for k in range(4):
        n = (k + 1) % 4
        bm.faces.new((low[k], low[n], top[n], top[k]))
    if detail == 0:
        # Poured metal shrinks as it sets: the top face sinks slightly inside a raised lip.
        bmesh.ops.inset_region(bm, faces=[lid], thickness=0.035, depth=0.0)
        bmesh.ops.inset_region(bm, faces=[lid], thickness=0.03, depth=-0.010)
        hard = [e for e in bm.edges if e.calc_face_angle(0) > 0.6]
        bmesh.ops.bevel(bm, geom=hard, offset=0.018, segments=4, profile=0.5, affect="EDGES")
    return bm


def _stamp(text: str, size: float) -> bmesh.types.BMesh:
    """Struck lettering, standing 2 thousandths proud so that its walls catch the light."""
    curve = bpy.data.curves.new("stamp", "FONT")
    curve.body, curve.size, curve.extrude, curve.resolution_u = text, size, 0.0025, 2
    curve.align_x, curve.align_y = "CENTER", "CENTER"
    ob = bpy.data.objects.new("stamp", curve)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.update()
    bm = bmesh.new()
    bm.from_mesh(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh())
    bpy.data.objects.remove(ob)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-5)
    return bm


def build(detail: int) -> Model:
    m = Model()
    if detail == 2:
        bm = bmesh.new()
        a = [bm.verts.new((x * 0.76, y * 0.63, 0)) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        b = [bm.verts.new((x * 0.7, y * 0.18, 3 * T)) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        for k in range(4):
            n = (k + 1) % 4
            bm.faces.new((a[k], a[n], b[n], b[k]))
        bm.faces.new(b)
        m.add(bm, GOLD)
        return m
    nudge = [(0.0, 0.0), (0.02, 0.012), (-0.015, -0.01), (0.03, 0.02), (-0.02, -0.014), (0.012, 0.03)]
    i = 0
    for layer in range(3):
        for k in range(3 - layer):
            dx, turn = nudge[i]
            at = Matrix.Translation((dx, (k - (2 - layer) / 2) * (W + 0.006), layer * (T + 0.001))) @ Matrix.Rotation(turn, 4, "Z")
            m.add(_bar(detail), GOLD, at)
            if detail == 0:
                for x, text, size in ((-0.44, "999.9", 0.15), (0.32, f"N 40{i}7{2 + i}", 0.1)):
                    m.add(_stamp(text, size), SHADE, at @ Matrix.Translation((x, 0, T - 0.009)))
            i += 1
    return m
