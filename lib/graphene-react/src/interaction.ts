import { OrthographicCamera, PerspectiveCamera, Spherical, Vector3 } from 'three'
import type { Dimension, GraphCamera, GraphInteractions, Position } from './types.js'

export type Pick = { kind: 'node' | 'edge'; id: string } | null

interface InputCallbacks {
  invalidate(): void
  interactions(): GraphInteractions | undefined
  pick(x: number, y: number): Pick
  hover(id: string | null): void
  select(pick: Pick, append: boolean): void
  activate(pick: Pick): void
  drag(id: string, delta: Vector3): void
  fit(): void
  navigate(direction: 'parent' | 'child'): void
}

export class GraphInteraction {
  readonly perspective = new PerspectiveCamera(42, 1, 0.01, 100000)
  readonly orthographic = new OrthographicCamera(-1, 1, 1, -1, 0.01, 100000)
  private target = new Vector3()
  private distance = 125
  private azimuth = 0.16
  private elevation = 0.22
  private dimension: Dimension = '3d'
  private orientation = 1
  private width = 1
  private height = 1
  private goal: GraphCamera | null = null
  private listeners = new AbortController()
  private keys = new Set<string>()
  private pointers = new Map<number, { x: number; y: number }>()
  private gesture: { x: number; y: number; moved: boolean; orbiting: boolean; button: number; hit: Pick } | null = null
  private pinchDistance = 0
  private lastTap: { time: number; x: number; y: number } | null = null
  private host: HTMLElement
  private callbacks: InputCallbacks
  private offset = new Vector3()
  private worldTarget = new Vector3()
  private spherical = new Spherical()

  constructor(host: HTMLElement, callbacks: InputCallbacks) {
    this.host = host
    this.callbacks = callbacks
    const options = { signal: this.listeners.signal }
    host.addEventListener('pointerdown', this.pointerDown, options)
    host.addEventListener('pointermove', this.pointerMove, options)
    host.addEventListener('pointerup', this.pointerUp, options)
    host.addEventListener('pointercancel', this.pointerCancel, options)
    host.addEventListener('lostpointercapture', this.pointerCancel, options)
    host.addEventListener('pointerleave', () => callbacks.hover(null), options)
    host.addEventListener('dblclick', this.doubleClick, options)
    host.addEventListener('wheel', this.wheel, { ...options, passive: false })
    host.addEventListener('keydown', this.keyDown, options)
    host.addEventListener('keyup', event => this.keys.delete(event.key.toLowerCase()), options)
    host.addEventListener('blur', () => this.keys.clear(), options)
    host.addEventListener('contextmenu', event => event.preventDefault(), options)
  }

  get camera() {
    return this.dimension === '3d' ? this.perspective : this.orthographic
  }

  get moving() {
    return this.pointers.size > 0 || this.hasMovementKeys() || this.goal !== null || this.orientation !== (this.dimension === '3d' ? 1 : 0)
  }

  get pressing() {
    return this.pointers.size > 0 || this.hasMovementKeys()
  }

  get orbiting() {
    return this.dimension === '3d' && this.gesture?.orbiting === true
  }

  get cameraDistance() {
    return this.distance
  }

  get state(): GraphCamera {
    return { target: this.target.toArray(), distance: this.distance, azimuth: this.azimuth, elevation: this.elevation }
  }

  configure(dimension: Dimension, width: number, height: number, animate = false) {
    if (dimension !== this.dimension && !animate) this.orientation = dimension === '3d' ? 1 : 0
    this.dimension = dimension
    this.width = Math.max(width, 1)
    this.height = Math.max(height, 1)
    this.updateCamera()
  }

  setState(partial: Partial<GraphCamera>, animated: boolean) {
    const next = { ...this.state, ...this.goal, ...partial }
    next.distance = Number.isFinite(next.distance) ? Math.min(50000, Math.max(0.25, next.distance)) : this.distance
    next.azimuth = Number.isFinite(next.azimuth) ? next.azimuth : this.azimuth
    next.elevation = Number.isFinite(next.elevation) ? Math.min(1.55, Math.max(-1.55, next.elevation)) : this.elevation
    next.target = next.target.every(Number.isFinite) ? [...next.target] : this.target.toArray()
    if (animated) {
      this.goal = next
    } else {
      this.goal = null
      this.target.fromArray(next.target)
      this.distance = next.distance
      this.azimuth = next.azimuth
      this.elevation = next.elevation
      this.updateCamera()
    }
    this.callbacks.invalidate()
  }

  follow(position: Position, delta: number, immediate = false) {
    this.goal = null
    this.target.lerp(this.worldTarget.fromArray(position), immediate ? 1 : 1 - Math.exp(-delta / 170))
  }

  step(delta: number, idleRotation: boolean, animate: boolean) {
    const goalOrientation = this.dimension === '3d' ? 1 : 0
    this.orientation += (goalOrientation - this.orientation) * (animate ? 1 - Math.exp(-delta / 55) : 1)
    if (Math.abs(goalOrientation - this.orientation) < 0.002) this.orientation = goalOrientation
    if (this.goal) {
      const goal = this.goal
      const amount = animate ? 1 - Math.exp(-delta / 85) : 1
      this.target.lerp(this.worldTarget.fromArray(goal.target), amount)
      this.distance += (goal.distance - this.distance) * amount
      this.azimuth += (goal.azimuth - this.azimuth) * amount
      this.elevation += (goal.elevation - this.elevation) * amount
      if (this.target.distanceTo(this.worldTarget) + Math.abs(this.distance - goal.distance) +
          Math.abs(this.azimuth - goal.azimuth) + Math.abs(this.elevation - goal.elevation) < 0.025) {
        this.target.copy(this.worldTarget)
        this.distance = goal.distance
        this.azimuth = goal.azimuth
        this.elevation = goal.elevation
        this.goal = null
      }
    }

    if (this.callbacks.interactions()?.keyboard === false) this.keys.clear()
    if (this.keys.size) {
      const has = (...keys: string[]) => keys.some(key => this.keys.has(key))
      const speed = this.distance * delta * (has('shift') ? 0.0024 : 0.0008)
      const horizontal = Number(has('d', 'arrowright')) - Number(has('a', 'arrowleft'))
      const vertical = Number(has('w', 'arrowup')) - Number(has('s', 'arrowdown'))
      const lift = Number(has('e')) - Number(has('q'))
      const rotation = this.dimension === '3d' ? this.azimuth : 0
      this.target.x += speed * (horizontal * Math.cos(rotation) - (this.dimension === '3d' ? vertical * Math.sin(rotation) : 0))
      this.target.z += this.dimension === '3d' ? speed * (-horizontal * Math.sin(rotation) - vertical * Math.cos(rotation)) : 0
      this.target.y += speed * (this.dimension === '3d' ? lift : vertical)
    }

    if (idleRotation && !this.moving && this.dimension === '3d') this.azimuth = (this.azimuth + delta * 0.00008) % (Math.PI * 2)
    this.updateCamera()
  }

  private hasMovementKeys() {
    return this.keys.size > Number(this.keys.has('shift'))
  }

  private updateCamera() {
    const camera = this.camera
    const aspect = this.width / this.height
    const halfHeight = Math.tan(this.perspective.fov * Math.PI / 360) * this.distance
    const near = Math.max(0.005, this.distance / 6000)
    const far = Math.max(10000, this.distance * 5)
    camera.near = near
    camera.far = far
    if (camera instanceof OrthographicCamera) {
      camera.left = -halfHeight * aspect
      camera.right = halfHeight * aspect
      camera.top = halfHeight
      camera.bottom = -halfHeight
    } else {
      camera.aspect = aspect
    }
    this.spherical.set(this.distance, Math.PI / 2 - this.elevation * this.orientation, this.azimuth * this.orientation)
    camera.position.copy(this.target).add(this.offset.setFromSpherical(this.spherical))
    camera.lookAt(this.target)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
  }

  private unitsPerPixel() {
    return 2 * Math.tan(this.perspective.fov * Math.PI / 360) * this.distance / this.height
  }

  private planeDelta(x: number, y: number) {
    const scale = this.unitsPerPixel()
    return this.offset.set(x * scale, -y * scale, 0).applyQuaternion(this.camera.quaternion)
  }

  private zoom(factor: number, x: number, y: number) {
    const oldDistance = this.distance
    this.distance = Math.min(50000, Math.max(0.25, this.distance * factor))
    const ratio = 1 - oldDistance / this.distance
    this.target.add(this.planeDelta((x - this.width / 2) * -ratio, (y - this.height / 2) * -ratio))
    this.goal = null
    this.updateCamera()
    this.callbacks.invalidate()
  }

  private coordinates(event: MouseEvent) {
    const bounds = this.host.getBoundingClientRect()
    return { x: event.clientX - bounds.left, y: event.clientY - bounds.top }
  }

  private pointerDown = (event: PointerEvent) => {
    if (event.button > 1) return
    this.host.focus({ preventScroll: true })
    this.host.setPointerCapture(event.pointerId)
    const point = this.coordinates(event)
    this.pointers.set(event.pointerId, point)
    this.goal = null
    if (this.pointers.size === 1) {
      this.gesture = { ...point, moved: false, orbiting: false, button: event.button, hit: this.callbacks.pick(point.x, point.y) }
    } else {
      if (this.gesture) {
        this.gesture.moved = true
        this.gesture.orbiting = false
        this.gesture.hit = null
      }
      this.pinchDistance = 0
    }
    this.callbacks.invalidate()
  }

  private pointerMove = (event: PointerEvent) => {
    const point = this.coordinates(event)
    const previous = this.pointers.get(event.pointerId)
    if (!previous) {
      const hit = this.callbacks.pick(point.x, point.y)
      this.callbacks.hover(hit?.kind === 'node' ? hit.id : null)
      return
    }
    this.pointers.set(event.pointerId, point)
    const gesture = this.gesture
    if (!gesture) return
    const interactions = this.callbacks.interactions()
    if (this.pointers.size >= 2) {
      const [first, second] = this.pointers.values()
      const distance = Math.hypot(first.x - second.x, first.y - second.y)
      if (interactions?.zoom !== false && this.pinchDistance > 0 && distance > 0) {
        if (interactions?.pan !== false) this.target.sub(this.planeDelta((point.x - previous.x) / 2, (point.y - previous.y) / 2))
        this.zoom(this.pinchDistance / distance, (first.x + second.x) / 2, (first.y + second.y) / 2)
      }
      this.pinchDistance = distance
      return
    }
    if (!gesture.moved && Math.hypot(point.x - gesture.x, point.y - gesture.y) < 4) return
    const dx = point.x - (gesture.moved ? previous.x : gesture.x)
    const dy = point.y - (gesture.moved ? previous.y : gesture.y)
    gesture.moved = true
    gesture.orbiting = false
    if (interactions?.dragNodes !== false && gesture.hit?.kind === 'node' && gesture.button === 0 && !event.shiftKey) {
      this.callbacks.drag(gesture.hit.id, this.planeDelta(dx, dy))
    } else if (this.dimension === '2d' || event.shiftKey || gesture.button === 1) {
      if (interactions?.pan === false) return
      this.target.sub(this.planeDelta(dx, dy))
    } else {
      if (interactions?.orbit === false) return
      gesture.orbiting = true
      this.azimuth = (this.azimuth - dx * 0.006) % (Math.PI * 2)
      this.elevation = Math.max(-1.55, Math.min(1.55, this.elevation + dy * 0.006))
    }
    this.updateCamera()
    this.callbacks.invalidate()
  }

  private pointerUp = (event: PointerEvent) => {
    if (!this.pointers.has(event.pointerId)) return
    this.pointers.delete(event.pointerId)
    if (this.pointers.size) return
    const gesture = this.gesture
    this.gesture = null
    if (gesture && !gesture.moved && gesture.button === 0) {
      if (this.callbacks.interactions()?.selection !== false) this.callbacks.select(gesture.hit, event.ctrlKey || event.metaKey || event.shiftKey)
      if (event.pointerType === 'touch' && this.callbacks.interactions()?.activation !== false) {
        const point = this.coordinates(event)
        const now = performance.now()
        if (this.lastTap && now - this.lastTap.time < 330 && Math.hypot(point.x - this.lastTap.x, point.y - this.lastTap.y) < 24) {
          this.lastTap = null
          this.callbacks.activate(gesture.hit)
        } else {
          this.lastTap = { ...point, time: now }
        }
      }
    }
    this.callbacks.invalidate()
  }

  private pointerCancel = (event: PointerEvent) => {
    if (!this.pointers.delete(event.pointerId)) return
    if (!this.pointers.size) this.gesture = null
    this.callbacks.invalidate()
  }

  private doubleClick = (event: MouseEvent) => {
    if (this.callbacks.interactions()?.activation === false || (event as PointerEvent).pointerType === 'touch') return
    const point = this.coordinates(event)
    this.callbacks.activate(this.callbacks.pick(point.x, point.y))
  }

  private wheel = (event: WheelEvent) => {
    if (this.callbacks.interactions()?.zoom === false) return
    event.preventDefault()
    const point = this.coordinates(event)
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? this.height : 1
    this.zoom(Math.exp(Math.max(-1, Math.min(1, event.deltaY * unit * 0.0014))), point.x, point.y)
  }

  private keyDown = (event: KeyboardEvent) => {
    if (this.callbacks.interactions()?.keyboard === false || event.altKey || event.ctrlKey || event.metaKey) return
    const key = event.key.toLowerCase()
    if (key === 'f' || key === 'home') this.callbacks.fit()
    else if (key === '[' || key === ']') this.callbacks.navigate(key === '[' ? 'parent' : 'child')
    else if (key === 'escape' && this.callbacks.interactions()?.selection !== false) this.callbacks.select(null, false)
    else if (['w', 'a', 's', 'd', 'q', 'e', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift'].includes(key)) {
      if (key !== 'shift') this.goal = null
      this.keys.add(key)
      this.callbacks.invalidate()
    } else return
    event.preventDefault()
  }

  dispose() {
    this.listeners.abort()
    for (const id of this.pointers.keys()) {
      if (this.host.hasPointerCapture(id)) this.host.releasePointerCapture(id)
    }
    this.pointers.clear()
    this.keys.clear()
  }
}
