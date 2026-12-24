"""blender -b --factory-startup -P models/preview.py -- <id>: close-up, angle and silhouette of a built model,
and the three levels of detail side by side in data/work/models/<id>-levels.png."""

import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parent.parent
id_ = sys.argv[sys.argv.index("--") + 1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(ROOT / "data" / "work" / "models" / f"{id_}.glb"))
sc = bpy.context.scene
lods = [next(o for o in sc.objects if o.name.startswith(f"lod{k}")) for k in range(3)]
ob = lods[0]
print(id_, [(a.name, a.domain, a.data_type) for a in ob.data.attributes if not a.name.startswith(".")])


def material(black: bool):
    m = bpy.data.materials.new("m")
    m.use_nodes = True
    nt, L = m.node_tree, m.node_tree.links
    out = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL")
    if black:
        e = nt.nodes.new("ShaderNodeEmission")
        e.inputs[0].default_value = (0, 0, 0, 1)
        L.new(e.outputs[0], out.inputs[0])
        return m
    b = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    c, s = nt.nodes.new("ShaderNodeAttribute"), nt.nodes.new("ShaderNodeAttribute")
    c.attribute_name, s.attribute_name = "Color", "_SURF"
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    L.new(c.outputs["Color"], b.inputs["Base Color"])
    L.new(s.outputs["Vector"], sep.inputs[0])
    L.new(sep.outputs[0], b.inputs["Metallic"])
    L.new(sep.outputs[1], b.inputs["Roughness"])
    return m


look = material(False)
for o in lods:
    o.data.materials.clear()
    o.data.materials.append(look)
w = bpy.data.worlds.new("w")
sc.world = w
w.use_nodes = True
bg = next(n for n in w.node_tree.nodes if n.type == "BACKGROUND")
bg.inputs[0].default_value = (0.03, 0.12, 0.125, 1)
for at, size, power in (((-4, -5, 7), 5, 700), ((6, 3, 3), 4, 260), ((-6, 4, 2), 3, 160)):
    d = bpy.data.lights.new("a", "AREA")
    d.size, d.energy = size, power
    o = bpy.data.objects.new("a", d)
    o.location = at
    o.rotation_euler = (-Vector(at)).to_track_quat("-Z", "Y").to_euler()
    sc.collection.objects.link(o)
cam = bpy.data.objects.new("c", bpy.data.cameras.new("c"))
sc.collection.objects.link(cam)
sc.camera = cam
sc.render.engine = "CYCLES"
sc.cycles.samples = 40
sc.cycles.use_denoising = True
sc.render.resolution_x, sc.render.resolution_y = 900, 640
sc.view_settings.view_transform = "AgX"
out = ROOT / "reports" / "models"
out.mkdir(parents=True, exist_ok=True)


def shoot(path: Path, at, aim, lens: float) -> None:
    cam.location = at
    cam.rotation_euler = (Vector(aim) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
    cam.data.lens = lens
    sc.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)


for k, o in enumerate(lods):
    o.location = (2.1 * k, 0.0, 0.0)
sc.render.resolution_x = 1500
shoot(ROOT / "data" / "work" / "models" / f"{id_}-levels.png", (2.1, -6.6, 4.6), (2.1, 0, 0.38), 40)
sc.render.resolution_x = 900
for o in lods[1:]:
    bpy.data.objects.remove(o)
shoot(out / f"{id_}-near.png", (1.5, -1.9, 1.75), (0.1, -0.1, 0.62), 50)
shoot(out / f"{id_}-angle.png", (2.9, -3.6, 2.7), (0, 0, 0.42), 58)
ob.data.materials[0] = material(True)
bg.inputs[0].default_value = (1, 1, 1, 1)
sc.cycles.samples = 4
shoot(out / f"{id_}-shape.png", (2.9, -3.6, 3.24), (0, 0, 0.42), 58)  # 35 degrees above the ground
