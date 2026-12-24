"""blender -b --factory-startup -P models/build_models.py -- [ids]   ->  data/work/models/<id>.glb"""

import importlib
import sys
from pathlib import Path

import bpy

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
IDS = tuple(sorted(f.stem for f in (ROOT / "models" / "goods").glob("[a-z]*.py")))


def main() -> None:
    args = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    out = ROOT / "data" / "work" / "models"
    out.mkdir(parents=True, exist_ok=True)
    for id_ in args or IDS:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        goods = importlib.import_module(f"models.goods.{id_}")
        for detail in range(3):
            ob = goods.build(detail).finish(f"lod{detail}")
            print(id_, ob.name, sum(len(p.vertices) - 2 for p in ob.data.polygons), "triangles", flush=True)
        bpy.ops.export_scene.gltf(
            filepath=str(out / f"{id_}.glb"), export_format="GLB", export_apply=True, export_yup=True,
            export_attributes=True, export_vertex_color="ACTIVE", export_all_vertex_colors=False,
            export_materials="NONE", export_texcoords=False, export_animations=False,
        )
    bpy.ops.wm.quit_blender()


main()
