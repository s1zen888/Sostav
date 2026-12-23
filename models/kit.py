"""Small modelling kit: closed parts with per-vertex surface data, joined into one mesh.

Every vertex carries
  Color  rgb  base colour, linear
  _SURF  xyz  metalness, roughness, wear (how exposed the edge is to rubbing)
  _MASK  xyz  ambient occlusion, tint (1 = the shader may recolour it per item), liquid
The web shader adds grain and scratches from these, so no image textures are needed.
"""

import math
from dataclasses import dataclass, field

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree


def srgb(hex_: str) -> tuple[float, float, float]:
    v = [int(hex_[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in v)


@dataclass(frozen=True)
class Surface:
    colour: tuple[float, float, float]
    metal: float
    rough: float
    tint: float = 0.0
    liquid: float = 0.0


@dataclass
class Model:
    verts: list = field(default_factory=list)
    faces: list = field(default_factory=list)
    surf: list = field(default_factory=list)

    def add(self, bm: bmesh.types.BMesh, s: Surface, at: Matrix | None = None) -> None:
        if at is not None:
            bm.transform(at)
        bm.normal_update()
        bm.verts.index_update()
        base = len(self.verts)
        self.verts += [v.co.copy() for v in bm.verts]
        self.faces += [[base + v.index for v in f.verts] for f in bm.faces]
        self.surf += [s] * len(bm.verts)
        bm.free()

    def finish(self, name: str, sharp_deg: float = 38) -> bpy.types.Object:
        me = bpy.data.meshes.new(name)
        me.from_pydata(self.verts, [], self.faces)
        me.validate()
        me.shade_smooth()
        me.set_sharp_from_angle(angle=math.radians(sharp_deg))
        ob = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(ob)
        ob.modifiers.new("Triangulate", "TRIANGULATE").min_vertices = 5
        wn = ob.modifiers.new("WeightedNormal", "WEIGHTED_NORMAL")
        wn.keep_sharp = True

        ao, wear = occlusion(me), convexity(me)
        n = len(me.vertices)
        col, surf, mask = np.ones((n, 4), "f4"), np.zeros((n, 3), "f4"), np.zeros((n, 3), "f4")
        for i, s in enumerate(self.surf):
            col[i, :3] = s.colour
            surf[i] = s.metal, s.rough, wear[i]
            mask[i] = ao[i], s.tint, s.liquid
        me.color_attributes.new("Color", "FLOAT_COLOR", "POINT").data.foreach_set("color", col.ravel())
        me.attributes.new("_SURF", "FLOAT_VECTOR", "POINT").data.foreach_set("vector", surf.ravel())
        me.attributes.new("_MASK", "FLOAT_VECTOR", "POINT").data.foreach_set("vector", mask.ravel())
        me.color_attributes.active_color_index = 0
        me.color_attributes.render_color_index = 0
        return ob


def _hemisphere(n: int) -> list[Vector]:
    out = []
    for i in range(n):  # cosine-weighted spiral
        r, a = math.sqrt((i + 0.5) / n), i * math.pi * (3 - math.sqrt(5))
        out.append(Vector((r * math.cos(a), r * math.sin(a), math.sqrt(1 - r * r))))
    return out


def occlusion(me: bpy.types.Mesh, rays: int = 96, reach: float = 0.7) -> list[float]:
    """Share of the sky each vertex sees, with a floor at z = 0."""
    tree = BVHTree.FromPolygons([v.co for v in me.vertices], [p.vertices for p in me.polygons])
    dirs, out = _hemisphere(rays), []
    for v in me.vertices:
        n = v.normal
        rot = Vector((0, 0, 1)).rotation_difference(n).to_matrix()
        origin, open_ = v.co + n * 0.004, 0.0
        for d in dirs:
            w = rot @ d
            hit = tree.ray_cast(origin, w, reach)[3]
            if w.z < -1e-4:
                floor = max(0.0, origin.z) / -w.z
                hit = min(hit, floor) if hit is not None else (floor if floor < reach else None)
            open_ += 1.0 if hit is None else (hit / reach) ** 1.5 * 0.8
        out.append(min(1.0, open_ / rays))
    return out


def convexity(me: bpy.types.Mesh) -> list[float]:
    bm = bmesh.new()
    bm.from_mesh(me)
    out = []
    for v in bm.verts:
        a = [e.calc_face_angle_signed(0.0) for e in v.link_edges if len(e.link_faces) == 2]
        out.append(min(1.0, max(0.0, max(a, default=0.0) / math.radians(40))))
    bm.free()
    return out


# ---- parts ----------------------------------------------------------------

def lathe(profile: list[tuple[float, float]], seg: int, wobble=None) -> bmesh.types.BMesh:
    """Turn (radius, z) points around Z; a radius of 0 closes the shape. Points run bottom to top on the outside."""
    bm = bmesh.new()
    rings = []
    for r, z in profile:
        if r <= 1e-6:
            rings.append([bm.verts.new((0, 0, z))])
            continue
        ring = []
        for k in range(seg):
            a = 2 * math.pi * k / seg
            dr, dz = wobble(a, r, z) if wobble else (0.0, 0.0)
            ring.append(bm.verts.new(((r + dr) * math.cos(a), (r + dr) * math.sin(a), z + dz)))
        rings.append(ring)
    for a, b in zip(rings, rings[1:]):
        for k in range(seg):
            m = (k + 1) % seg
            if len(a) == 1:
                bm.faces.new((a[0], b[m], b[k]))
            elif len(b) == 1:
                bm.faces.new((a[k], a[m], b[0]))
            else:
                bm.faces.new((a[k], a[m], b[m], b[k]))
    return bm


def box(size, centre=(0, 0, 0), bevel: float = 0.0, segments: int = 2) -> bmesh.types.BMesh:
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bm.transform(Matrix.Translation(centre) @ Matrix.Diagonal((*size, 1)))
    if bevel:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=segments, profile=0.5, affect="EDGES")
    return bm


def rod(a, b, r: float, seg: int = 10) -> bmesh.types.BMesh:
    a, b = Vector(a), Vector(b)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r, depth=(b - a).length)
    bm.transform(Matrix.Translation((a + b) / 2) @ Vector((0, 0, 1)).rotation_difference(b - a).to_matrix().to_4x4())
    return bm


def sheet(path: list[tuple[float, float]], z0: float, z1: float) -> bmesh.types.BMesh:
    """Vertical sheet standing on a path in plan; it faces right of the walking direction."""
    bm = bmesh.new()
    low = [bm.verts.new((x, y, z0)) for x, y in path]
    top = [bm.verts.new((x, y, z1)) for x, y in path]
    for k in range(len(path) - 1):
        bm.faces.new((low[k], low[k + 1], top[k + 1], top[k]))
    return bm


def band(path: list[tuple[float, float]], z: float, width: float, thick: float) -> bmesh.types.BMesh:
    """Closed steel strap around a convex counter-clockwise path."""
    bm = bmesh.new()
    n = len(path)
    rings = []
    for grow, dz in ((0, -width / 2), (thick, -width / 2), (thick, width / 2), (0, width / 2)):
        ring = []
        for k, (x, y) in enumerate(path):
            (px, py), (qx, qy) = path[k - 1], path[(k + 1) % n]
            nrm = Vector((qy - py, px - qx)).normalized()
            ring.append(bm.verts.new((x + nrm.x * grow, y + nrm.y * grow, z + dz)))
        rings.append(ring)
    for a, b in zip(rings, rings[1:]):
        for k in range(n):
            m = (k + 1) % n
            bm.faces.new((a[k], a[m], b[m], b[k]))
    return bm
