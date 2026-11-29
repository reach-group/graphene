import type { GraphEdge, GraphFilters, GraphNode, GraphUpdate } from './types.js'

export interface VisibleEdge extends GraphEdge {
  members: readonly string[]
}

export interface GraphView {
  nodes: GraphNode[]
  edges: VisibleEdge[]
}

interface Containment {
  children: Map<string, string[]>
  order: string[]
  groups: Map<string, string>
  cores: string[]
  anomalies: string[]
}

function normaliseNodes(input: readonly GraphNode[]) {
  const nodes = new Map<string, GraphNode>()
  const pending = input.map(node => ({ node, parent: undefined as string | undefined })).reverse()
  while (pending.length) {
    const { node, parent } = pending.pop()!
    if (nodes.has(node.id)) throw new Error(`Duplicate node or containment cycle at "${node.id}"`)
    if (parent !== undefined && node.parentId !== undefined && node.parentId !== parent) {
      throw new Error(`Conflicting parents for "${node.id}"`)
    }
    const { children, ...record } = node
    if (parent !== undefined) record.parentId = parent
    nodes.set(record.id, record)
    for (let i = (children?.length ?? 0) - 1; i >= 0; i--) {
      pending.push({ node: children![i], parent: record.id })
    }
  }
  return nodes
}

function indexContainment(nodes: ReadonlyMap<string, GraphNode>): Containment {
  const children = new Map<string, string[]>()
  const order: string[] = []
  const cores: string[] = []
  const anomalies: string[] = []
  for (const node of nodes.values()) {
    if (node.anomaly) anomalies.push(node.id)
    else if (node.spatialRole === 'core') cores.push(node.id)
    if (node.parentId === undefined || !nodes.has(node.parentId)) {
      order.push(node.id)
      continue
    }
    const siblings = children.get(node.parentId)
    if (siblings) siblings.push(node.id)
    else children.set(node.parentId, [node.id])
  }
  const groups = new Map<string, string>()
  for (let i = 0; i < order.length; i++) {
    const id = order[i]
    const node = nodes.get(id)!
    const descendants = children.get(id)
    const inherited = node.parentId === undefined ? undefined : groups.get(node.parentId)
    const group = node.groupId ?? inherited ?? (descendants ? id : node.type)
    if (group !== undefined) groups.set(id, group)
    if (descendants) {
      for (const child of descendants) order.push(child)
    }
  }
  if (order.length !== nodes.size) throw new Error('Graph contains a containment cycle')
  return { children, order, groups, cores, anomalies }
}

export class GraphModel {
  readonly nodeById: Map<string, GraphNode>
  readonly edgesById = new Map<string, GraphEdge>()
  readonly adjacency = new Map<string, GraphEdge[]>()
  private containment: Containment

  constructor(nodes: readonly GraphNode[], edges: readonly GraphEdge[] = []) {
    this.nodeById = normaliseNodes(nodes)
    this.containment = indexContainment(this.nodeById)
    for (const edge of edges) {
      if (this.edgesById.has(edge.id)) throw new Error(`Duplicate edge "${edge.id}"`)
      this.indexEdge(edge)
    }
  }

  get children() {
    return this.containment.children
  }

  update(update: GraphUpdate): void {
    const nodeChanges = normaliseNodes(update.upsertNodes ?? [])
    const removeNodes = new Set(update.removeNodeIds)
    const edgeChanges = new Map<string, GraphEdge>()
    for (const edge of update.upsertEdges ?? []) {
      if (edgeChanges.has(edge.id)) throw new Error(`Duplicate edge "${edge.id}"`)
      edgeChanges.set(edge.id, edge)
    }

    if (nodeChanges.size || removeNodes.size) {
      const candidate = new Map(this.nodeById)
      for (const id of removeNodes) candidate.delete(id)
      for (const [id, value] of nodeChanges) {
        const previous = candidate.get(id)
        const node = previous ? { ...previous, ...value } : value
        nodeChanges.set(id, node)
        candidate.set(id, node)
      }
      const containment = indexContainment(candidate)
      for (const id of removeNodes) this.nodeById.delete(id)
      for (const [id, node] of nodeChanges) this.nodeById.set(id, node)
      this.containment = containment
    }

    const removedEdges = new Set(update.removeEdgeIds)
    for (const id of removeNodes) {
      if (nodeChanges.has(id)) continue
      for (const edge of this.adjacency.get(id) ?? []) removedEdges.add(edge.id)
    }
    const affected = new Set<string>()
    const rememberPreviousEndpoints = (id: string) => {
      const previous = this.edgesById.get(id)
      if (!previous) return
      affected.add(previous.source)
      affected.add(previous.target)
    }
    for (const id of removedEdges) rememberPreviousEndpoints(id)
    for (const id of edgeChanges.keys()) rememberPreviousEndpoints(id)
    for (const endpoint of affected) {
      const neighbours = this.adjacency.get(endpoint)!
      const retained = neighbours.filter(edge => !removedEdges.has(edge.id) && !edgeChanges.has(edge.id))
      if (retained.length) this.adjacency.set(endpoint, retained)
      else this.adjacency.delete(endpoint)
    }
    for (const id of removedEdges) this.edgesById.delete(id)
    for (const edge of edgeChanges.values()) this.indexEdge(edge)
  }

  private indexEdge(edge: GraphEdge) {
    this.edgesById.set(edge.id, edge)
    this.addIncidentEdge(edge.source, edge)
    if (edge.source !== edge.target) this.addIncidentEdge(edge.target, edge)
  }

  private addIncidentEdge(endpoint: string, edge: GraphEdge) {
    const neighbours = this.adjacency.get(endpoint)
    if (neighbours) neighbours.push(edge)
    else this.adjacency.set(endpoint, [edge])
  }

  visible(
    collapsed: ReadonlySet<string>,
    priority: ReadonlySet<string>,
    nodeBudget: number,
    edgeBudget: number,
    preferredEdgeId?: string | null,
    filters?: GraphFilters,
  ): GraphView {
    const { order, groups, cores, anomalies } = this.containment
    const filterNode = filters?.node
    const hideAttributes = filters?.showAttributeNodes === false
    const nodeDecisions = filterNode ? new Map<string, boolean>() : undefined
    const admitsNode = (id: string) => {
      const node = this.nodeById.get(id)
      if (!node || (hideAttributes && node.attribute)) return false
      if (!filterNode) return true
      const previous = nodeDecisions?.get(id)
      if (previous !== undefined) return previous
      const admitted = filterNode(node)
      nodeDecisions?.set(id, admitted)
      return admitted
    }
    const admitsEdge = filters?.edge
    const folded = new Map<string, string>()
    if (collapsed.size) {
      for (const id of order) {
        const parent = this.nodeById.get(id)!.parentId
        if (parent === undefined) continue
        const representative = folded.get(parent) ?? (this.nodeById.has(parent) && collapsed.has(parent) ? parent : undefined)
        if (representative !== undefined) folded.set(id, representative)
      }
    }

    const admitted = new Set<string>()
    const add = (id: string) => {
      if (admitted.size >= nodeBudget) return
      const representative = folded.get(id) ?? id
      if (admitsNode(representative)) admitted.add(representative)
    }
    for (const id of priority) add(id)
    const preferred = new Set(admitted)
    const preferredCandidate = preferredEdgeId == null ? undefined : this.edgesById.get(preferredEdgeId)
    const preferredEdge = preferredCandidate && (!admitsEdge || admitsEdge(preferredCandidate)) ? preferredCandidate : undefined
    if (preferredEdge) {
      add(preferredEdge.source)
      add(preferredEdge.target)
    }
    for (const id of preferred) {
      let parent = this.nodeById.get(id)?.parentId
      while (parent !== undefined && admitted.size < nodeBudget && !admitted.has(parent) && this.nodeById.has(parent)) {
        add(parent)
        parent = this.nodeById.get(parent)?.parentId
      }
    }
    for (const id of cores) add(id)
    const anomalyLimit = admitted.size + Math.ceil((nodeBudget - admitted.size) * 0.15)
    for (const id of anomalies) {
      if (admitted.size >= anomalyLimit) break
      add(id)
    }
    const neighbourLimit = admitted.size + Math.ceil((nodeBudget - admitted.size) * 0.5)
    for (const id of preferred) {
      for (const edge of this.adjacency.get(id) ?? []) {
        if (admitted.size >= neighbourLimit) break
        if (!admitsEdge || admitsEdge(edge)) add(edge.source === id ? edge.target : edge.source)
      }
    }
    const regionLimit = admitted.size + Math.ceil((nodeBudget - admitted.size) * 0.55)
    const regions = Array.from(preferred)
    const expanded = new Set(preferred)
    for (let i = 0; i < regions.length && admitted.size < regionLimit; i++) {
      const id = regions[i]
      if (collapsed.has(id)) continue
      for (const child of this.children.get(id) ?? []) {
        if (admitted.size >= regionLimit) break
        add(child)
        if (!expanded.has(child)) {
          expanded.add(child)
          regions.push(child)
        }
      }
    }
    for (const id of order) {
      if (admitted.size >= nodeBudget) break
      if (!folded.has(id)) add(id)
    }

    const nodes = Array.from(admitted, id => {
      const node = this.nodeById.get(id)!
      const groupId = groups.get(id)
      const hasChildren = node.hasChildren || this.children.has(id)
      return groupId === node.groupId && hasChildren === node.hasChildren ? node : { ...node, groupId, hasChildren }
    })
    const edges: VisibleEdge[] = []
    if (edgeBudget <= 0 || admitted.size === 0) return { nodes, edges }

    if (folded.size === 0) {
      const added = new Set<string>()
      const collect = (edge: GraphEdge) => {
        if (!admitted.has(edge.source) || !admitted.has(edge.target) || added.has(edge.id)) return
        if (admitsEdge && !admitsEdge(edge)) return
        added.add(edge.id)
        edges.push({ ...edge, members: [edge.id] })
      }
      if (preferredEdge) collect(preferredEdge)
      for (const id of admitted) {
        for (const edge of this.adjacency.get(id) ?? []) {
          if (edges.length >= edgeBudget) return { nodes, edges }
          collect(edge)
        }
      }
      return { nodes, edges }
    }

    const aggregates = new Map<string, VisibleEdge & { members: string[] }>()
    const collect = (edge: GraphEdge, filter?: boolean) => {
      let source = folded.get(edge.source) ?? edge.source
      let target = folded.get(edge.target) ?? edge.target
      if (filter !== undefined && (preferred.has(source) || preferred.has(target)) !== filter) return
      if (!admitted.has(source) || !admitted.has(target)) return
      if (admitsEdge && !admitsEdge(edge)) return
      if ((filterNode || hideAttributes) && (!admitsNode(edge.source) || !admitsNode(edge.target))) return
      if (source === edge.source && target === edge.target) {
        if (edges.length < edgeBudget) edges.push({ ...edge, members: [edge.id] })
        return
      }
      if (source === target) return
      const direction = edge.bidirectional ? 'both' : edge.directed ? 'forward' : 'none'
      if (direction !== 'forward' && source > target) [source, target] = [target, source]
      const key = JSON.stringify([source, target, direction, edge.type, edge.dashed])
      const aggregate = aggregates.get(key)
      if (aggregate) {
        aggregate.confidence = ((aggregate.confidence ?? 1) * aggregate.members.length + (edge.confidence ?? 1))
          / (aggregate.members.length + 1)
        aggregate.members.push(edge.id)
        aggregate.weight = (aggregate.weight ?? 1) + (edge.weight ?? 1)
      } else if (edges.length < edgeBudget) {
        let id = `@aggregate:${key}`
        while (this.edgesById.has(id)) id += ':'
        const next = { ...edge, id, source, target, members: [edge.id] }
        aggregates.set(key, next)
        edges.push(next)
      }
    }
    if (preferredEdge) collect(preferredEdge)
    if (preferred.size) {
      for (const edge of this.edgesById.values()) {
        if (edge !== preferredEdge) collect(edge, true)
      }
    }
    for (const edge of this.edgesById.values()) {
      if (edge !== preferredEdge) collect(edge, preferred.size ? false : undefined)
    }
    return { nodes, edges }
  }
}

/** Trace both ends of each displayed relationship and keep parallel edges distinct. */
export function traceRelationships(view: GraphView, roots: ReadonlySet<string>, maxHops: number) {
  const adjacency = new Map<string, VisibleEdge[]>()
  const add = (id: string, edge: VisibleEdge) => {
    const incident = adjacency.get(id)
    if (incident) incident.push(edge)
    else adjacency.set(id, [edge])
  }
  for (const edge of view.edges) {
    add(edge.source, edge)
    if (edge.target !== edge.source) add(edge.target, edge)
  }

  const nodes = new Set(roots)
  const edges = new Set<string>()
  const queue = Array.from(roots)
  for (let hop = 0, start = 0; hop < maxHops && start < queue.length; hop++) {
    const end = queue.length
    for (; start < end; start++) {
      const id = queue[start]
      for (const edge of adjacency.get(id) ?? []) {
        edges.add(edge.id)
        const other = edge.source === id ? edge.target : edge.source
        if (nodes.has(other)) continue
        nodes.add(other)
        queue.push(other)
      }
    }
  }
  return { nodes, edges }
}
