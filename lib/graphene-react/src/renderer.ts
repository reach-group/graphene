import {
  BufferAttribute, Color, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry,
  Matrix4, Mesh, Scene, ShaderMaterial, Vector3, WebGLRenderer,
} from 'three'
import { PerspectiveCamera } from 'three'
import type { Camera, OrthographicCamera } from 'three'
import type { GraphView } from './model.js'
import type {
  Dimension, GraphActivity, GraphAppearance, GraphEffects, GraphLabelPlacement, GraphNode, GraphStats, Position, Theme,
} from './types.js'

const palette = [
  '#59d6d2', '#6aa4ff', '#b19af7', '#ee9bbf',
  '#e4b275', '#8ac8a1', '#7dc3ef', '#c1cb82',
]
const pickCell = 28
const colourCache = new Map<string, Color>()
const maxColourCache = 4096

function getColour(value: string): Color {
  let color = colourCache.get(value)
  if (!color) {
    color = new Color(value)
    if (colourCache.size >= maxColourCache) colourCache.clear()
    colourCache.set(value, color)
  }
  return color
}

function hashString(key: string): number {
  let hash = 2166136261
  for (let i = 0; i < key.length; i++) hash = Math.imul(hash ^ key.charCodeAt(i), 16777619)
  return hash >>> 0
}

type Projected = { x: number; y: number; z: number; radius: number; visible: boolean }

function makeCanvas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.setAttribute('aria-hidden', 'true')
  Object.assign(canvas.style, {
    position: 'absolute',
    inset: '0',
    width: '100%',
    height: '100%',
    display: 'block',
    pointerEvents: 'none',
  })
  return canvas
}

function nextCapacity(required: number): number {
  return Math.max(32, 2 ** Math.ceil(Math.log2(required || 1)))
}

const depthShader = /* glsl */ `
  uniform vec3 uDepth;
  float depthOpacity(float depth) {
    return mix(1., uDepth.z, smoothstep(0., 1., (depth - uDepth.x) * uDepth.y));
  }
`

function updateInstanceAttributes(geometry: InstancedBufferGeometry, count: number, attributes: readonly (readonly [string, number])[]) {
  geometry.instanceCount = count
  if (!count) return
  for (const [name, stride] of attributes) {
    const attribute = geometry.getAttribute(name) as InstancedBufferAttribute
    attribute.clearUpdateRanges()
    attribute.addUpdateRange(0, count * stride)
    attribute.needsUpdate = true
  }
}

const nodeVertex = /* glsl */ `
  ${depthShader}
  attribute vec4 aNode;
  attribute vec4 aFill;
  attribute vec4 aOutline;
  attribute vec3 aShape;
  varying vec2 vLocal;
  varying vec4 vFill;
  varying vec3 vOutline;
  varying vec2 vRing;
  void main() {
    vec4 centre = viewMatrix * vec4(aNode.xyz, 1.);
    vLocal = position.xy * (1. + aShape.x + aShape.y + aShape.z);
    centre.xy += vLocal * aNode.w;
    gl_Position = projectionMatrix * centre;
    vFill = vec4(aFill.rgb, aFill.a * max(aOutline.a, depthOpacity(-centre.z)));
    vOutline = aOutline.rgb;
    vRing = vec2(1. + aShape.y, aShape.z);
  }
`

const nodeFragment = /* glsl */ `
  varying vec2 vLocal;
  varying vec4 vFill;
  varying vec3 vOutline;
  varying vec2 vRing;
  void main() {
    float radius = length(vLocal);
    float aa = fwidth(radius) * .55;
    float fill = 1. - smoothstep(1. - aa, 1. + aa, radius);
    float ring = 0.;
    if (vRing.y > 0.) {
      float outer = vRing.x + vRing.y;
      ring = smoothstep(vRing.x - aa, vRing.x + aa, radius)
        * (1. - smoothstep(outer - aa, outer + aa, radius));
    }
    float opacity = max(fill, ring) * vFill.a;
    if (opacity < .005) discard;
    gl_FragColor = vec4(mix(vFill.rgb, vOutline, step(fill, ring)), opacity);
    #include <colorspace_fragment>
  }
`

class BillboardBatch {
  private readonly geometry = new InstancedBufferGeometry()
  private readonly material: ShaderMaterial
  private capacity = 0
  private centre = new Float32Array()
  private fill = new Float32Array()
  private outline = new Float32Array()
  private shape = new Float32Array()
  private count = 0
  readonly mesh: Mesh

  constructor(depth: number[]) {
    this.material = new ShaderMaterial({
      uniforms: { uDepth: { value: depth } },
      vertexShader: nodeVertex,
      fragmentShader: nodeFragment,
      transparent: true,
      depthWrite: true,
    })
    this.mesh = new Mesh(this.geometry, this.material)
    this.mesh.frustumCulled = false
    this.geometry.setAttribute('position',
      new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3))
    this.geometry.setIndex([0, 1, 2, 1, 3, 2])
    this.geometry.instanceCount = 0
  }

  begin(required: number) {
    this.count = 0
    if (required <= this.capacity) return
    this.geometry.dispose()
    this.capacity = nextCapacity(required)
    this.centre = new Float32Array(this.capacity * 4)
    this.fill = new Float32Array(this.capacity * 4)
    this.outline = new Float32Array(this.capacity * 4)
    this.shape = new Float32Array(this.capacity * 3)
    this.geometry.setAttribute('aNode', new InstancedBufferAttribute(this.centre, 4).setUsage(DynamicDrawUsage))
    this.geometry.setAttribute('aFill', new InstancedBufferAttribute(this.fill, 4).setUsage(DynamicDrawUsage))
    this.geometry.setAttribute('aOutline', new InstancedBufferAttribute(this.outline, 4).setUsage(DynamicDrawUsage))
    this.geometry.setAttribute('aShape', new InstancedBufferAttribute(this.shape, 3).setUsage(DynamicDrawUsage))
  }

  push(point: ScreenNode) {
    const offset = this.count * 4
    const shape = this.count * 3
    const color = getColour(point.color)
    const outline = point.outline ? getColour(point.outline) : color
    this.centre[offset] = point.world.x
    this.centre[offset + 1] = point.world.y
    this.centre[offset + 2] = point.world.z
    this.centre[offset + 3] = point.scale
    this.fill[offset] = color.r
    this.fill[offset + 1] = color.g
    this.fill[offset + 2] = color.b
    this.fill[offset + 3] = point.dim
    this.outline[offset] = outline.r
    this.outline[offset + 1] = outline.g
    this.outline[offset + 2] = outline.b
    this.outline[offset + 3] = point.opacityFloor
    const pixel = 1 / point.radius
    this.shape[shape] = pixel
    this.shape[shape + 1] = point.outline ? pixel * 1.35 : 0
    this.shape[shape + 2] = point.outline ? pixel * 1.1 : 0
    this.count++
  }

  finish() {
    updateInstanceAttributes(this.geometry, this.count, nodeAttributes)
  }

  release() {
    this.geometry.dispose()
    this.material.dispose()
  }

  clear() {
    for (const [name] of nodeAttributes) this.geometry.deleteAttribute(name)
    this.centre = new Float32Array()
    this.fill = new Float32Array()
    this.outline = new Float32Array()
    this.shape = new Float32Array()
    this.capacity = 0
    this.count = this.geometry.instanceCount = 0
  }
}

const nodeAttributes = [['aNode', 4], ['aFill', 4], ['aOutline', 4], ['aShape', 3]] as const
const edgeAttributes = [['aStart', 3], ['aEnd', 3], ['aColour', 4], ['aStyle', 4]] as const

const edgeVertex = /* glsl */ `
  ${depthShader}
  attribute vec3 aStart;
  attribute vec3 aEnd;
  attribute vec4 aColour;
  attribute vec4 aStyle;
  uniform vec2 uViewport;
  uniform vec4 uProjection;
  varying vec4 vColour;
  varying vec3 vStyle;
  void main() {
    vec2 delta = (aEnd.xy - aStart.xy) * uViewport;
    float lengthPx = .5 * length(delta);
    vec2 normal = vec2(-delta.y, delta.x) / max(.001, length(delta));
    vec3 clip = mix(aStart, aEnd, position.x);
    clip.xy += position.y * (aStyle.x + 1.) * normal / uViewport;
    gl_Position = vec4(clip, 1.);
    float depth = -(uProjection.y - clip.z * uProjection.w) / (clip.z * uProjection.z - uProjection.x);
    vColour = vec4(aColour.rgb, aColour.a * max(aStyle.w, depthOpacity(depth)));
    vStyle = vec3(position.y, aStyle.y + position.x * lengthPx, aStyle.z);
  }
`

const edgeFragment = /* glsl */ `
  varying vec4 vColour;
  varying vec3 vStyle;
  void main() {
    float opacity = (1. - smoothstep(.63, 1., abs(vStyle.x))) * vColour.a;
    if (vStyle.z > .5) opacity *= 1. - smoothstep(3.8, 4.5, mod(vStyle.y, 8.));
    gl_FragColor = vec4(vColour.rgb, opacity);
    #include <colorspace_fragment>
  }
`

class EdgeBatch {
  private geometry = new InstancedBufferGeometry()
  private material: ShaderMaterial
  private capacity = 0
  private start = new Float32Array(0)
  private end = new Float32Array(0)
  private color = new Float32Array(0)
  private style = new Float32Array(0)
  private count = 0
  readonly mesh: Mesh

  constructor(depth: number[], projection: number[]) {
    this.material = new ShaderMaterial({
      uniforms: { uViewport: { value: [1, 1] }, uDepth: { value: depth }, uProjection: { value: projection } },
      vertexShader: edgeVertex,
      fragmentShader: edgeFragment,
      transparent: true,
      depthWrite: false,
    })
    this.mesh = new Mesh(this.geometry, this.material)
    this.mesh.renderOrder = 1
    this.geometry.setAttribute(
      'position', new BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 0, 1, 0, 1, 1, 0]), 3),
    )
    this.geometry.setIndex([0, 1, 2, 1, 3, 2])
    this.geometry.instanceCount = 0
    this.mesh.frustumCulled = false
  }

  begin(required: number, width: number, height: number) {
    this.count = 0
    this.material.uniforms.uViewport.value[0] = width
    this.material.uniforms.uViewport.value[1] = height
    if (required <= this.capacity) return
    // Dispose existing GPU buffers before changing their lengths.
    this.geometry.dispose()
    this.capacity = nextCapacity(required)
    this.start = new Float32Array(this.capacity * 3)
    this.end = new Float32Array(this.capacity * 3)
    this.color = new Float32Array(this.capacity * 4)
    this.style = new Float32Array(this.capacity * 4)
    this.geometry.setAttribute('aStart', new InstancedBufferAttribute(this.start, 3).setUsage(DynamicDrawUsage))
    this.geometry.setAttribute('aEnd', new InstancedBufferAttribute(this.end, 3).setUsage(DynamicDrawUsage))
    this.geometry.setAttribute('aColour', new InstancedBufferAttribute(this.color, 4).setUsage(DynamicDrawUsage))
    this.geometry.setAttribute('aStyle', new InstancedBufferAttribute(this.style, 4).setUsage(DynamicDrawUsage))
  }

  push(start: Vector3, end: Vector3, color: Color, opacity: number, opacityFloor: number, width: number, phase = 0, dashed = false) {
    const offset = this.count * 3
    this.start[offset] = start.x
    this.start[offset + 1] = start.y
    this.start[offset + 2] = start.z
    this.end[offset] = end.x
    this.end[offset + 1] = end.y
    this.end[offset + 2] = end.z
    const styleOffset = this.count * 4
    this.color[styleOffset] = color.r
    this.color[styleOffset + 1] = color.g
    this.color[styleOffset + 2] = color.b
    this.color[styleOffset + 3] = opacity
    this.style[styleOffset] = width
    this.style[styleOffset + 1] = phase
    this.style[styleOffset + 2] = dashed ? 1 : 0
    this.style[styleOffset + 3] = opacityFloor
    this.count++
  }

  finish() {
    updateInstanceAttributes(this.geometry, this.count, edgeAttributes)
  }

  release() {
    this.geometry.dispose()
    this.material.dispose()
  }

  clear() {
    for (const [name] of edgeAttributes) this.geometry.deleteAttribute(name)
    this.start = new Float32Array(0)
    this.end = new Float32Array(0)
    this.color = new Float32Array(0)
    this.style = new Float32Array(0)
    this.capacity = 0
    this.count = 0
    this.geometry.instanceCount = 0
  }
}

export interface RenderFrame {
  view: GraphView
  positions: Float32Array
  camera: OrthographicCamera | PerspectiveCamera
  dimension: Dimension
  theme: Theme
  effects: GraphEffects
  appearance?: GraphAppearance
  highlightedNodes?: ReadonlySet<string>
  highlightedEdges?: ReadonlySet<string>
  reducedMotion?: boolean
  time: number
  selected: ReadonlySet<string>
  selectedEdge: string | null
  hovered: string | null
  activity: readonly { activity: GraphActivity; progress: number; position: Position; trail?: Position[] }[]
  width: number
  height: number
  quality: number
  onLabelPlacements?: (labels: readonly GraphLabelPlacement[]) => void
}

type ThemeColours = Exclude<Theme, string>
type PickResult = { kind: 'node' | 'edge'; id: string } | null
type ScreenNode = Projected & {
  node: GraphNode
  world: Vector3
  scale: number
  depth: number
  dim: number
  opacityFloor: number
  opacity: number
  color: string
  outline?: string
  priority: number
}
type Segment = {
  x1: number; y1: number; z1: number
  x2: number; y2: number; z2: number
  id: string; width: number
}
type GroupCentre = { x: number; y: number; z: number; depth: number; count: number; color: string; label?: string }

const defaultThemes: Record<string, ThemeColours> = {
  dark: { background: '#0a0d15', edge: '#73829d', text: '#d8e0ee', selection: '#dffdfa', palette },
  light: { background: '#f5f7fb', edge: '#647694', text: '#26364f', selection: '#17396a',
    palette: ['#168b8a', '#3e74c4', '#805ac3', '#af4e83', '#bc732a', '#3f9461', '#207eac', '#879238'] },
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))

function finite(value: number | undefined, fallback: number): number {
  return value != null && Number.isFinite(value) ? value : fallback
}

function project(world: Vector3, camera: Camera, width: number, height: number, into: Projected, scratch: Vector3) {
  scratch.copy(world).project(camera)
  into.x = (scratch.x + 1) * width / 2
  into.y = (1 - scratch.y) * height / 2
  into.z = scratch.z
}

function cellKey(x: number, y: number): number {
  return x * 65536 + y
}

function intersectsScreen(a: Projected, b: Projected, width: number, height: number): boolean {
  return (a.z >= -1 || b.z >= -1) && (a.z <= 1 || b.z <= 1)
    && Math.max(a.x, b.x) >= -16 && Math.min(a.x, b.x) <= width + 16
    && Math.max(a.y, b.y) >= -16 && Math.min(a.y, b.y) <= height + 16
}

function segmentDistanceSquared(x: number, y: number, s: Segment): number {
  const dx = s.x2 - s.x1
  const dy = s.y2 - s.y1
  const t = clamp(((x - s.x1) * dx + (y - s.y1) * dy) / (dx ** 2 + dy ** 2 || 1), 0, 1)
  return (x - (s.x1 + t * dx)) ** 2 + (y - (s.y1 + t * dy)) ** 2
}

type TimerExtension = { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number }

export class GraphRenderer {
  private readonly surface = makeCanvas()
  private readonly overlay = makeCanvas()
  private readonly ctx = this.overlay.getContext('2d')
  private readonly scene = new Scene()
  private readonly depth = [0, 0, 1]
  private readonly projection = [0, 0, 0, 1]
  private readonly edgeBatch = new EdgeBatch(this.depth, this.projection)
  private readonly nodeBatch = new BillboardBatch(this.depth)
  private readonly viewProjection = new Matrix4()
  private readonly scratch = new Vector3()
  private readonly segmentStart = new Vector3()
  private readonly segmentEnd = new Vector3()
  private readonly clipStart = new Vector3()
  private readonly clipEnd = new Vector3()
  private readonly canvasNodes: ScreenNode[] = []
  private readonly points: ScreenNode[] = []
  private readonly screenById = new Map<string, ScreenNode>()
  private readonly nodeCells = new Map<number, ScreenNode[]>()
  private readonly edgeCells = new Map<number, Segment[]>()
  private readonly edgeSegments: Segment[] = []
  private segmentCount = 0
  private edgesIndexed = false
  private readonly largeNodes: ScreenNode[] = []
  private readonly related = new Set<string>()
  private readonly groupCentres = new Map<string, GroupCentre>()
  private readonly styledColours = new Map<string, string>()
  private readonly degrees = new Map<string, number>()
  private readonly routes: number[] = []
  private readonly phases: number[] = []
  private view: GraphView | undefined
  private theme: ThemeColours = defaultThemes.dark
  private currentTheme: Theme | undefined
  private width = 0
  private height = 0
  private dpr = 0
  private gpu: WebGLRenderer | undefined
  private gl: WebGL2RenderingContext | undefined
  private timer: TimerExtension | null = null
  private query: WebGLQuery | null = null
  private gpuMs: number | null = null
  private lost = false
  private readonly onInvalidate: () => void

  constructor(host: HTMLElement, onInvalidate: () => void) {
    this.onInvalidate = onInvalidate
    this.surface.dataset.graphSurface = 'webgl'
    this.overlay.dataset.graphSurface = 'overlay'
    this.surface.style.display = 'none'
    try {
      const gl = this.surface.getContext('webgl2', { antialias: true, alpha: false })
      if (gl) {
        this.gpu = new WebGLRenderer({ canvas: this.surface, context: gl, antialias: true, alpha: false })
        this.gl = gl
        this.timer = gl.getExtension('EXT_disjoint_timer_query_webgl2') as TimerExtension | null
        this.surface.style.display = 'block'
        this.surface.addEventListener('webglcontextlost', this.onLost)
        this.surface.addEventListener('webglcontextrestored', this.onRestored)
      }
    } catch {
      this.gl = undefined
    }
    this.scene.add(this.nodeBatch.mesh, this.edgeBatch.mesh)
    host.append(this.surface, this.overlay)
  }

  private onLost = (event: Event) => {
    event.preventDefault()
    this.lost = true
    // Detach Three.js disposal listeners while their old context handles are invalid.
    this.releaseBatches()
    this.query = null
    this.gpuMs = null
    this.surface.style.display = 'none'
    this.onInvalidate()
  }

  private onRestored = () => {
    this.lost = false
    this.timer = this.gl?.getExtension('EXT_disjoint_timer_query_webgl2') as TimerExtension | null
    this.surface.style.display = 'block'
    this.onInvalidate()
  }

  private resize(width: number, height: number, quality: number) {
    const dpr = Math.min(1.8, window.devicePixelRatio || 1) * (quality < .65 ? .72 : quality < .9 ? .88 : 1)
    if (width === this.width && height === this.height && dpr === this.dpr) return
    this.width = width
    this.height = height
    this.dpr = dpr
    this.overlay.width = Math.max(1, Math.floor(width * dpr))
    this.overlay.height = Math.max(1, Math.floor(height * dpr))
    this.gpu?.setPixelRatio(dpr)
    this.gpu?.setSize(width, height, false)
  }

  private indexView(view: GraphView) {
    if (view === this.view) return
    this.view = view
    this.degrees.clear()
    const parallel = new Map<string, number>()
    this.routes.length = view.edges.length
    this.phases.length = view.nodes.length
    for (let i = 0; i < view.nodes.length; i++) this.phases[i] = (hashString(view.nodes[i].id) % 1000) * Math.PI / 500
    for (let i = 0; i < view.edges.length; i++) {
      const { source, target, members } = view.edges[i]
      const degree = Math.max(1, members.length)
      this.degrees.set(source, (this.degrees.get(source) || 0) + degree)
      if (target !== source) this.degrees.set(target, (this.degrees.get(target) || 0) + degree)
      const key = source < target ? JSON.stringify([source, target]) : JSON.stringify([target, source])
      const offset = parallel.get(key) || 0
      parallel.set(key, offset + 1)
      this.routes[i] = source <= target ? offset : -offset
    }
  }

  private groupColour(key: string): string {
    const colours = this.theme.palette.length ? this.theme.palette : palette
    let color = this.styledColours.get(key)
    if (!color) {
      color = colours[hashString(key) % colours.length]
      if (this.styledColours.size >= 4096) this.styledColours.clear()
      this.styledColours.set(key, color)
    }
    return color
  }

  private depthOpacity(depth: number) {
    const progress = clamp((depth - this.depth[0]) * this.depth[1], 0, 1)
    return 1 - (1 - this.depth[2]) * progress * progress * (3 - 2 * progress)
  }

  private drawNodes(frame: RenderFrame, webgl: boolean) {
    const { camera, dimension, effects, view, selected, hovered, positions, time, width, height } = frame
    this.screenById.clear()
    this.nodeCells.clear()
    this.largeNodes.length = 0
    this.canvasNodes.length = 0
    this.groupCentres.clear()
    const perspective = camera instanceof PerspectiveCamera
    const projection = camera.projectionMatrix.elements
    const projectionScale = projection[5] * height / 2
    const cameraInverse = camera.matrixWorldInverse.elements
    const depthAware = dimension === '3d'
    this.projection[0] = projection[10]
    this.projection[1] = projection[14]
    this.projection[2] = projection[11]
    this.projection[3] = projection[15]
    const active = selected.size > 0 || frame.selectedEdge !== null
    const drift = effects.drift ? .38 : 0
    const defaultAnomaly = frame.appearance?.anomaly
    const anomalyColour = frame.theme === 'light' ? '#b84351' : '#ff8b89'
    let nearest = Infinity
    let furthest = -Infinity
    let ordinaryNear = Infinity
    let ordinaryFar = -Infinity
    for (let index = 0; index < view.nodes.length; index++) {
      const node = view.nodes[index]
      const offset = index * 3
      const phase = this.phases[index]
      let point = this.points[index]
      if (!point) {
        point = { node, world: new Vector3(), x: 0, y: 0, z: 0, radius: 0, scale: 1, visible: false,
          depth: 0, dim: 1, opacityFloor: 0, opacity: 1, color: '', priority: 0 }
        this.points[index] = point
      }
      point.node = node
      point.world.set(
        positions[offset] + (drift ? Math.sin(time * .00062 + phase) * drift : 0),
        positions[offset + 1] + (drift ? Math.cos(time * .00051 + phase) * drift : 0),
        positions[offset + 2] + (depthAware && drift ? Math.sin(time * .00042 + phase) * drift : 0),
      )
      this.scratch.copy(point.world).applyMatrix4(this.viewProjection)
      point.x = (this.scratch.x + 1) * width / 2
      point.y = (1 - this.scratch.y) * height / 2
      point.z = this.scratch.z
      const depth = -(cameraInverse[2] * point.world.x + cameraInverse[6] * point.world.y
        + cameraInverse[10] * point.world.z + cameraInverse[14])
      point.depth = depth
      const pixelScale = projectionScale / (perspective ? Math.max(.001, depth) : 1)
      const degree = this.degrees.get(node.id) || 0
      const importance = Math.max(0, finite(node.weight, 1))
      const size = Math.min(3.7, .72 + .34 * Math.log2(1 + importance) + .26 * Math.log2(1 + degree))
      const anomaly = typeof node.anomaly === 'object' ? node.anomaly : undefined
      const baseSize = finite(node.size, size)
      const styledSize = node.anomaly ? finite(anomaly?.size ?? defaultAnomaly?.size, Math.max(2.8, baseSize)) : baseSize
      const pulse = node.anomaly && (anomaly?.pulse ?? defaultAnomaly?.pulse) && !frame.reducedMotion
      const breathing = effects.breathing || pulse ? 1 + Math.sin(time * .0011 + phase) * (pulse ? .11 : .085) : 1
      point.scale = Math.max(.12, styledSize) * breathing
      point.radius = point.scale * pixelScale
      const isSelected = selected.has(node.id)
      const isHovered = hovered === node.id
      const highlighted = this.related.has(node.id) || frame.highlightedNodes?.has(node.id)
      const minRadius = isSelected || isHovered ? 3.5 : frame.quality < .65 ? .9 : 1.3
      if (point.radius < minRadius) {
        point.scale = minRadius / pixelScale
        point.radius = minRadius
      }
      const inDepth = depth >= camera.near && depth <= camera.far
      if (inDepth && depthAware) {
        nearest = Math.min(nearest, depth)
        furthest = Math.max(furthest, depth)
        if (!node.anomaly) {
          ordinaryNear = Math.min(ordinaryNear, depth)
          ordinaryFar = Math.max(ordinaryFar, depth)
        }
      }
      point.visible = inDepth
        && point.x >= -point.radius && point.x <= width + point.radius
        && point.y >= -point.radius && point.y <= height + point.radius
      point.priority = isSelected ? 1000 : isHovered ? 900 : node.spatialRole === 'core' ? 800
        : (point.radius * 2 + Math.log2(1 + degree) + importance + (node.anomaly ? 40 : 0))
      const group = node.groupId ?? node.parentId ?? node.type ?? ''
      point.color = node.anomaly
        ? anomaly?.color ?? defaultAnomaly?.color ?? anomalyColour
        : node.color || this.groupColour(group)
      const anomalyOutline = node.anomaly ? anomaly?.outline ?? defaultAnomaly?.outline ?? point.color : false
      point.outline = isSelected ? this.theme.selection : isHovered ? point.color : anomalyOutline || undefined
      point.dim = active && !isSelected && !isHovered && !highlighted ? node.anomaly ? .63 : .27 : 1
      point.opacityFloor = isSelected || isHovered ? 1 : highlighted ? .88 : node.anomaly ? .83 : 0
      this.screenById.set(node.id, point)
      if (!point.visible) continue
      this.canvasNodes.push(point)
      const bucket = cellKey(Math.floor(point.x / pickCell), Math.floor(point.y / pickCell))
      const sameCell = this.nodeCells.get(bucket)
      if (sameCell) sameCell.push(point)
      else this.nodeCells.set(bucket, [point])
      if (point.radius > pickCell - 4) this.largeNodes.push(point)
      if (group && (effects.spokes || effects.groupLabels)) this.addToGroup(group, point)
    }
    this.points.length = view.nodes.length
    const close = ordinaryNear === Infinity ? nearest : ordinaryNear
    const far = ordinaryFar === -Infinity ? furthest : ordinaryFar
    this.depth[0] = Number.isFinite(close) ? close : 0
    this.depth[1] = far > close ? 1 / (far - close) : 0
    this.depth[2] = depthAware ? clamp(finite(frame.appearance?.farOpacity, .2), 0, 1) : 1
    // The circles write depth for edges and blend from back to front where circles overlap.
    this.canvasNodes.sort((a, b) => b.depth - a.depth)
    if (webgl) this.nodeBatch.begin(this.canvasNodes.length)
    for (const point of this.canvasNodes) {
      point.opacity = point.dim * Math.max(point.opacityFloor, this.depthOpacity(point.depth))
      if (webgl) this.nodeBatch.push(point)
    }
    if (webgl) this.nodeBatch.finish()
  }

  private addToGroup(group: string, point: ScreenNode) {
    let centre = this.groupCentres.get(group)
    if (!centre) {
      centre = { x: 0, y: 0, z: 0, depth: 0, count: 0, color: this.groupColour(group) }
      this.groupCentres.set(group, centre)
    }
    centre.x += point.x
    centre.y += point.y
    centre.z += point.z
    centre.depth += point.depth
    centre.count++
    if (point.node.id === group) centre.label = point.node.label
  }

  private drawEdges(frame: RenderFrame, webgl: boolean) {
    this.segmentCount = 0
    this.edgesIndexed = false
    const { edges } = frame.view
    const retainFraction = edges.length > 3000 && frame.quality < .72 ? .36 + frame.quality * .8 : 1
    let segments = edges.length + (frame.effects.spokes ? this.canvasNodes.length : 0)
    for (let i = 0; i < edges.length; i++) {
      if (edges[i].source === edges[i].target) segments += 11
      else if (this.routes[i]) segments += 5
      if (edges[i].directed || edges[i].bidirectional) segments += edges[i].bidirectional ? 4 : 2
    }
    if (webgl) this.edgeBatch.begin(segments, frame.width, frame.height)
    const active = frame.selected.size > 0 || frame.selectedEdge !== null
    const showAllDirections = edges.length < 1600
    const densityOpacity = Math.min(1, Math.sqrt(3200 / Math.max(1, edges.length)))
    for (let index = 0; index < edges.length; index++) {
      const edge = edges[index]
      const from = this.screenById.get(edge.source)
      const to = this.screenById.get(edge.target)
      if (!from || !to) continue
      const self = from === to
      const canDecorate = from.z >= -1 && from.z <= 1 && to.z >= -1 && to.z <= 1
      if ((self && !from.visible)
        || (!self && canDecorate && !intersectsScreen(from, to, frame.width, frame.height))) continue
      const previousSegmentCount = this.segmentCount
      const selected = edge.id === frame.selectedEdge
      const outgoing = frame.selected.has(edge.source)
      const incoming = frame.selected.has(edge.target)
      const indirect = frame.highlightedEdges?.has(edge.id)
      const visible = !active || selected || outgoing || incoming || indirect
      const connectedToHover = frame.hovered === edge.source || frame.hovered === edge.target
      const emphasised = selected || outgoing || incoming || indirect || connectedToHover
      if (!emphasised && retainFraction < 1 && (index * .61803398875) % 1 >= retainFraction) continue
      const showDirection = (showAllDirections || emphasised) && (edge.directed || edge.bidirectional)
      const confidence = clamp(finite(edge.confidence, 1), 0, 1)
      const inferred = /^(inferred|secondary)$/i.test(edge.type || '')
      const dashed = edge.dashed ?? (confidence < .62 || inferred)
      const color = edge.color || (
        selected ? this.theme.selection
          : edge.directed && outgoing && !incoming ? '#5fcfc4'
            : edge.directed && incoming && !outgoing ? '#a194ed'
              : this.theme.edge
      )
      const weight = clamp(finite(edge.weight, 1), 0, 12)
      const opacity = !visible ? .036 : selected ? .93 : outgoing || incoming ? .69 : indirect ? .44
        : (.14 + confidence * .18) * (.78 + Math.min(.45, weight * .12)) * densityOpacity
      const depthFloor = selected ? 1 : outgoing || incoming || indirect ? .78 : 0
      const baseWidth = 1 + Math.max(0, Math.log2(1 + weight) - 1) * .35
      const width = clamp(finite(edge.width, baseWidth) * (selected ? 1.7 : outgoing || incoming ? 1.3 : 1), .35, 14)
      const offset = this.routes[index]
      if (self) {
        const radius = from.radius + 5 + Math.min(Math.abs(offset), 24) * 3
        let phase = 0
        for (let segment = 0; segment <= 12; segment++) {
          const angle = Math.PI * (.28 + segment / 12 * 1.54)
          this.routePoint(segment, from.x + Math.cos(angle) * radius, from.y - radius * .92 + Math.sin(angle) * radius, from.z)
          if (segment) {
            phase += this.drawProjectedSegment(segment - 1, segment, frame, webgl, color, opacity, depthFloor, width, edge.id, phase, dashed)
          }
        }
        if (showDirection) this.arrow(11, 12, frame, webgl, color, opacity, depthFloor, width, edge.id)
        if (showDirection && edge.bidirectional) this.arrow(1, 0, frame, webgl, color, opacity, depthFloor, width, edge.id)
      } else if (canDecorate) {
        const dx = to.x - from.x
        const dy = to.y - from.y
        const length = Math.hypot(dx, dy)
        if (length < .15) continue
        const dxUnit = dx / length
        const dyUnit = dy / length
        const trimStart = Math.min(from.radius * .84, length * .24)
        const trimEnd = Math.min(to.radius * .84, length * .24)
        const bend = Math.sign(offset) * Math.ceil(Math.abs(offset) / 2) * (Math.abs(offset) % 2 ? 1 : -1)
        const curvature = bend * 12 / (1 + Math.abs(bend) * .22)
        const chunks = offset ? 6 : 1
        let phase = 0
        for (let segment = 0; segment <= chunks; segment++) {
          const unit = segment / chunks
          const along = trimStart + unit * (length - trimStart - trimEnd)
          const lateral = 4 * unit * (1 - unit) * curvature
          this.routePoint(segment, from.x + dxUnit * along - dyUnit * lateral,
            from.y + dyUnit * along + dxUnit * lateral, from.z + (to.z - from.z) * along / length)
          if (segment) {
            phase += this.drawProjectedSegment(segment - 1, segment, frame, webgl, color, opacity, depthFloor, width, edge.id, phase, dashed)
          }
        }
        if (length > 16 && showDirection) {
          this.arrow(chunks - 1, chunks, frame, webgl, color, opacity, depthFloor, width, edge.id)
          if (edge.bidirectional) this.arrow(1, 0, frame, webgl, color, opacity, depthFloor, width, edge.id)
        }
        if (visible && frame.effects.particles && frame.quality > .55 && index % 5 === 0 && index < 950) {
          const t = (frame.time * .00024 + index * .618033) % 1
          const distance = trimStart + t * (length - trimStart - trimEnd)
          const offsetPx = 4 * t * (1 - t) * curvature
          const x = from.x + dxUnit * distance - dyUnit * offsetPx
          const y = from.y + dyUnit * distance + dxUnit * offsetPx
          const z = from.z + (to.z - from.z) * (distance / length)
          const occluder = webgl ? this.findNode(x, y, 0) : undefined
          if (!occluder || z <= occluder.z) this.dot(x, y, 1.6, color, .76 * Math.max(depthFloor, this.edgeDepthOpacity(z)))
        }
      } else if (this.clipEdge(from, to, frame)) {
        this.drawProjectedSegment(0, 1, frame, webgl, color, opacity, depthFloor, width, edge.id, 0, dashed)
      }
      if (this.segmentCount > previousSegmentCount) this.visibleEdgeCount++
    }
    if (frame.effects.spokes) this.spokes(frame, webgl)
    if (webgl) this.edgeBatch.finish()
  }

  private clipEdge(from: ScreenNode, to: ScreenNode, frame: RenderFrame): boolean {
    // Clip in view space before perspective division.
    const viewStart = this.clipStart.copy(from.world).applyMatrix4(frame.camera.matrixWorldInverse)
    const viewEnd = this.clipEnd.copy(to.world).applyMatrix4(frame.camera.matrixWorldInverse)
    const start = -viewStart.z
    const end = -viewEnd.z
    const { near, far } = frame.camera
    const delta = end - start
    if ((start < near && end < near) || (start > far && end > far)) return false
    const a = start < near ? (near - start) / delta : start > far ? (far - start) / delta : 0
    const b = end < near ? (near - start) / delta : end > far ? (far - start) / delta : 1
    this.segmentStart.copy(from.world).lerp(to.world, a).applyMatrix4(this.viewProjection)
    this.segmentEnd.copy(from.world).lerp(to.world, b).applyMatrix4(this.viewProjection)
    this.routePoint(0, (this.segmentStart.x + 1) * frame.width / 2,
      (1 - this.segmentStart.y) * frame.height / 2, clamp(this.segmentStart.z, -1, 1))
    this.routePoint(1, (this.segmentEnd.x + 1) * frame.width / 2,
      (1 - this.segmentEnd.y) * frame.height / 2, clamp(this.segmentEnd.z, -1, 1))
    return true
  }

  private visibleEdgeCount = 0
  private readonly route = new Float64Array(16 * 3)

  private edgeDepthOpacity(z: number) {
    const [a, b, c, d] = this.projection
    return this.depthOpacity(-(b - z * d) / (z * c - a))
  }

  private routePoint(index: number, x: number, y: number, z: number) {
    const offset = index * 3
    this.route[offset] = x
    this.route[offset + 1] = y
    this.route[offset + 2] = z
  }

  private drawProjectedSegment(a: number, b: number, frame: RenderFrame, webgl: boolean,
    color: string, opacity: number, depthFloor: number, width: number, id: string, phase: number, dashed: boolean) {
    const start = a * 3
    const end = b * 3
    const x1 = this.route[start]
    const y1 = this.route[start + 1]
    const z1 = this.route[start + 2]
    const x2 = this.route[end]
    const y2 = this.route[end + 1]
    const z2 = this.route[end + 2]
    const length = Math.hypot(x2 - x1, y2 - y1)
    if (Math.max(x1, x2) < -16 || Math.min(x1, x2) > frame.width + 16
      || Math.max(y1, y2) < -16 || Math.min(y1, y2) > frame.height + 16) return length
    if (webgl) {
      this.segmentStart.set(x1 / frame.width * 2 - 1, 1 - y1 / frame.height * 2, z1)
      this.segmentEnd.set(x2 / frame.width * 2 - 1, 1 - y2 / frame.height * 2, z2)
      this.edgeBatch.push(this.segmentStart, this.segmentEnd, getColour(color), opacity, depthFloor, width, phase, dashed)
    } else if (this.ctx) {
      const ctx = this.ctx
      ctx.strokeStyle = color
      ctx.globalAlpha = opacity * Math.max(depthFloor, this.edgeDepthOpacity((z1 + z2) / 2))
      ctx.lineWidth = width
      ctx.lineDashOffset = -phase
      ctx.setLineDash(dashed ? dash : solid)
      ctx.beginPath()
      ctx.moveTo(x1, y1)
      ctx.lineTo(x2, y2)
      ctx.stroke()
    }
    if (id) {
      let segment = this.edgeSegments[this.segmentCount]
      if (!segment) {
        segment = { x1, y1, z1, x2, y2, z2, id, width }
        this.edgeSegments[this.segmentCount] = segment
      } else {
        segment.x1 = x1
        segment.y1 = y1
        segment.z1 = z1
        segment.x2 = x2
        segment.y2 = y2
        segment.z2 = z2
        segment.id = id
        segment.width = width
      }
      this.segmentCount++
    }
    return length
  }

  private arrow(from: number, to: number, frame: RenderFrame, webgl: boolean,
    color: string, opacity: number, depthFloor: number, width: number, id: string) {
    const start = from * 3
    const end = to * 3
    const x = this.route[end]
    const y = this.route[end + 1]
    const z = this.route[end + 2]
    const dx = x - this.route[start]
    const dy = y - this.route[start + 1]
    const length = Math.hypot(dx, dy)
    const size = clamp(3.7 + width, 4, 10)
    if (length < size) return
    const baseX = x - dx / length * size
    const baseY = y - dy / length * size
    const wingX = dy / length * size * .53
    const wingY = -dx / length * size * .53
    this.routePoint(13, baseX + wingX, baseY + wingY, z)
    this.routePoint(14, baseX - wingX, baseY - wingY, z)
    this.drawProjectedSegment(13, to, frame, webgl, color, Math.min(1, opacity * 1.14), depthFloor, width, id, 0, false)
    this.drawProjectedSegment(14, to, frame, webgl, color, Math.min(1, opacity * 1.14), depthFloor, width, id, 0, false)
  }

  private spokes(frame: RenderFrame, webgl: boolean) {
    for (const point of this.canvasNodes) {
      const key = point.node.groupId ?? point.node.parentId ?? point.node.type
      if (!key) continue
      const centre = this.groupCentres.get(key)
      if (!centre || centre.count < 3) continue
      this.routePoint(0, point.x, point.y, point.z)
      this.routePoint(1, centre.x / centre.count, centre.y / centre.count, centre.z / centre.count)
      this.drawProjectedSegment(0, 1, frame, webgl, centre.color, .11, 0, .7, '', 0, false)
    }
  }

  private dot(x: number, y: number, radius: number, color: string, opacity: number) {
    const ctx = this.ctx
    if (!ctx || !Number.isFinite(x + y + radius) || radius <= 0) return
    ctx.globalAlpha = opacity
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(x, y, radius, 0, 2 * Math.PI)
    ctx.fill()
  }

  private paintCanvasNodes(frame: RenderFrame) {
    const ctx = this.ctx
    if (!ctx) return
    const maxRadius = Math.hypot(frame.width, frame.height)
    for (const point of this.canvasNodes) {
      const radius = Math.min(point.radius, maxRadius)
      this.dot(point.x, point.y, radius, point.color, point.opacity)
      if (!point.outline) continue
      ctx.globalAlpha = point.opacity
      ctx.lineWidth = 1.1
      ctx.setLineDash(solid)
      ctx.strokeStyle = point.outline
      ctx.beginPath()
      ctx.arc(point.x, point.y, radius + 1.9, 0, 2 * Math.PI)
      ctx.stroke()
    }
  }

  private readonly labels: ScreenNode[] = []
  private readonly labelCells = new Set<number>()

  private paintLabels(frame: RenderFrame) {
    const ctx = this.ctx
    if (!ctx) return
    const placements: GraphLabelPlacement[] | undefined = frame.onLabelPlacements ? [] : undefined
    this.labelCells.clear()
    this.labels.length = 0
    const itemLimit = Math.max(6, Math.min(100, Math.round(frame.width * frame.height / 9500 * frame.quality)))
    const dense = this.canvasNodes.length > 350
    const active = frame.selected.size > 0 || frame.selectedEdge !== null
    for (const point of this.canvasNodes) {
      const emphasised = point.priority >= 900
      const relevant = !active || this.related.has(point.node.id) || frame.highlightedNodes?.has(point.node.id)
      if (emphasised || (relevant && (point.node.anomaly || point.node.spatialRole === 'core' || point.radius > (dense ? 4.5 : 3.9) || (!dense && point.priority > 15)))) {
        this.labels.push(point)
      }
    }
    this.labels.sort((a, b) => b.priority - a.priority || a.z - b.z)
    let used = 0
    ctx.textBaseline = 'middle'
    for (const point of this.labels) {
      if (used >= itemLimit) break
      const emphasised = point.priority >= 900
      if (!emphasised && frame.dimension === '3d' && this.findNode(point.x, point.y, 0)?.node.id !== point.node.id) continue
      const label = (point.node.label || point.node.id).slice(0, 80)
      ctx.font = `${emphasised ? 600 : 500} ${emphasised ? 13 : 11}px system-ui, sans-serif`
      const reserved = point.node.labelLeadingSpace ?? 0
      const leading = point.node.label?.trim() && Number.isFinite(reserved) ? Math.max(0, reserved) : 0
      const labelWidth = ctx.measureText(label).width + leading
      const right = point.x + point.radius + 6
      const x = right + labelWidth < frame.width - 5 ? right : point.x - point.radius - labelWidth - 6
      if (!this.reserveLabel(x, point.y, labelWidth, frame)) continue
      ctx.globalAlpha = emphasised ? 1 : point.opacity * .82
      ctx.lineJoin = 'round'
      ctx.lineWidth = emphasised ? 4.5 : 3
      ctx.strokeStyle = this.theme.background
      ctx.strokeText(label, x + leading, point.y)
      ctx.fillStyle = emphasised ? this.theme.selection : this.theme.text
      ctx.fillText(label, x + leading, point.y)
      if (leading) placements?.push({ id: point.node.id, x, y: point.y, opacity: ctx.globalAlpha })
      used++
    }
    if (placements) frame.onLabelPlacements?.(placements)
    if (!frame.effects.groupLabels) return
    ctx.font = '600 10px system-ui, sans-serif'
    for (const [key, group] of this.groupCentres) {
      if (used >= itemLimit + 16) break
      if (group.count < 3) continue
      const label = (group.label || this.screenById.get(key)?.node.label || key).slice(0, 40)
      const labelWidth = ctx.measureText(label).width
      const x = group.x / group.count - labelWidth / 2
      const y = group.y / group.count + 18
      if (!this.reserveLabel(x, y, labelWidth, frame)) continue
      ctx.globalAlpha = .68 * this.depthOpacity(group.depth / group.count)
      ctx.strokeStyle = this.theme.background
      ctx.lineWidth = 4
      ctx.strokeText(label, x, y)
      ctx.fillStyle = group.color
      ctx.fillText(label, x, y)
      used++
    }
  }

  private reserveLabel(x: number, y: number, width: number, frame: RenderFrame): boolean {
    if (x < 3 || x + width > frame.width - 3 || y < 8 || y > frame.height - 8) return false
    const left = Math.floor((x - 2) / 12)
    const right = Math.floor((x + width + 2) / 12)
    const top = Math.floor((y - 7) / 12)
    const bottom = Math.floor((y + 7) / 12)
    for (let col = left; col <= right; col++) {
      for (let row = top; row <= bottom; row++) {
        if (this.labelCells.has(cellKey(col, row))) return false
      }
    }
    for (let col = left; col <= right; col++) {
      for (let row = top; row <= bottom; row++) this.labelCells.add(cellKey(col, row))
    }
    return true
  }

  private readonly projectedActivity: Projected = { x: 0, y: 0, z: 0, radius: 0, visible: false }

  private paintActivity(frame: RenderFrame) {
    const ctx = this.ctx
    if (!ctx) return
    const { activity, camera, effects, width, height, dimension } = frame
    if (!(effects.activity || effects.highlights || effects.heatmap || effects.trails)) return
    const point = this.projectedActivity
    const count = Math.min(activity.length, frame.quality > .6 ? 180 : 45)
    for (let i = 0; i < count; i++) {
      const orb = activity[i]
      const tint = orb.activity.color || '#80f5dc'
      this.segmentStart.set(orb.position[0], orb.position[1], dimension === '3d' ? orb.position[2] : 0)
      project(this.segmentStart, camera, width, height, point, this.scratch)
      if (point.z < -1 || point.z > 1 || point.x < -40 || point.x > width + 40 || point.y < -40 || point.y > height + 40) continue
      const x = point.x
      const y = point.y
      const fade = Math.min(1, (1 - orb.progress) * 5)
      const occludingNode = this.findNode(x, y, 0)
      const occluded = occludingNode && point.z > occludingNode.z + .004
      if (effects.heatmap && !occluded) {
        const radius = effects.highlights ? 34 : 25
        const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius)
        gradient.addColorStop(0, tint)
        gradient.addColorStop(1, 'transparent')
        ctx.globalAlpha = fade * .26
        ctx.fillStyle = gradient
        ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2)
      }
      if (effects.trails && orb.trail) {
        for (let trailIndex = 0; trailIndex < orb.trail.length; trailIndex++) {
          const step = orb.trail[trailIndex]
          this.segmentStart.set(step[0], step[1], dimension === '3d' ? step[2] : 0)
          project(this.segmentStart, camera, width, height, point, this.scratch)
          if (point.z >= -1 && point.z <= 1) {
            const trailProgress = (trailIndex + 1) / orb.trail.length
            const blocker = this.findNode(point.x, point.y, 0)
            if (!blocker || point.z <= blocker.z + .004) {
              this.dot(point.x, point.y, 1 + 2.3 * trailProgress, tint, fade * trailProgress * .27)
            }
          }
        }
      }
      if (effects.highlights) {
        const node = orb.activity.nodeId ? this.screenById.get(orb.activity.nodeId) : undefined
        const radius = (node?.radius ?? 4) + 3 + 5 * Math.sin(orb.progress * Math.PI)
        ctx.globalAlpha = fade * .72
        ctx.strokeStyle = tint
        ctx.lineWidth = 1.1
        ctx.setLineDash(solid)
        ctx.beginPath()
        ctx.arc(x, y, radius, 0, 2 * Math.PI)
        ctx.stroke()
      }
      if (effects.activity && !occluded) {
        this.dot(x, y, 5.5, tint, fade * .18)
        this.dot(x, y, 2.7, tint, fade)
      }
    }
  }

  private timeGpu() {
    const gl = this.gl
    const timer = this.timer
    if (!gl || !timer) return false
    if (gl.getParameter(timer.GPU_DISJOINT_EXT)) {
      if (this.query) gl.deleteQuery(this.query)
      this.query = null
      this.gpuMs = null
      return false
    }
    if (this.query && gl.getQueryParameter(this.query, gl.QUERY_RESULT_AVAILABLE)) {
      this.gpuMs = (gl.getQueryParameter(this.query, gl.QUERY_RESULT) as number) / 1e6
      gl.deleteQuery(this.query)
      this.query = null
    }
    if (this.query) return false
    this.query = gl.createQuery()
    if (!this.query) return false
    gl.beginQuery(timer.TIME_ELAPSED_EXT, this.query)
    return true
  }

  render(frame: RenderFrame): Pick<GraphStats, 'backend' | 'visibleNodes' | 'visibleEdges' | 'drawCalls' | 'gpuMs'> {
    const webgl = !!this.gpu && !this.lost
    this.visibleEdgeCount = 0
    if (frame.width <= 0 || frame.height <= 0) {
      return { backend: webgl ? 'webgl' : 'canvas', visibleNodes: 0, visibleEdges: 0, drawCalls: 0, gpuMs: this.gpuMs }
    }
    if (frame.theme !== this.currentTheme) {
      this.currentTheme = frame.theme
      this.theme = typeof frame.theme === 'string' ? defaultThemes[frame.theme] : frame.theme
      this.styledColours.clear()
      this.scene.background = getColour(this.theme.background)
    }
    this.indexView(frame.view)
    this.resize(frame.width, frame.height, frame.quality)
    frame.camera.updateMatrixWorld()
    this.viewProjection.multiplyMatrices(frame.camera.projectionMatrix, frame.camera.matrixWorldInverse)
    this.related.clear()
    if (frame.selected.size || frame.selectedEdge !== null) {
      for (const edge of frame.view.edges) {
        if (frame.selected.has(edge.source) || frame.selected.has(edge.target)
          || edge.id === frame.selectedEdge) {
          this.related.add(edge.source)
          this.related.add(edge.target)
        }
      }
    }
    if (this.ctx) {
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
      this.ctx.globalAlpha = 1
      if (webgl) this.ctx.clearRect(0, 0, frame.width + 1, frame.height + 1)
      else {
        this.ctx.fillStyle = this.theme.background
        this.ctx.fillRect(0, 0, frame.width + 1, frame.height + 1)
      }
    }
    this.drawNodes(frame, webgl)
    this.drawEdges(frame, webgl)
    if (!webgl) this.paintCanvasNodes(frame)
    if (webgl) {
      const timing = this.timeGpu()
      this.gpu!.render(this.scene, frame.camera)
      if (timing && this.timer) this.gl!.endQuery(this.timer.TIME_ELAPSED_EXT)
    }
    this.paintActivity(frame)
    this.paintLabels(frame)
    if (this.ctx) this.ctx.globalAlpha = 1
    return {
      backend: webgl ? 'webgl' : 'canvas',
      visibleNodes: this.canvasNodes.length,
      visibleEdges: this.visibleEdgeCount,
      drawCalls: webgl ? this.gpu!.info.render.calls : 0,
      gpuMs: webgl ? this.gpuMs : null,
    }
  }

  private findNode(x: number, y: number, extra: number) {
    let match: ScreenNode | undefined
    let nearestDepth = Infinity
    let nearestCentre = Infinity
    const col = Math.floor(x / pickCell)
    const row = Math.floor(y / pickCell)
    for (let cx = col - 1; cx <= col + 1; cx++) {
      for (let cy = row - 1; cy <= row + 1; cy++) {
        const bucket = this.nodeCells.get(cellKey(cx, cy))
        if (!bucket) continue
        for (const p of bucket) {
          const distance = (x - p.x) ** 2 + (y - p.y) ** 2
          if (p.z > nearestDepth || distance > (p.radius + extra) ** 2 || (p.z === nearestDepth && distance >= nearestCentre)) continue
          match = p
          nearestDepth = p.z
          nearestCentre = distance
        }
      }
    }
    for (const p of this.largeNodes) {
      const distance = (x - p.x) ** 2 + (y - p.y) ** 2
      if (p.z > nearestDepth || distance > (p.radius + extra) ** 2 || (p.z === nearestDepth && distance >= nearestCentre)) continue
      match = p
      nearestDepth = p.z
      nearestCentre = distance
    }
    return match
  }

  private indexEdges() {
    if (this.edgesIndexed) return
    this.edgesIndexed = true
    this.edgeCells.clear()
    for (let i = 0; i < this.segmentCount; i++) {
      const segment = this.edgeSegments[i]
      const dx = segment.x2 - segment.x1
      const dy = segment.y2 - segment.y1
      // Clip the traversal to the viewport before stepping through its cells.
      let first = 0
      let last = 1
      if (dx) {
        const a = (-pickCell - segment.x1) / dx
        const b = (this.width + pickCell - segment.x1) / dx
        first = Math.max(first, Math.min(a, b))
        last = Math.min(last, Math.max(a, b))
      }
      if (dy) {
        const a = (-pickCell - segment.y1) / dy
        const b = (this.height + pickCell - segment.y1) / dy
        first = Math.max(first, Math.min(a, b))
        last = Math.min(last, Math.max(a, b))
      }
      if (last < first) continue
      const count = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) * (last - first) / (pickCell * .75))
      let previousCell = NaN
      for (let step = 0; step <= count; step++) {
        const t = first + step / (count || 1) * (last - first)
        const key = cellKey(Math.floor((segment.x1 + t * dx) / pickCell), Math.floor((segment.y1 + t * dy) / pickCell))
        if (key === previousCell) continue
        previousCell = key
        const bucket = this.edgeCells.get(key)
        if (bucket) bucket.push(segment)
        else this.edgeCells.set(key, [segment])
      }
    }
  }

  pick(x: number, y: number): PickResult {
    const point = this.findNode(x, y, 4)
    if (point) return { kind: 'node', id: point.node.id }
    this.indexEdges()
    const col = Math.floor(x / pickCell)
    const row = Math.floor(y / pickCell)
    let best = Infinity
    let bestDepth = Infinity
    let result: Segment | undefined
    for (let cx = col - 1; cx <= col + 1; cx++) {
      for (let cy = row - 1; cy <= row + 1; cy++) {
        const bucket = this.edgeCells.get(cellKey(cx, cy))
        if (!bucket) continue
        for (const segment of bucket) {
          const distance = segmentDistanceSquared(x, y, segment)
          const depth = (segment.z1 + segment.z2) / 2
          if (distance > (4 + segment.width / 2) ** 2 || distance > best || (distance === best && depth >= bestDepth)) continue
          best = distance
          bestDepth = depth
          result = segment
        }
      }
    }
    return result ? { kind: 'edge', id: result.id } : null
  }

  private releaseBatches() {
    this.nodeBatch.release()
    this.edgeBatch.release()
  }

  dispose() {
    this.surface.removeEventListener('webglcontextlost', this.onLost)
    this.surface.removeEventListener('webglcontextrestored', this.onRestored)
    if (this.query) this.gl?.deleteQuery(this.query)
    this.releaseBatches()
    this.edgeBatch.clear()
    this.nodeBatch.clear()
    this.gpu?.dispose()
    this.gpu?.forceContextLoss()
    this.gpu = undefined
    this.gl = undefined
    this.query = null
    this.scene.clear()
    this.surface.remove()
    this.overlay.remove()
    this.overlay.width = this.overlay.height = 1
    this.points.length = 0
    this.canvasNodes.length = 0
    this.largeNodes.length = 0
    this.edgeSegments.length = 0
    this.routes.length = 0
    this.phases.length = 0
    this.labels.length = 0
    this.screenById.clear()
    this.nodeCells.clear()
    this.edgeCells.clear()
    this.related.clear()
    this.groupCentres.clear()
    this.styledColours.clear()
    this.degrees.clear()
    this.labelCells.clear()
    this.view = undefined
  }
}

const dash = [4, 4]
const solid: number[] = []
