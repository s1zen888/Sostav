"""python models/silhouettes.py -> reports/models/silhouettes.png: 22 black shapes without names, seen from 35 degrees.

Numbers follow a fixed shuffle, so the order does not give the answers away; they are printed here.
"""

import json
import random
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.image as image
import matplotlib.pyplot as plt

ROOT = Path(__file__).resolve().parent.parent
groups = json.loads((ROOT / "web" / "public" / "data" / "meta.json").read_text(encoding="utf-8"))["groups"]
ids = [g["id"] for g in groups]
random.Random(4).shuffle(ids)
fig, axes = plt.subplots(4, 6, figsize=(18, 10))
for ax in axes.flat:
    ax.axis("off")
for n, (ax, id_) in enumerate(zip(axes.flat, ids), 1):
    ax.imshow(image.imread(ROOT / "reports" / "models" / f"{id_}-shape.png")[20:610, 110:800])
    ax.set_title(str(n), fontsize=16, loc="left")
    print(n, id_)
fig.subplots_adjust(0.01, 0.01, 0.99, 0.95, 0.03, 0.12)
fig.savefig(ROOT / "reports" / "models" / "silhouettes.png", dpi=90)
