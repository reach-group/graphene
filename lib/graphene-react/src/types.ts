export type Dimension = '2d' | '3d'
export type LayoutName = 'spherical' | 'clustered' | 'force' | 'hierarchical' | 'radial' | 'external'
export type Position = readonly [number, number, number]
export type Theme = 'dark' | 'light' | {
  background: string
  text: string
  edge: string
  selection: string
  palette: readonly string[]
}

export interface GraphAnomalyStyle {
  color?: string
  /** World-space node radius. */
  size?: number
  outline?: string | false
  pulse?: boolean
  /** Related anomalies can share an explicit external cluster. */
  clusterId?: string
}

export interface GraphNode {
  id: string
  label?: string
  /** CSS pixels reserved before the canvas label for custom content. */
  labelLeadingSpace?: number
  type?: string
  parentId?: string
  groupId?: string
  color?: string
  weight?: number
  size?: number
  children?: GraphNode[]
  metadata?: Record<string, unknown>
  hasChildren?: boolean
  position?: Position
  spatialRole?: 'core'
  anomaly?: boolean | GraphAnomalyStyle
  attribute?: boolean
}

export interface GraphEdge {
  id: string
  source: string
  target: string
  type?: string
  directed?: boolean
  bidirectional?: boolean
  weight?: number
  confidence?: number
  color?: string
  width?: number
  dashed?: boolean
  metadata?: Record<string, unknown>
}

export interface GraphUpdate {
  upsertNodes?: readonly GraphNode[]
  upsertEdges?: readonly GraphEdge[]
  removeNodeIds?: readonly string[]
  removeEdgeIds?: readonly string[]
}

export interface GraphEffects {
  drift?: boolean
  breathing?: boolean
  idleRotation?: boolean
  particles?: boolean
  activity?: boolean
  trails?: boolean
  heatmap?: boolean
  highlights?: boolean
  spokes?: boolean
  groupLabels?: boolean
  transitions?: boolean
}

export interface GraphActivity {
  id: string
  edgeId?: string
  nodeId?: string
  color?: string
  duration?: number
}

export interface GraphCamera {
  target: Position
  distance: number
  azimuth: number
  elevation: number
}

export interface GraphStats {
  backend: 'webgl' | 'canvas'
  visibleNodes: number
  visibleEdges: number
  drawCalls: number
  frameMs: number
  gpuMs: number | null
  layoutMs: number
  layoutPending: boolean
}

export interface GraphAppearance {
  colorBy?: (node: GraphNode) => string | undefined
  sizeBy?: (node: GraphNode, connectivity: number) => number | undefined
  groupBy?: (node: GraphNode) => string | undefined
  /** Optional placement groups. Changing this callback recomputes the layout. */
  layoutGroupBy?: (node: GraphNode) => string | undefined
  anomaly?: Omit<GraphAnomalyStyle, 'clusterId'>
  /** Minimum opacity for ordinary nodes at the back of a 3D constellation. */
  farOpacity?: number
}

export interface GraphFilters {
  node?: (node: GraphNode) => boolean
  edge?: (edge: GraphEdge) => boolean
  showAttributeNodes?: boolean
}

export interface GraphLabelPlacement {
  id: string
  x: number
  y: number
  opacity: number
}

export interface GraphInteractions {
  keyboard?: boolean
  pan?: boolean
  orbit?: boolean
  zoom?: boolean
  dragNodes?: boolean
  selection?: boolean
  activation?: boolean
}

export interface GraphOptions {
  nodes: readonly GraphNode[]
  edges?: readonly GraphEdge[]
  dimension?: Dimension
  layout?: LayoutName
  theme?: Theme
  effects?: GraphEffects
  interactions?: GraphInteractions
  appearance?: GraphAppearance
  filters?: GraphFilters
  /** Positive maximum number of relationship hops to highlight. Defaults to one. */
  highlightDepth?: number
  nodeBudget?: number
  edgeBudget?: number
  ambientFps?: number
  initialCollapsed?: readonly string[]
  selectedNodeId?: string | null
  onNodeSelect?: (node: GraphNode | null, selection: readonly string[]) => void
  onEdgeSelect?: (edge: GraphEdge | null, edgeIds: readonly string[]) => void
  onNodeExpand?: (node: GraphNode, signal: AbortSignal) => void | GraphUpdate | Promise<void | GraphUpdate>
  onNodeCollapse?: (node: GraphNode) => void
  onError?: (error: unknown) => void
  onStats?: (stats: GraphStats) => void
  /** The rendered camera distance relative to the most recent fit. */
  onZoomRatioChange?: (ratio: number) => void
  /** Label positions in CSS pixels relative to the graph host. */
  onLabelPlacements?: (labels: readonly GraphLabelPlacement[]) => void
}

export interface GraphHandle {
  focus(id: string): void
  fit(): void
  select(ids: string | readonly string[] | null): void
  selectEdge(id: string | null): void
  expand(id: string): Promise<void>
  collapse(id: string): void
  toggle(id: string): void
  setDimension(dimension: Dimension): void
  setLayout(layout: LayoutName): void
  getCamera(): GraphCamera
  setCamera(camera: Partial<GraphCamera>, animated?: boolean): void
  update(update: GraphUpdate): void
  addActivity(activity: GraphActivity): void
  followActivity(id: string | null): void
  getStats(): GraphStats
  reset(): void
  dispose(): void
}

export interface GraphViewportHandle {
  fit(): void
  centre(): void
  zoomBy(factor: number): void
  reveal(id: string): void
}
