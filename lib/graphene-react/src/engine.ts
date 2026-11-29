import type { Vector3 } from 'three'
import { GraphInteraction } from './interaction.js'
import type { Pick } from './interaction.js'
import LayoutWorker from './layout.worker?worker&inline'
import { computeLayout, createLayoutInput, layoutTransfers } from './layout.js'
import { GraphModel, traceRelationships } from './model.js'
import type { GraphView } from './model.js'
import { GraphRenderer } from './renderer.js'
import type { RenderFrame } from './renderer.js'
import type {
  Dimension, GraphActivity, GraphCamera, GraphEffects, GraphHandle, GraphOptions,
  GraphNode, GraphStats, GraphUpdate, LayoutName, Position,
} from './types.js'

const anomalyGroup = (node: GraphNode | undefined) =>
  typeof node?.anomaly === 'object' ? node.anomaly.clusterId : undefined

const spatialRoleChanged = (before: GraphNode | undefined, after: GraphNode | undefined) =>
  Boolean(before?.anomaly) !== Boolean(after?.anomaly) || before?.spatialRole !== after?.spatialRole ||
  anomalyGroup(before) !== anomalyGroup(after)

const hasLayoutRole = (node: GraphNode | undefined) => Boolean(node?.anomaly || node?.spatialRole === 'core')

const defaultLayout = (dimension: Dimension) => dimension === '3d' ? 'spherical' : 'clustered'
const initialCamera: GraphCamera = { target: [0, 0, 0], distance: 125, azimuth: 0.16, elevation: 0.22 }
const budget = (value: number | undefined, fallback: number) =>
  Number.isFinite(value) ? Math.max(0, Math.floor(value!)) : fallback

interface ActivityEntry {
  activity: GraphActivity
  started: number
  duration: number
}

export class GrapheneCore implements GraphHandle {
  private host: HTMLElement
  private options: GraphOptions
  private model: GraphModel
  private view: GraphView = { nodes: [], edges: [] }
  private displayView: GraphView = this.view
  private visibleSelection = new Set<string>()
  private highlight: ReturnType<typeof traceRelationships> | undefined
  private anomalyPulse = false
  private dimension: Dimension
  private layoutOverride: LayoutName | undefined
  private renderer: GraphRenderer
  private input: GraphInteraction
  private observer: ResizeObserver
  private motion = window.matchMedia('(prefers-reduced-motion: reduce)')
  private width = 1
  private height = 1
  private collapsed = new Set<string>()
  private selected = new Set<string>()
  private selectedEdge: string | null = null
  private hovered: string | null = null
  private indices = new Map<string, number>()
  private locations = new Map<string, Position>()
  private pins = { '2d': new Map<string, Position>(), '3d': new Map<string, Position>() }
  private collapsing = new Map<string, Position>()
  private collapseUntil = 0
  private ready = new Set<string>()
  private knownLayout = new Set<string>()
  private warmExcluded = new Set<string>()
  private positions: Float32Array<ArrayBufferLike> = new Float32Array()
  private destination: Float32Array<ArrayBufferLike> = new Float32Array()
  private settling = false
  private layoutSeeded = true
  private renderedEdge: string | null = null
  private worker: Worker | null = null
  private generation = 0
  private raf = 0
  private timer = 0
  private lastFrame = 0
  private lastStats = 0
  private reportedBackend: GraphStats['backend'] | null = null
  private reportedPending: boolean | null = null
  private quality = 1
  private wantFit = true
  private requestedFit = false
  private fittedDistance = 0
  private zoomRatio = 0
  private pendingFocus: string | null = null
  private focusRegion: string | null = null
  private disposed = false
  private loading = new Map<string, AbortController>()
  private activities = new Map<string, ActivityEntry>()
  private activityPausedAt: number | null = null
  private following: string | null = null
  private activityFrame: Array<RenderFrame['activity'][number]> = []
  private activeEffects: GraphEffects = {}
  private stats: GraphStats = {
    backend: 'canvas', visibleNodes: 0, visibleEdges: 0, drawCalls: 0,
    frameMs: 0, gpuMs: null, layoutMs: 0, layoutPending: false,
  }

  constructor(host: HTMLElement, options: GraphOptions) {
    this.host = host
    this.options = options
    this.dimension = options.dimension ?? '3d'
    this.layoutOverride = options.layout
    this.model = new GraphModel(options.nodes, options.edges)
    this.collapsed = new Set(options.initialCollapsed)
    if (options.selectedNodeId != null && this.model.nodeById.has(options.selectedNodeId)) {
      this.selected.add(options.selectedNodeId)
      this.exposeSelection()
    }

    this.renderer = new GraphRenderer(host, this.invalidate)
    this.input = new GraphInteraction(host, {
      invalidate: this.invalidate,
      interactions: () => this.options.interactions,
      pick: (x, y) => this.layoutSeeded ? this.renderer.pick(x, y) : null,
      hover: id => {
        if (this.hovered === id) return
        this.hovered = id
        this.host.style.cursor = id ? 'pointer' : ''
        this.invalidate()
      },
      select: this.handleSelection,
      activate: hit => {
        if (hit?.kind === 'node') {
          this.focus(hit.id)
          const node = this.model.nodeById.get(hit.id)
          if (node?.hasChildren || this.model.children.get(hit.id)?.length) this.toggle(hit.id)
        }
      },
      drag: this.drag,
      fit: () => this.fit(),
      navigate: this.navigate,
    })
    this.observer = new ResizeObserver(this.resize)
    this.observer.observe(host)
    this.motion.addEventListener('change', this.configureEffects)
    this.configureEffects()
    this.resize()
    this.rebuild()
  }

  configure(options: GraphOptions) {
    if (this.disposed) return
    const before = this.options
    const replace = options.nodes !== before.nodes || options.edges !== before.edges
    const nextDimension = options.dimension ?? '3d'
    let reseed = false
    let relayout = before.nodeBudget !== options.nodeBudget || before.edgeBudget !== options.edgeBudget
    if (replace) {
      const model = new GraphModel(options.nodes, options.edges)
      for (const controller of this.loading.values()) controller.abort()
      this.loading.clear()
      for (const id of this.locations.keys()) {
        if (spatialRoleChanged(this.model.nodeById.get(id), model.nodeById.get(id))) this.invalidateRolePosition(id)
      }
      for (const node of this.view.nodes) {
        if (spatialRoleChanged(node, model.nodeById.get(node.id))) this.invalidateRolePosition(node.id)
      }
      this.model = model
      this.removeStaleState()
      relayout = true
    }
    this.options = options
    if (before.onLabelPlacements !== options.onLabelPlacements || before.onZoomRatioChange !== options.onZoomRatioChange) {
      this.zoomRatio = 0
      this.invalidate()
    }
    if (before.appearance?.layoutGroupBy !== options.appearance?.layoutGroupBy) {
      relayout = true
      reseed = true
    }
    if (options.dimension !== before.dimension && this.dimension !== nextDimension) {
      this.storePositions()
      this.dimension = nextDimension
      this.input.configure(this.dimension, this.width, this.height, Boolean(this.activeEffects.transitions))
      relayout = true
      reseed = true
    }
    if (options.layout !== before.layout) {
      this.layoutOverride = options.layout
      relayout = true
      reseed = true
    }
    if (options.selectedNodeId !== before.selectedNodeId || (replace && !this.selected.size && options.selectedNodeId != null)) {
      this.selected = new Set(options.selectedNodeId != null && this.model.nodeById.has(options.selectedNodeId) ? [options.selectedNodeId] : [])
      const opened = this.exposeSelection()
      relayout ||= opened || this.requiresPriority()
      this.invalidate()
    }
    if (before.effects !== options.effects) this.configureEffects()
    if (before.theme !== options.theme) this.invalidate()
    const filtersChanged = before.filters?.node !== options.filters?.node ||
      before.filters?.edge !== options.filters?.edge ||
      before.filters?.showAttributeNodes !== options.filters?.showAttributeNodes
    if (relayout || filtersChanged) this.rebuild(reseed, filtersChanged && !relayout)
    else {
      const styleBefore = before.appearance
      const styleAfter = options.appearance
      if (styleBefore?.colorBy !== styleAfter?.colorBy || styleBefore?.sizeBy !== styleAfter?.sizeBy ||
          styleBefore?.groupBy !== styleAfter?.groupBy || styleBefore?.anomaly !== styleAfter?.anomaly ||
          styleBefore?.farOpacity !== styleAfter?.farOpacity) this.updateDisplayView()
      if (before.highlightDepth !== options.highlightDepth || options.selectedNodeId !== before.selectedNodeId) this.updateHighlights()
    }
  }

  private updateDisplayView() {
    const { colorBy, sizeBy, groupBy, anomaly } = this.options.appearance ?? {}
    const nodes = colorBy || sizeBy || groupBy
      ? this.view.nodes.map(node => {
        const color = colorBy?.(node) ?? node.color
        const size = sizeBy?.(node, this.model.adjacency.get(node.id)?.length ?? 0) ?? node.size
        const groupId = groupBy?.(node) ?? node.groupId
        return color === node.color && size === node.size && groupId === node.groupId ? node : { ...node, color, size, groupId }
      })
      : this.view.nodes
    this.displayView = nodes === this.view.nodes ? this.view : { nodes, edges: this.view.edges }
    this.anomalyPulse = nodes.some(node => node.anomaly && (
      (typeof node.anomaly === 'object' ? node.anomaly.pulse : undefined) ?? anomaly?.pulse ?? false))
    this.invalidate()
  }

  private updateHighlights() {
    this.visibleSelection = new Set([...this.selected].filter(id => this.indices.has(id)))
    const depth = budget(this.options.highlightDepth, 1)
    this.highlight = depth > 1 && this.visibleSelection.size
      ? traceRelationships(this.view, this.visibleSelection, depth) : undefined
    this.invalidate()
  }

  private matchesFilter(id: string) {
    const node = this.model.nodeById.get(id)
    const filters = this.options.filters
    return Boolean(node && !(filters?.showAttributeNodes === false && node.attribute) && (!filters?.node || filters.node(node)))
  }

  private invalidateRolePosition(id: string) {
    this.warmExcluded.add(id)
    for (const pins of Object.values(this.pins)) pins.delete(id)
  }

  private configureEffects = () => {
    const effects = { activity: true, transitions: true, groupLabels: true, ...this.options.effects }
    this.activeEffects = this.motion.matches
      ? { ...effects, drift: false, breathing: false, idleRotation: false, particles: false, trails: false, transitions: false }
      : effects
    this.invalidate()
  }

  private resize = () => {
    this.width = Math.max(1, this.host.clientWidth)
    this.height = Math.max(1, this.host.clientHeight)
    this.input.configure(this.dimension, this.width, this.height)
    this.invalidate()
  }

  private removeStaleState() {
    for (const set of [this.collapsed, this.selected, this.ready, this.knownLayout, this.warmExcluded]) {
      for (const id of set) if (!this.model.nodeById.has(id)) set.delete(id)
    }
    for (const map of [this.locations, ...Object.values(this.pins)]) {
      for (const id of map.keys()) if (!this.model.nodeById.has(id)) map.delete(id)
    }
    for (const [id, controller] of this.loading) {
      if (this.model.nodeById.has(id)) continue
      controller.abort()
      this.loading.delete(id)
    }
    if (this.focusRegion && !this.model.nodeById.has(this.focusRegion)) this.focusRegion = null
    if (this.pendingFocus && !this.model.nodeById.has(this.pendingFocus)) this.pendingFocus = null
    if (this.selectedEdge && !this.model.edgesById.has(this.selectedEdge) &&
        !this.view.edges.some(edge => edge.id === this.selectedEdge && edge.members.some(id => this.model.edgesById.has(id)))) {
      this.selectedEdge = null
    }
  }

  private storePositions() {
    for (const [id, index] of this.indices) {
      if (!this.model.nodeById.has(id) || !this.ready.has(id)) continue
      this.locations.set(id, this.collapsing.get(id) ?? this.positionAt(index))
    }
  }

  private positionAt(index: number): Position {
    return [this.positions[index * 3], this.positions[index * 3 + 1], this.positions[index * 3 + 2]]
  }

  private expandAncestors(id: string) {
    let changed = false
    let parent = this.model.nodeById.get(id)?.parentId
    while (parent != null) {
      changed = this.collapsed.delete(parent) || changed
      parent = this.model.nodeById.get(parent)?.parentId
    }
    return changed
  }

  private exposeSelection() {
    let changed = false
    for (const id of this.selected) changed = this.expandAncestors(id) || changed
    return changed
  }

  private requiresPriority() {
    for (const id of this.selected) if (!this.indices.has(id) && this.matchesFilter(id)) return true
    return this.model.nodeById.size > this.view.nodes.length && this.view.nodes.length >= budget(this.options.nodeBudget, 6000)
  }

  private rebuild(reseed = false, viewOnly = false) {
    if (this.disposed) return
    const canReuse = viewOnly && !this.stats.layoutPending && !this.collapseUntil
    if (!viewOnly) this.knownLayout.clear()
    const previousDestination = this.destination
    const generation = ++this.generation
    this.worker?.terminate()
    this.worker = null
    this.storePositions()
    this.collapsing.clear()
    this.collapseUntil = 0
    const prioritised = new Set(this.selected)
    if (this.focusRegion) prioritised.add(this.focusRegion)
    const aggregate = this.view.edges.find(edge => edge.id === this.selectedEdge)
    const selectedEdge = aggregate ?? (this.selectedEdge != null ? this.model.edgesById.get(this.selectedEdge) : undefined)
    if (selectedEdge) {
      prioritised.add(selectedEdge.source)
      prioritised.add(selectedEdge.target)
    }

    const previousIndices = this.indices
    this.view = this.model.visible(this.collapsed, prioritised,
      budget(this.options.nodeBudget, 6000), budget(this.options.edgeBudget, 18000), aggregate?.members[0] ?? this.selectedEdge, this.options.filters)
    this.indices = new Map(this.view.nodes.map((node, index) => [node.id, index]))
    this.positions = new Float32Array(this.view.nodes.length * 3)
    this.destination = new Float32Array(this.positions.length)
    this.settling = false
    const born = new Uint8Array(this.view.nodes.length)
    let seeded = false
    this.layoutSeeded = this.view.nodes.length === 0
    this.updateRenderedEdge()
    this.updateDisplayView()
    this.updateHighlights()
    this.lastStats = -Infinity
    const reuse = canReuse && this.view.nodes.every(node => this.knownLayout.has(node.id))
    this.stats.layoutPending = this.view.nodes.length > 0
    if (!reuse) this.stats.layoutMs = 0

    const origins = new Map<string, Position | undefined>()
    const ancestorOrigin = (id: string | undefined) => {
      const trail: string[] = []
      let parent = id
      while (parent !== undefined && !origins.has(parent) && !previousIndices.has(parent)) {
        trail.push(parent)
        parent = this.model.nodeById.get(parent)?.parentId
      }
      const location = parent === undefined ? undefined : origins.get(parent) ?? this.locations.get(parent)
      for (const descendant of trail) origins.set(descendant, location)
      return location
    }
    for (let index = 0; index < this.view.nodes.length; index++) {
      const node = this.view.nodes[index]
      const location = previousIndices.has(node.id)
        ? this.locations.get(node.id) : ancestorOrigin(node.parentId) ?? this.locations.get(node.id)
      if (location) {
        this.positions.set(location, index * 3)
        born[index] = 1
        seeded = true
      }
    }
    this.destination.set(this.positions)
    if (reuse) {
      // A hidden node keeps its settled target even if the filter interrupted its tween.
      for (const [id, prior] of previousIndices) {
        if (this.indices.has(id)) continue
        const offset = prior * 3
        this.locations.set(id, [previousDestination[offset], previousDestination[offset + 1], previousDestination[offset + 2]])
      }
      this.layoutSeeded = true
      this.stats.layoutPending = false
      for (const [id, index] of this.indices) {
        const prior = previousIndices.get(id)
        if (prior === undefined) {
          const cached = this.locations.get(id)
          if (cached) {
            this.positions.set(cached, index * 3)
            this.destination.set(cached, index * 3)
          }
        } else {
          this.destination.set(previousDestination.subarray(prior * 3, prior * 3 + 3), index * 3)
        }
      }
      this.settling = this.positions.some((value, index) => value !== this.destination[index])
      this.invalidate()
      return
    }
    this.invalidate()
    if (!this.view.nodes.length) return

    const started = performance.now()
    const layoutName = this.layoutOverride ?? defaultLayout(this.dimension)
    const groupBy = this.options.appearance?.layoutGroupBy
    const layoutView = groupBy ? {
      ...this.view,
      nodes: this.view.nodes.map(node => {
        const groupId = groupBy(node) ?? node.groupId
        return groupId === node.groupId ? node : { ...node, groupId }
      }),
    } : this.view
    const makeInput = () => {
      const warm = reseed ? undefined : this.locations
      const usable = warm && this.warmExcluded.size ? new Map(warm) : warm
      if (usable && usable !== warm) for (const id of this.warmExcluded) usable.delete(id)
      const pins = this.pins[this.dimension]
      return createLayoutInput(layoutView, this.dimension, layoutName, usable, pins)
    }
    const accept = (positions: Float32Array, done: boolean) => {
      if (this.disposed || generation !== this.generation) return
      for (const [id, position] of this.pins[this.dimension]) {
        const index = this.indices.get(id)
        if (index !== undefined && (layoutName === 'external' || !hasLayoutRole(this.view.nodes[index]))) {
          positions.set(position, index * 3)
        }
      }
      const animate = seeded && Boolean(this.activeEffects.transitions)
      if (animate) {
        for (let index = 0; index < born.length; index++) {
          if (born[index]) continue
          const offset = index * 3
          this.positions.set(positions.subarray(offset, offset + 3), offset)
          born[index] = 1
        }
      } else {
        this.positions.set(positions)
        born.fill(1)
      }
      this.destination = positions
      this.layoutSeeded = true
      this.settling = animate
      for (const node of this.view.nodes) this.ready.add(node.id)
      if (this.wantFit) {
        this.wantFit = false
        this.fitPositions(positions, false)
      }
      if (done && this.requestedFit) {
        this.requestedFit = false
        this.fitPositions(positions, Boolean(this.activeEffects.transitions))
      }
      if (this.pendingFocus) {
        this.focusPosition(this.pendingFocus, positions)
        if (done) this.pendingFocus = null
      }
      if (done) {
        for (const node of this.view.nodes) {
          this.knownLayout.add(node.id)
          this.warmExcluded.delete(node.id)
        }
        this.stats.layoutPending = false
        this.stats.layoutMs = performance.now() - started
        this.worker?.terminate()
        this.worker = null
      }
      this.invalidate()
    }
    const fallback = () => {
      if (this.disposed || this.generation !== generation) return
      this.worker?.terminate()
      this.worker = null
      try {
        accept(computeLayout(makeInput()), true)
      } catch (error) {
        this.stats.layoutPending = false
        this.layoutSeeded = true
        this.options.onError?.(error)
        this.invalidate()
      }
    }
    if (typeof Worker === 'undefined') {
      fallback()
      return
    }
    try {
      this.worker = new LayoutWorker()
      this.worker.onmessage = (event: MessageEvent<{ positions: Float32Array; done: boolean }>) =>
        accept(event.data.positions, event.data.done)
      this.worker.onerror = event => {
        event.preventDefault()
        fallback()
      }
      this.worker.onmessageerror = fallback
      const input = makeInput()
      this.worker.postMessage(input, layoutTransfers(input))
    } catch {
      fallback()
    }
  }

  private invalidate = () => {
    if (this.disposed || this.raf) return
    window.clearTimeout(this.timer)
    this.timer = 0
    this.raf = requestAnimationFrame(this.render)
  }

  private render = (now: number) => {
    this.raf = 0
    if (this.disposed) return
    if (!this.layoutSeeded) {
      this.reportStats(now)
      return
    }
    const started = performance.now()
    const previousFrame = this.lastFrame || now
    const elapsed = this.lastFrame ? Math.max(1, Math.min(80, now - this.lastFrame)) : 16.7
    this.lastFrame = now
    if (this.settling) {
      let remaining = 0
      const fraction = this.activeEffects.transitions ? 1 - Math.exp(-elapsed / 70) : 1
      for (let index = 0; index < this.positions.length; index++) {
        const difference = this.destination[index] - this.positions[index]
        this.positions[index] += difference * fraction
        remaining = Math.max(remaining, Math.abs(difference))
      }
      this.settling = remaining > 0.02
      if (!this.settling) this.positions.set(this.destination)
    }

    if (this.collapseUntil && now >= this.collapseUntil) {
      this.rebuild()
      if (!this.layoutSeeded) return
    }
    this.prepareActivity(now, elapsed, previousFrame)
    const effects = this.activeEffects
    this.input.step(elapsed, Boolean(effects.idleRotation && !this.following), Boolean(effects.transitions))
    const rendering = this.renderer.render({
      view: this.displayView, positions: this.positions, camera: this.input.camera, dimension: this.dimension,
      theme: this.options.theme ?? 'dark', effects, time: now, selected: this.visibleSelection,
      appearance: this.options.appearance, reducedMotion: this.motion.matches,
      onLabelPlacements: this.options.onLabelPlacements,
      highlightedNodes: this.highlight?.nodes, highlightedEdges: this.highlight?.edges,
      selectedEdge: this.renderedEdge,
      hovered: this.hovered, activity: this.activityFrame, width: this.width, height: this.height, quality: this.quality,
    })
    const frameMs = performance.now() - started
    this.quality = Math.max(0.35, Math.min(1, this.quality + (frameMs > 17 ? -0.09 : frameMs < 11 ? 0.025 : 0)))
    this.stats = { ...this.stats, ...rendering, frameMs }
    if (this.options.onZoomRatioChange && this.fittedDistance && !this.requestedFit) {
      const ratio = this.input.cameraDistance / this.fittedDistance
      if (ratio !== this.zoomRatio) {
        this.zoomRatio = ratio
        this.options.onZoomRatioChange(ratio)
      }
    }
    this.reportStats(now)
    if (this.disposed || this.raf) return
    if (this.input.moving || this.settling || this.collapseUntil) {
      this.invalidate()
    } else if (effects.drift || effects.breathing || effects.particles || (effects.idleRotation && this.dimension === '3d') || this.activities.size || (this.anomalyPulse && !this.motion.matches)) {
      const fps = Math.max(1, Math.min(60, this.options.ambientFps ?? 24))
      this.timer = window.setTimeout(this.invalidate, Math.max(0, 1000 / fps - frameMs))
    }
  }

  private reportStats(now: number) {
    if (now - this.lastStats <= 200 && this.stats.layoutPending === this.reportedPending && this.stats.backend === this.reportedBackend) return
    this.reportedPending = this.stats.layoutPending
    this.reportedBackend = this.stats.backend
    this.lastStats = now
    this.options.onStats?.(this.getStats())
  }

  private updateRenderedEdge() {
    const id = this.selectedEdge
    this.renderedEdge = id == null ? null : this.view.edges.find(edge =>
      edge.id === id || edge.members.includes(id))?.id ?? null
  }

  private prepareActivity(now: number, delta: number, previousFrame: number) {
    const orbiting = this.input.orbiting
    const activityTime = this.activityPausedAt ?? (orbiting ? previousFrame : now)
    const resuming = !orbiting && this.activityPausedAt !== null
    this.activityPausedAt = orbiting ? activityTime : null
    this.activityFrame.length = 0
    for (const [id, entry] of this.activities) {
      const { activity, started, duration } = entry
      const progress = Math.max(0, (activityTime - started) / duration)
      if (resuming) entry.started += Math.max(0, now - Math.max(activityTime, started))
      if (progress >= 1) {
        this.activities.delete(id)
        if (this.following === id) this.following = null
        continue
      }
      if (!this.activeEffects.activity && this.following !== id && !this.activeEffects.heatmap && !this.activeEffects.highlights && !this.activeEffects.trails) continue
      const edge = activity.edgeId ? this.model.edgesById.get(activity.edgeId) : undefined
      const source = edge?.source ?? activity.nodeId
      const filters = this.options.filters
      if (filters && ((edge && filters.edge && !filters.edge(edge)) ||
          (source != null && !this.matchesFilter(source)) || (edge && !this.matchesFilter(edge.target)))) continue
      const from = this.activityEndpoint(source)
      const to = edge ? this.activityEndpoint(edge.target) : from
      if (!from || !to) continue
      const interpolate = (t: number): Position => [
        from[0] + (to[0] - from[0]) * t,
        from[1] + (to[1] - from[1]) * t,
        from[2] + (to[2] - from[2]) * t,
      ]
      const position = interpolate(this.motion.matches ? 1 : progress)
      const trail = this.activeEffects.trails && edge
        ? Array.from({ length: 8 }, (_, index) => interpolate(Math.max(0, progress - (7 - index) * 0.025)))
        : undefined
      this.activityFrame.push({ activity, progress, position, trail })
      if (id === this.following && !this.input.pressing) this.input.follow(position, delta, this.motion.matches)
    }
  }

  private activityEndpoint(id: string | undefined): Position | undefined {
    let endpoint = id
    while (endpoint != null) {
      const index = this.indices.get(endpoint)
      if (index !== undefined) return this.positionAt(index)
      endpoint = this.model.nodeById.get(endpoint)?.parentId
    }
    return undefined
  }

  private handleSelection = (hit: Pick, append: boolean) => {
    if (hit?.kind === 'edge') {
      this.selectEdge(append && this.selectedEdge === hit.id ? null : hit.id)
      return
    }
    if (hit?.kind === 'node' && append) {
      const selection = new Set(this.selected)
      if (!selection.delete(hit.id)) selection.add(hit.id)
      this.select([...selection])
      return
    }
    this.select(hit?.id ?? null)
    if (!hit) this.selectEdge(null)
  }

  private drag = (id: string, delta: Vector3) => {
    const index = this.indices.get(id)
    if (index === undefined || (this.layoutOverride !== 'external' && hasLayoutRole(this.view.nodes[index]))) return
    const offset = index * 3
    const position: Position = [
      this.positions[offset] + delta.x, this.positions[offset + 1] + delta.y,
      this.dimension === '2d' ? 0 : this.positions[offset + 2] + delta.z,
    ]
    this.pins[this.dimension].set(id, position)
    this.positions.set(position, offset)
    this.destination.set(position, offset)
    this.invalidate()
  }

  private navigate = (direction: 'parent' | 'child') => {
    const id = this.selected.values().next().value ?? this.focusRegion
    if (!id) return
    const next = direction === 'parent' ? this.model.nodeById.get(id)?.parentId : this.model.children.get(id)?.[0]
    if (next) {
      this.select(next)
      this.focus(next)
    }
  }

  private fitPositions(positions: Float32Array, animated: boolean) {
    if (!positions.length) return
    let minX = Infinity, minY = Infinity, minZ = Infinity
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity
    for (let offset = 0; offset < positions.length; offset += 3) {
      minX = Math.min(minX, positions[offset])
      minY = Math.min(minY, positions[offset + 1])
      minZ = Math.min(minZ, positions[offset + 2])
      maxX = Math.max(maxX, positions[offset])
      maxY = Math.max(maxY, positions[offset + 1])
      maxZ = Math.max(maxZ, positions[offset + 2])
    }
    const core = this.dimension === '3d' && (this.layoutOverride ?? defaultLayout(this.dimension)) === 'spherical'
      ? this.view.nodes.findIndex(node => node.spatialRole === 'core' && !node.anomaly) : -1
    const target: Position = core < 0 ? [(minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2]
      : [positions[core * 3], positions[core * 3 + 1], positions[core * 3 + 2]]
    const tangent = Math.tan(this.input.perspective.fov * Math.PI / 360)
    const aspect = this.width / this.height
    let radius = 0
    if (this.dimension === '3d') {
      for (let index = 0; index < positions.length; index += 3) {
        radius = Math.max(radius, Math.hypot(positions[index] - target[0],
          positions[index + 1] - target[1], positions[index + 2] - target[2]))
      }
    }
    const distance = this.dimension === '2d'
      ? Math.max((maxX - minX) / Math.max(0.1, aspect), maxY - minY) * 0.61 / tangent
      : radius * 1.14 / Math.sin(Math.atan(tangent * Math.min(aspect, 1)))
    this.fittedDistance = Math.min(50000, Math.max(10, distance))
    this.input.setState({ target, distance: this.fittedDistance }, animated)
  }

  private focusPosition(id: string, positions = this.positions) {
    const index = this.indices.get(id)
    if (index === undefined) return
    const start = index * 3
    const target: Position = [positions[start], positions[start + 1], positions[start + 2]]
    const children = this.model.children.get(id)?.length ?? 0
    const distance = Math.max(11, Math.min(this.input.state.distance, 14 + Math.sqrt(children) * 8))
    this.input.setState({ target, distance }, Boolean(this.activeEffects.transitions))
  }

  focus(id: string) {
    if (this.disposed || !this.matchesFilter(id)) return
    this.following = null
    this.requestedFit = false
    this.focusRegion = id
    const opened = this.expandAncestors(id)
    if (opened || !this.indices.has(id) || this.requiresPriority()) {
      this.pendingFocus = id
      this.rebuild()
    } else {
      this.focusPosition(id)
      if (this.stats.layoutPending) this.pendingFocus = id
    }
  }

  fit() {
    if (this.disposed) return
    this.following = null
    this.pendingFocus = null
    this.requestedFit = this.stats.layoutPending
    if (!this.layoutSeeded) return
    this.fitPositions(this.settling ? this.destination : this.positions, Boolean(this.activeEffects.transitions))
  }

  select(ids: string | readonly string[] | null) {
    if (this.disposed) return
    const list = ids == null ? [] : typeof ids === 'string' ? [ids] : ids
    this.selected = new Set(list.filter(id => this.model.nodeById.has(id)))
    const selection = [...this.selected]
    const changed = this.exposeSelection()
    if (changed || this.requiresPriority()) this.rebuild()
    else this.updateHighlights()
    this.options.onNodeSelect?.(this.model.nodeById.get(selection.at(-1) ?? '') ?? null, selection)
    this.invalidate()
  }

  selectEdge(id: string | null) {
    if (this.disposed) return
    const visible = this.view.edges.find(edge => edge.id === id)
    const original = id ? this.model.edgesById.get(id) : undefined
    const edge = original ?? visible
    this.selectedEdge = edge?.id ?? null
    this.updateRenderedEdge()
    if (edge && !visible && (!this.options.filters?.edge || this.options.filters.edge(edge))) {
      this.expandAncestors(edge.source)
      this.expandAncestors(edge.target)
      this.rebuild()
    }
    this.options.onEdgeSelect?.(edge ?? null, visible?.members ?? (original ? [original.id] : []))
    this.invalidate()
  }

  async expand(id: string) {
    if (this.disposed || this.loading.has(id)) return
    const node = this.model.nodeById.get(id)
    if (!node) return
    const wasCollapsed = this.collapsed.delete(id)
    const needsChildren = node.hasChildren && !this.model.children.get(id)?.length
    if (!wasCollapsed && !needsChildren) return
    this.focusRegion = id
    if (wasCollapsed) this.rebuild()
    if (!this.options.onNodeExpand) return
    const controller = new AbortController()
    this.loading.set(id, controller)
    try {
      const update = await this.options.onNodeExpand(node, controller.signal)
      if (update && !controller.signal.aborted && !this.disposed) this.update(update)
    } catch (error) {
      if (!controller.signal.aborted) this.options.onError?.(error)
    } finally {
      if (this.loading.get(id) === controller) this.loading.delete(id)
    }
  }

  collapse(id: string) {
    if (this.disposed || this.collapsed.has(id)) return
    const node = this.model.nodeById.get(id)
    if (!node || (!node.hasChildren && !this.model.children.get(id)?.length)) return
    this.loading.get(id)?.abort()
    this.loading.delete(id)
    this.collapsed.add(id)
    this.focusRegion = id
    if (this.activeEffects.transitions && !this.stats.layoutPending && this.indices.has(id)) this.animateCollapse(id)
    else this.rebuild()
    this.options.onNodeCollapse?.(node)
  }

  private animateCollapse(id: string) {
    const target = this.positionAt(this.indices.get(id)!)
    const inside = new Map([[id, true]])
    // The view is bounded while the indexed hierarchy can contain millions of descendants.
    for (const node of this.view.nodes) {
      if (inside.has(node.id)) continue
      let current: string | undefined = node.id
      const trail: string[] = []
      while (current !== undefined && !inside.has(current)) {
        trail.push(current)
        current = this.model.nodeById.get(current)?.parentId
      }
      const belongs = current !== undefined && inside.get(current) === true
      for (const descendant of trail) inside.set(descendant, belongs)
    }
    for (const [descendant, belongs] of inside) {
      if (!belongs) continue
      const index = this.indices.get(descendant)
      if (index === undefined || descendant === id) continue
      if (!this.collapsing.has(descendant)) this.collapsing.set(descendant, this.positionAt(index))
      this.destination.set(target, index * 3)
    }
    if (!this.collapsing.size) {
      this.rebuild()
      return
    }
    this.settling = true
    this.collapseUntil = performance.now() + 160
    this.invalidate()
  }

  toggle(id: string) {
    const node = this.model.nodeById.get(id)
    if (this.collapsed.has(id) || (node?.hasChildren && !this.model.children.get(id)?.length && !this.loading.has(id))) {
      void this.expand(id)
    } else {
      this.collapse(id)
    }
  }

  setDimension(dimension: Dimension) {
    if (this.disposed || this.dimension === dimension) return
    this.dimension = dimension
    this.input.configure(dimension, this.width, this.height, Boolean(this.activeEffects.transitions))
    this.rebuild(true)
  }

  setLayout(layout: LayoutName) {
    if (this.disposed || this.layoutOverride === layout) return
    this.layoutOverride = layout
    this.rebuild(true)
  }

  getCamera() {
    return this.input.state
  }

  setCamera(camera: Partial<GraphCamera>, animated = true) {
    if (this.disposed) return
    this.following = null
    this.pendingFocus = null
    this.requestedFit = false
    this.input.setState(camera, animated && Boolean(this.activeEffects.transitions))
  }

  update(update: GraphUpdate) {
    if (this.disposed) return
    const previous = new Map<string, GraphNode | undefined>()
    const pending = Array.from(update.upsertNodes ?? [])
    while (pending.length) {
      const node = pending.pop()!
      if (previous.has(node.id)) continue
      previous.set(node.id, this.model.nodeById.get(node.id))
      for (const child of node.children ?? []) pending.push(child)
    }
    this.model.update(update)
    for (const [id, node] of previous) {
      if (spatialRoleChanged(node, this.model.nodeById.get(id))) this.invalidateRolePosition(id)
    }
    this.removeStaleState()
    const controlled = this.options.selectedNodeId
    if (controlled != null && this.model.nodeById.has(controlled) && !this.selected.size) {
      this.selected.add(controlled)
      this.exposeSelection()
    }
    this.rebuild()
  }

  addActivity(activity: GraphActivity) {
    if (this.disposed) return
    if (this.activities.size >= 512 && !this.activities.has(activity.id)) {
      const oldest = this.activities.keys().next().value
      if (oldest !== undefined) {
        this.activities.delete(oldest)
        if (this.following === oldest) this.following = null
      }
    }
    this.activities.set(activity.id, {
      activity, started: performance.now(),
      duration: Number.isFinite(activity.duration) ? Math.max(100, activity.duration!) : 2200,
    })
    this.invalidate()
  }

  followActivity(id: string | null) {
    if (this.disposed) return
    this.following = id && this.activities.has(id) ? id : null
    this.invalidate()
  }

  refreshLabels() {
    this.invalidate()
  }

  getStats() {
    return { ...this.stats }
  }

  reset() {
    if (this.disposed) return
    for (const controller of this.loading.values()) controller.abort()
    this.loading.clear()
    this.activities.clear()
    this.following = null
    this.collapsed = new Set(this.options.initialCollapsed)
    this.selected.clear()
    this.selectedEdge = null
    this.pendingFocus = null
    this.focusRegion = null
    for (const pins of Object.values(this.pins)) pins.clear()
    this.locations.clear()
    this.ready.clear()
    this.knownLayout.clear()
    this.warmExcluded.clear()
    this.requestedFit = false
    this.wantFit = true
    this.input.setState(initialCamera, false)
    this.rebuild(true)
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    this.worker?.terminate()
    this.worker = null
    this.observer.disconnect()
    this.motion.removeEventListener('change', this.configureEffects)
    window.clearTimeout(this.timer)
    cancelAnimationFrame(this.raf)
    for (const controller of this.loading.values()) controller.abort()
    this.loading.clear()
    this.activities.clear()
    this.input.dispose()
    this.renderer.dispose()
    this.host.style.cursor = ''
    this.locations.clear()
    for (const pins of Object.values(this.pins)) pins.clear()
    this.ready.clear()
    this.knownLayout.clear()
    this.warmExcluded.clear()
    this.indices.clear()
    this.collapsing.clear()
    this.view = { nodes: [], edges: [] }
    this.displayView = this.view
    this.visibleSelection.clear()
    this.highlight = undefined
    this.positions = new Float32Array()
    this.destination = new Float32Array()
    this.model = new GraphModel([])
    this.options = { nodes: [] }
  }
}
