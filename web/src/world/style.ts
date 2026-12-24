/** How the planet looks: every colour, width and strength in one place. Widths are CSS pixels, lengths are scene units (one is 63.7 km). */
export const STYLE = {
  water: '#0e5a5e',
  ground: {
    colour: '#c9c0ab',
    ice: '#e9f3f4',
    /** the cliff at the coast: at the top and where it meets the water */
    cliff: ['#e6dcc4', '#5d8a86'],
    rough: 0.88,
    /** goods on the map are at least this rough */
    dull: 0.72,
    /** neighbours differ this much in brightness, as a share */
    tone: 0.12,
    /** from afar the goods come this much closer to the colour of the ground, so that their stripes do not outshout the borders */
    calm: 0.26,
  },
  /** Widths are for a planet of this radius in the window, CSS pixels; on a smaller or larger one they change with it, but only so far. */
  lines: { planet: 360, least: 0.62, most: 1.35 },
  /** `far` = the whole planet is seen, `near` = the closest view. */
  coast: { colour: '#fff3d6', far: 1.5, near: 2.6, alpha: 0.96 },
  border: { colour: '#fff3d6', far: 1.2, near: 2, alpha: 0.95 },
  /** disputed land is parted by a paler line */
  disputed: { colour: '#fff3d6', far: 0.9, near: 1.3, alpha: 0.5 },
  /** Where a coast is so ragged that its lines would merge, they get thinner and paler, down to this share. */
  crowded: 0.4,
  /** the dark edge that keeps a pale line apart from pale goods: added on both sides */
  casing: { colour: '#08292c', far: 0.9, near: 1.6, alpha: 0.85 },
  /** the country under the pointer */
  hot: { colour: '#ffffff', wider: 1.6, glow: 9, glowAlpha: 0.34, lift: 0.7, dim: 0.16, seconds: 0.35 },
  /** what is left of the outline of a country that has gone */
  ghost: 0.55,
  sea: {
    /** how far below the lowest land the water stands */
    depth: 0.25,
    deep: '#07363f',
    middle: '#0c525a',
    shallow: '#2f9a98',
    /** the reflection of the sun: strength and sharpness */
    glint: [0.07, 14],
    /** kilometres from the coast at which the two steps of the bottom lie */
    steps: [110, 330],
    /** light along the edge of the planet, on the water and in the air */
    rim: '#7fe0d6',
    rimOnWater: 0.3,
    air: 0.42,
    /** thickness of the air */
    airHeight: 7,
  },
  /** what the planet hangs in: at the edges of the picture and behind the planet */
  space: ['#04262d', '#0c4d54'],
  /** heights on the planet: the poorest seller and what the richest one adds */
  terrace: [0.15, 0.85],
  /** Land sinks into the water just before the horizon, otherwise its sides would stand along the edge like a fence. Cosine of the angle. */
  horizon: 0.07,
} as const
