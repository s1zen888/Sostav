"""Pictures for checking the map by eye: python -m pipeline.plot"""

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np

from pipeline.geo import land_cells, shape, slots


def main() -> None:
    cells = land_cells(4)
    tint = {iso: n * 0.618 % 1 for n, iso in enumerate(sorted({c.iso3 for c in cells if c.iso3}))}
    fig, ax = plt.subplots(figsize=(18, 8))
    ax.scatter([c.lon for c in cells], [c.lat for c in cells], s=0.5,
               c=[plt.cm.hsv(tint[c.iso3]) if c.iso3 else (0, 0, 0, 1) for c in cells])
    ax.set_title(f"{len(cells)} cells; black = disputed")
    fig.savefig("reports/cells.png", dpi=80, bbox_inches="tight")
    fig, axes = plt.subplots(2, 5, figsize=(18, 8))
    for ax, iso in zip(axes.flat, ["UZB", "SGP", "MDV", "FJI", "RUS", "CHL", "USA", "NOR", "IDN", "FRA"]):
        s = slots(shape(iso))
        ax.scatter(*s.xy.T, s=5, c=np.arange(1000), cmap="turbo")
        ax.set_aspect("equal")
        ax.set_title(f"{iso}  half {s.half_km:.0f} km")
    fig.savefig("reports/slots.png", dpi=70, bbox_inches="tight")


if __name__ == "__main__":
    main()
