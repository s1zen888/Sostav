import { Color, DoubleSide, MeshBasicNodeMaterial, MeshStandardNodeMaterial, Vector2, Vector3, Vector4, type Node } from 'three/webgpu'
import {
  attribute, cameraProjectionMatrix, float, fract, int, max, min, mix, modelViewMatrix, normalize, positionGeometry, select, smoothstep, step, uniform,
  varying, vec2, vec3, vec4, transformNormalToView,
} from 'three/tsl'
import { BORDER, CELL_SIDE, COAST } from '../data/load'
import { R } from './globe'
import { STYLE } from './style'

type Float = Node<'float'>
type Vec3 = Node<'vec3'>
type Int = Node<'int'>

/** What the graphics card knows about a cell at this moment. */
export interface Standing {
  dir: Vec3
  east: Vec3
  south: Vec3
  /** height of the ground above the centre of the planet */
  foot: Float
  /** 0…1: how much of the ground has not fallen into a hole */
  whole: Float
  /** 0…1: how much of the cell has grown while the planet is built */
  up: Float
  country: Float
  /** 1 = Antarctica */
  ice: Float
}

const rgb = (hex: string) => {
  const c = new Color(hex)
  return vec3(c.r, c.g, c.b)
}

/** Numbers that all lines share; they change with every frame. */
export class Pen {
  /** pixels of the picture */
  readonly size = uniform(new Vector2(1, 1))
  /** pixels of the picture per CSS pixel */
  readonly pixel = uniform(1)
  /** 0 = the whole planet, 1 = the closest view */
  readonly near = uniform(0)
  /** the camera in the coordinates of the planet */
  readonly eye = uniform(new Vector3(0, 0, 500))
  /** countries under the pointer: number and strength, twice */
  readonly hot = uniform(new Vector4(-1, 0, -1, 0))
  /** 0…1: how much the look of the map has taken over from the look of the raised country */
  readonly map = uniform(0)

  /** 1 = land stands as high as it does, 0 = it has gone under the horizon. */
  over(dir: Vec3): Float {
    const above = dir.dot(normalize(this.eye)).sub(float(R).div(this.eye.length()))
    return mix(float(1), smoothstep(-0.005, STYLE.horizon, above), this.map) as Float
  }

  /** 0…1: how much a country is pointed at. */
  heat(country: Float): Float {
    return max(select(country.equal(this.hot.x), this.hot.y, float(0)), select(country.equal(this.hot.z), this.hot.w, float(0))) as Float
  }

  /** Neighbours differ a little in brightness, and the one that is pointed at is the brightest. */
  light(country: Float): Float {
    const tone = float(1).add(fract(country.mul(0.38197)).sub(0.5).mul(2 * STYLE.ground.tone).mul(this.map))
    return tone.mul(this.shade(country)).add(this.heat(country).mul(0.12)) as Float
  }

  /** What the others give up while one country is pointed at. */
  shade(country: Float): Float {
    const any = max(this.hot.y, this.hot.w)
    return float(1).sub(any.sub(this.heat(country)).max(0).mul(STYLE.hot.dim)) as Float
  }
}


function earth(country: Float, pen: Pen, colour: Vec3): MeshStandardNodeMaterial {
  const m = new MeshStandardNodeMaterial()
  m.colorNode = colour.mul(varying(pen.light(country)))
  m.roughnessNode = float(STYLE.ground.rough)
  m.metalnessNode = float(0)
  return m
}

/** Tops of the cut hexagons. */
export function capMaterial(stand: Stand, pen: Pen): MeshStandardNodeMaterial {
  const s = stand(int(attribute<'float'>('aCell', 'float').add(0.1)) as unknown as Int)
  const m = earth(s.country, pen, varying(mix(rgb(STYLE.ground.colour), rgb(STYLE.ground.ice), s.ice)) as unknown as Vec3)
  const wide = s.foot.div(R).mul(s.whole).mul(s.up) // grows from the middle, like the whole hexagons
  m.positionNode = s.dir.mul(s.foot).add(s.east.mul(positionGeometry.x.mul(wide))).sub(s.south.mul(positionGeometry.z.mul(wide)))
  m.normalNode = varying(transformNormalToView(s.dir)).normalize()
  return m
}

interface Edge { a: Standing; b: Standing; shared: Node<'bool'>; kind: Float; room: Float; top: Float; at: (end: Node, height: Float) => Vec3 }

type Stand = (cell: Int, dir?: Vec3) => Standing

function edge(stand: Stand): Edge {
  const ends = attribute<'vec4'>('aEnds', 'vec4')
  const e = attribute<'vec4'>('aEdge', 'vec4')
  const shared = e.y.greaterThan(-0.5) as unknown as Node<'bool'>
  const a = stand(int(e.x.add(0.1)) as unknown as Int)
  // The neighbour stands so near that it rises and sets together with this cell: its own place need not be looked up.
  const b = stand(int(max(e.y, 0).add(0.1)) as unknown as Int, a.dir)
  const top = select(shared, max(a.foot, b.foot), a.foot) as Float
  const at = (end: Node, height: Float) => {
    const xy = mix(ends.xy, ends.zw, end as Float).mul(height.div(R)).mul(a.up)
    return a.dir.mul(height).add(a.east.mul(xy.x)).sub(a.south.mul(xy.y)) as unknown as Vec3
  }
  return { a, b, shared, kind: e.z as unknown as Float, room: e.w as unknown as Float, top, at }
}

/** The sides of the land: down into the water at a coast, down to the neighbour at a border. */
export function wallMaterial(stand: Stand, pen: Pen): MeshStandardNodeMaterial {
  const { a, b, shared, kind, top, at } = edge(stand)
  const under = float(R - STYLE.sea.depth - 0.25)
  const low = min(select(shared, min(a.foot, b.foot), under), top)
  const down = positionGeometry.y
  const p = at(positionGeometry.x, mix(top, low, down) as unknown as Float)
  const way = at(float(1), top).sub(at(float(0), top))
  const out = normalize(way.cross(a.dir)).mul(select(shared, select(a.foot.greaterThanEqual(b.foot), float(1), float(-1)), float(1)))
  const [light, dark] = STYLE.ground.cliff.map(rgb) as [ReturnType<typeof rgb>, ReturnType<typeof rgb>]
  const wet = varying(down.mul(select(kind.equal(COAST), float(1), float(0.25))))
  const m = earth(a.country, pen, select(varying(kind).lessThan(CELL_SIDE - 0.5), mix(light, dark, smoothstep(0.1, 1, wet)), mix(light, dark, wet)) as unknown as Vec3)
  m.positionNode = p
  m.normalNode = varying(transformNormalToView(out)).normalize()
  m.side = DoubleSide
  return m
}

type Look = 'casing' | 'line' | 'glow'

/** A line of the same width in pixels wherever it is, with round ends, so that the pieces of a coast join without gaps. */
export function lineMaterial(stand: Stand, pen: Pen, look: Look): MeshBasicNodeMaterial {
  const { a, b, shared, kind, room, top, at } = edge(stand)
  const is = (k: number) => step(k - 0.5, kind).mul(step(kind, k + 0.5))
  const by = (coast: number, border: number, disputed: number) => select(is(COAST).greaterThan(0.5), float(coast), select(is(BORDER).greaterThan(0.5), float(border), float(disputed)))
  const { coast, border, disputed, casing, crowded, hot, ghost, sea } = STYLE
  const width = (l: { far: number; near: number }) => mix(float(l.far), float(l.near), pen.near)
  const heat = max(pen.heat(a.country), select(shared, pen.heat(b.country), float(0)))

  let thick = mix(by(coast.far, border.far, disputed.far), by(coast.near, border.near, disputed.near), pen.near) as Float
  const loose = max(mix(max(room, crowded), float(1), smoothstep(0, 0.6, pen.near)), heat)
  thick = thick.mul(float(1).add(heat.mul(hot.wider - 1))) as Float
  if (look === 'casing') thick = thick.add(width(casing).mul(2)) as Float
  if (look === 'glow') thick = heat.mul(hot.glow * 2) as Float
  const half = thick.mul(mix(float(1), loose, 0.5)).mul(pen.pixel).mul(0.5)

  // Where a country has gone its outline stays on the water.
  const surface = float(R - sea.depth + 0.06)
  const height = max(top, surface) as Float
  const drowned = smoothstep(0.9, 0, top.sub(surface).add(0.4).max(0))
  const flat = (end: number) => {
    const v = modelViewMatrix.mul(vec4(at(float(end), height), 1)).xyz
    // Drawn as if it were a little nearer, so that the goods behind it do not cut into it; its place on the screen is the same.
    return cameraProjectionMatrix.mul(vec4(v.mul(float(1).sub(float(0.55).div(v.length()))), 1))
  }
  const [p, q] = [flat(0), flat(1)]
  const [sp, sq] = [p.xy.div(p.w).mul(pen.size).mul(0.5), q.xy.div(q.w).mul(pen.size).mul(0.5)]
  const way = sq.sub(sp)
  const length = way.length()
  const along = select(length.greaterThan(1e-4), way.div(length.max(1e-4)), vec2(1, 0))
  const reach = half.add(1)
  const [end, side] = [positionGeometry.x, positionGeometry.y.mul(2).sub(1)]
  const outward = end.mul(2).sub(1).mul(reach)
  const shift = along.mul(outward).add(vec2(along.y.negate(), along.x).mul(side.mul(reach)))
  const corner = mix(p, q, end)

  const facing = a.dir.dot(normalize(pen.eye.sub(a.dir.mul(R))))
  const alpha = smoothstep(0.02, 0.2, facing).mul(smoothstep(0.93, 1, a.up)).mul(mix(float(1), float(ghost), drowned)).mul(loose)
  const seen = look === 'glow' ? alpha.mul(step(0.01, heat)) : alpha
  const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false })
  // A line nobody sees is not worth its pixels.
  m.vertexNode = select(seen.greaterThan(0.004), vec4(corner.xy.add(shift.div(pen.size).mul(2).mul(corner.w)), corner.zw), vec4(2, 2, 2, 1))

  const place = varying(vec3(end.mul(length).add(outward), side.mul(reach), length))
  const [rim, strong] = [varying(half), varying(seen)]
  const away = vec2(place.x.sub(place.x.clamp(0, place.z)), place.y).length()
  const full = strong.mul(varying(by(coast.alpha, border.alpha, disputed.alpha)))
  if (look === 'glow') {
    const fall = float(1).sub(away.div(rim.max(0.001))).clamp(0, 1)
    m.colorNode = rgb(hot.colour)
    m.opacityNode = fall.mul(fall).mul(varying(heat)).mul(strong).mul(hot.glowAlpha)
    return m
  }
  const ink = smoothstep(rim.add(0.6), rim.sub(0.6), away)
  if (look === 'casing') {
    m.colorNode = rgb(casing.colour)
    m.opacityNode = ink.mul(strong).mul(casing.alpha)
  } else {
    const paint = varying(select(is(COAST).greaterThan(0.5), rgb(coast.colour), select(is(BORDER).greaterThan(0.5), rgb(border.colour), rgb(disputed.colour))))
    m.colorNode = mix(paint, rgb(hot.colour), varying(heat))
    m.opacityNode = ink.mul(mix(full, strong, varying(heat)))
  }
  return m
}
