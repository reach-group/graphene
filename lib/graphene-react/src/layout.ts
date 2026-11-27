import type { GraphView } from './model.js'
import type { Dimension, LayoutName, Position } from './types.js'

export interface LayoutInput {
  dimension: Dimension
  layout: LayoutName
  order: Uint32Array
  groups: Uint32Array
  parents: Int32Array
  radii: Float32Array
  roles: Uint8Array
  anomalyClusters: Uint32Array
  links: Uint32Array
  weights: Float32Array
  external: Float32Array
  warm: Float32Array
  pinned: Float32Array
}

export interface LayoutResult {
  positions: Float32Array
  done: boolean
}

const goldenAngle = Math.PI * (3 - Math.sqrt(5))
const tau = Math.PI * 2
const core = 1
const anomaly = 2

function setPosition(buffer: Float32Array, index: number, position?: Position) {
  if (position?.length === 3 && position.every(value => Number.isFinite(Math.fround(value)))) {
    buffer.set(position, index * 3)
  }
}

export function createLayoutInput(
  view: GraphView,
  dimension: Dimension,
  layout: LayoutName,
  warm?: ReadonlyMap<string, Position>,
  pinned?: ReadonlyMap<string, Position>,
): LayoutInput {
  const count = view.nodes.length
  const indices = new Map(view.nodes.map((node, index) => [node.id, index]))
  const order = Uint32Array.from(view.nodes.keys()).sort((a, b) => {
    const left = view.nodes[a].id
    const right = view.nodes[b].id
    return left < right ? -1 : Number(left > right)
  })
  const categories = new Map<string, number>()
  const clusterIds = new Map<string, number>()
  const groups = new Uint32Array(count)
  const parents = new Int32Array(count).fill(-1)
  const radii = new Float32Array(count)
  const roles = new Uint8Array(count)
  const anomalyClusters = new Uint32Array(count)
  const external = new Float32Array(count * 3).fill(NaN)
  const initial = new Float32Array(count * 3).fill(NaN)
  const fixed = new Float32Array(count * 3).fill(NaN)
  for (const index of order) {
    const node = view.nodes[index]
    const group = node.groupId ?? node.type ?? ''
    if (!categories.has(group)) categories.set(group, categories.size)
    groups[index] = categories.get(group)!
    parents[index] = node.parentId === undefined ? -1 : (indices.get(node.parentId) ?? -1)
    roles[index] = node.anomaly ? anomaly : node.spatialRole === 'core' ? core : 0
    const anomalyStyle = typeof node.anomaly === 'object' ? node.anomaly : undefined
    const cluster = anomalyStyle?.clusterId
    if (cluster !== undefined) {
      if (!clusterIds.has(cluster)) clusterIds.set(cluster, clusterIds.size + 1)
      anomalyClusters[index] = clusterIds.get(cluster)!
    }
    const weight = Number.isFinite(node.weight) ? Math.max(0, node.weight!) : 1
    const configured = anomalyStyle?.size ?? node.size
    const size = Number.isFinite(configured) ? configured! : node.anomaly ? 3 : 1.5 + Math.sqrt(weight) * 0.6
    radii[index] = Math.min(12, Math.max(0.5, size))
    setPosition(external, index, node.position)
    setPosition(initial, index, warm?.get(node.id))
    setPosition(fixed, index, pinned?.get(node.id))
  }
  const links = new Uint32Array(view.edges.length * 2)
  const weights = new Float32Array(view.edges.length)
  let edgeCount = 0
  for (const edge of view.edges) {
    const source = indices.get(edge.source)
    const target = indices.get(edge.target)
    if (source === undefined || target === undefined || source === target) continue
    links[edgeCount * 2] = source
    links[edgeCount * 2 + 1] = target
    const weight = Number.isFinite(edge.weight) ? edge.weight! : 1
    const confidence = Number.isFinite(edge.confidence) ? edge.confidence! : 1
    weights[edgeCount++] = Math.max(0.1, Math.min(6, weight * Math.max(0, Math.min(1, confidence))))
  }
  return {
    dimension, layout, order, groups, parents, radii, roles, anomalyClusters,
    links: links.subarray(0, edgeCount * 2),
    weights: weights.subarray(0, edgeCount), external, warm: initial, pinned: fixed,
  }
}

export function layoutTransfers(input: LayoutInput): Transferable[] {
  return [
    input.order.buffer, input.groups.buffer, input.parents.buffer, input.radii.buffer,
    input.roles.buffer, input.anomalyClusters.buffer,
    input.links.buffer, input.weights.buffer, input.external.buffer, input.warm.buffer, input.pinned.buffer,
  ] as ArrayBuffer[]
}

function forest(input: LayoutInput, parents = input.parents) {
  const children: (number[] | undefined)[] = []
  const roots: number[] = []
  for (const index of input.order) {
    const parent = parents[index]
    if (parent < 0) roots.push(index)
    else (children[parent] ??= []).push(index)
  }
  const queue = roots.slice()
  const depth = new Uint32Array(parents.length)
  for (let i = 0; i < queue.length; i++) {
    const node = queue[i]
    for (const child of children[node] ?? []) {
      depth[child] = depth[node] + 1
      queue.push(child)
    }
  }
  const population = new Uint32Array(parents.length).fill(1)
  for (let i = queue.length - 1; i >= 0; i--) {
    const node = queue[i]
    const parent = parents[node]
    if (parent >= 0) population[parent] += population[node]
  }
  return { roots, children, queue, depth, population }
}

function sunflower(count: number, index: number) {
  const radius = Math.sqrt((index + 0.45) / count)
  const angle = goldenAngle * index
  return [radius * Math.cos(angle), radius * Math.sin(angle)] as const
}

function fibonacci(count: number, index: number) {
  const y = 1 - (2 * (index + 0.5)) / count
  const radius = Math.sqrt(1 - y * y)
  const angle = goldenAngle * index
  return [radius * Math.cos(angle), y, radius * Math.sin(angle)] as const
}

function coreDistances(input: LayoutInput) {
  const distance = new Uint32Array(input.order.length)
  if (!input.roles.includes(core)) return distance
  for (const node of forest(input).queue) {
    const parent = input.parents[node]
    if (input.roles[node] === core) distance[node] = 1
    else if (parent >= 0 && distance[parent]) distance[node] = distance[parent] + 1
  }
  return distance
}

function clusteredSeed(input: LayoutInput, positions: Float32Array, spherical: boolean, degree: Uint32Array) {
  const count = input.order.length
  const groups = new Map<number, number[]>()
  const localParents = input.parents.slice()
  for (const node of input.order) {
    const parent = localParents[node]
    if (parent >= 0 && input.groups[node] !== input.groups[parent]) localParents[node] = -1
  }
  const local = forest(input, localParents)
  for (const node of local.roots) {
    const group = input.groups[node]
    const roots = groups.get(group)
    if (roots) roots.push(node)
    else groups.set(group, [node])
  }

  // A single hierarchical group can still use the full sphere by placing its
  // largest branches in separate patches. Flat groups use a global Fibonacci shell.
  if (spherical && groups.size === 1 && local.roots.length === 1) {
    const branches = local.children[local.roots[0]] ?? []
    const subtrees = branches.filter(node => local.population[node] > 1)
    if (subtrees.length > 1) {
      groups.clear()
      const promoted = new Set(subtrees)
      groups.set(0, [local.roots[0], ...branches.filter(node => !promoted.has(node))])
      subtrees.forEach((node, index) => groups.set(index + 1, [node]))
      local.children[local.roots[0]] = undefined
      local.population[local.roots[0]] = 1
    }
  }

  const patches = Array.from(groups.values(), roots => {
    const size = roots.reduce((total, root) => total + local.population[root], 0)
    return { roots, size, radius: Math.max(9, Math.sqrt(size) * 5.5) }
  })
  const shell = Math.max(38, Math.sqrt(count) * 5.1)
  const depth = spherical ? coreDistances(input) : undefined
  const meanDegree = degree.reduce((sum, value) => sum + value, 0) / Math.max(1, count)
  const hubLimit = Math.max(5, Math.ceil(meanDegree * 2.25))
  const radiusFor = (node: number) => {
    if (input.roles[node] === core) return 0
    const stage = depth?.[node] ?? 0
    const branch = local.population[node] > 1 || localParents[node] < 0
    const tierRadius = branch && stage > 1 ? Math.min(1, 0.34 + (stage - 1) * 0.17) : 1
    const hubRadius = degree[node] >= hubLimit ? Math.max(0.27, 0.68 - (degree[node] - hubLimit) * 0.015) : 1
    return shell * Math.min(tierRadius, hubRadius)
  }

  if (spherical && patches.length === 1) {
    const pending = local.roots.slice().reverse()
    let index = 0
    while (pending.length) {
      const node = pending.pop()!
      const direction = fibonacci(count, index++)
      const radius = radiusFor(node)
      positions.set(direction.map(value => value * radius), node * 3)
      const children = local.children[node] ?? []
      for (let i = children.length - 1; i >= 0; i--) pending.push(children[i])
    }
    return
  }

  let maxRadius = 0
  let area = 0
  for (const patch of patches) {
    maxRadius = Math.max(maxRadius, patch.radius)
    area += patch.radius * patch.radius
  }
  const flatRing = patches.length <= 1 ? 0 : maxRadius * 1.24 / Math.sin(Math.PI / Math.min(11, patches.length))
  const flatSpread = Math.sqrt(area) * 1.85
  patches.forEach((patch, patchIndex) => {
    const angle = tau * patchIndex / patches.length
    const [sx, sy] = sunflower(patches.length, patchIndex)
    const centerX = patches.length < 12 ? flatRing * Math.cos(angle) : sx * flatSpread
    const centerY = patches.length < 12 ? flatRing * Math.sin(angle) : sy * flatSpread
    const [ax, ay, az] = fibonacci(patches.length, patchIndex)
    const tangentLength = Math.hypot(ax, az)
    const ux = az / tangentLength
    const uz = -ax / tangentLength
    const vx = ay * uz
    const vy = az * ux - ax * uz
    const vz = -ay * ux
    const patchLimit = Math.min(1.46, 2.03 * Math.asin(Math.sqrt(patch.size / count)))
    const pending = [{ roots: patch.roots, size: patch.size, x: 0, y: 0, span: 1 }]
    while (pending.length) {
      const region = pending.pop()!
      region.roots.forEach((node, index) => {
        const [x, y] = region.roots.length > 1 ? sunflower(region.roots.length, index) : [0, 0]
        const spread = local.children[node]?.length ? 0.61 : 0.91
        const localX = region.x + x * region.span * spread
        const localY = region.y + y * region.span * spread
        const offset = node * 3
        if (spherical) {
          const magnitude = Math.hypot(localX, localY)
          const polar = 2 * Math.asin(Math.sin(patchLimit * 0.5) * Math.min(1, magnitude))
          const normal = Math.cos(polar)
          const tangent = magnitude ? Math.sin(polar) / magnitude : 0
          const radius = radiusFor(node)
          positions[offset] = radius * (ax * normal + (ux * localX + vx * localY) * tangent)
          positions[offset + 1] = radius * (ay * normal + vy * localY * tangent)
          positions[offset + 2] = radius * (az * normal + (uz * localX + vz * localY) * tangent)
        } else {
          positions[offset] = centerX + localX * patch.radius
          positions[offset + 1] = centerY + localY * patch.radius
        }
        const branch = local.children[node]
        if (branch) {
          const size = local.population[node] - 1
          const span = region.span * (region.roots.length === 1
            ? 0.97
            : Math.min(0.64, 0.89 * Math.sqrt((size + 1) / region.size)))
          // Offset single-child chains slightly so their seed sites are distinct.
          const offsetAngle = goldenAngle * local.depth[node]
          const chain = branch.length === 1 ? region.span * 0.12 : 0
          pending.push({
            roots: branch, size, span,
            x: localX + Math.cos(offsetAngle) * chain,
            y: localY + Math.sin(offsetAngle) * chain,
          })
        }
      })
    }
  })
}

function positionRadius(positions: Float32Array, offset: number) {
  const x = positions[offset]
  const y = positions[offset + 1]
  const z = positions[offset + 2]
  return Math.sqrt(x * x + y * y + z * z)
}

function setRadius(positions: Float32Array, offset: number, radius: number, current: number) {
  if (current < 1e-6) {
    positions[offset] = radius
    return
  }
  const factor = radius / current
  positions[offset] *= factor
  positions[offset + 1] *= factor
  positions[offset + 2] *= factor
}

function ordinaryBoundary(input: LayoutInput, positions: Float32Array) {
  let radius = 0
  for (let i = 0; i < input.roles.length; i++) {
    if (input.roles[i] !== anomaly) radius = Math.max(radius, positionRadius(positions, i * 3))
  }
  return radius
}

function anomalyGap(boundary: number, radius: number) {
  return Math.max(18, boundary * 0.24, radius * 2 + 5)
}

function seedAnomalies(input: LayoutInput, positions: Float32Array, planar: boolean) {
  const indices = input.order.filter(index => input.roles[index] === anomaly)
  if (!indices.length) return indices
  const parents = new Uint32Array(input.order.length)
  const named = new Map<number, number>()
  const first = (node: number): number => {
    while (node !== parents[node]) {
      parents[node] = parents[parents[node]]
      node = parents[node]
    }
    return node
  }
  const joinUnnamed = (left: number, right: number) => {
    if (input.roles[left] !== anomaly || input.roles[right] !== anomaly ||
      input.anomalyClusters[left] || input.anomalyClusters[right]) return
    const a = first(left)
    const b = first(right)
    parents[Math.max(a, b)] = Math.min(a, b)
  }
  for (const index of indices) {
    const name = input.anomalyClusters[index]
    const prior = named.get(name)
    parents[index] = prior ?? index
    if (name && prior === undefined) named.set(name, index)
  }
  for (let index = 0; index < input.links.length; index += 2) {
    joinUnnamed(input.links[index], input.links[index + 1])
  }
  for (const index of indices) {
    if (input.parents[index] >= 0) joinUnnamed(index, input.parents[index])
  }
  const groups = new Map<number, number[]>()
  for (const index of indices) {
    const key = first(index)
    const group = groups.get(key)
    if (group) group.push(index)
    else groups.set(key, [index])
  }

  const boundary = ordinaryBoundary(input, positions)
  let groupIndex = 0
  for (const group of groups.values()) {
    const count = group.length
    const angle = groups.size === 1 ? 0 : groupIndex * tau / groups.size
    const [x, y, z] = planar ? [Math.cos(angle), Math.sin(angle), 0] : fibonacci(groups.size, groupIndex)
    const tangentLength = Math.hypot(x, z)
    const [ux, uy, uz] = planar ? [-y, x, 0] : [z / tangentLength, 0, -x / tangentLength]
    const vx = y * uz - z * uy
    const vy = z * ux - x * uz
    const vz = x * uy - y * ux
    const largest = group.reduce((radius, index) => Math.max(radius, input.radii[index]), 0)
    const spacing = Math.max(10, largest * 2 + 6)
    const footprint = spacing * Math.sqrt(count)
    const minimum = boundary + anomalyGap(boundary, largest)
    // Large clusters need enough arc length to retain separate footprints.
    const footprintPadding = count > 1 ? footprint : 0
    const radius = Math.max(minimum + (planar ? footprintPadding : 0), planar
      ? (footprintPadding + spacing * 0.5) / Math.sin(Math.PI / Math.max(2, groups.size))
      : footprint * Math.sqrt(groups.size) * 0.82)
    for (let i = 0; i < count; i++) {
      const index = group[i]
      const offset = index * 3
      let across = 0
      let up = 0
      if (count > 1) {
        const [u, v] = sunflower(count, i)
        across = u * footprint
        up = v * footprint
      }
      const radial = radius + (planar ? up : 0)
      const seedX = x * radial + ux * across + (planar ? 0 : vx * up)
      const seedY = y * radial + uy * across + (planar ? 0 : vy * up)
      const seedZ = planar ? 0 : z * radial + uz * across + vz * up
      const warmZ = planar ? 0 : input.warm[offset + 2]
      const warmRadius = Math.hypot(input.warm[offset], input.warm[offset + 1], warmZ)
      const nearby = count === 1 || Math.hypot(input.warm[offset] - seedX, input.warm[offset + 1] - seedY, warmZ - seedZ) < footprint
      if (warmRadius >= minimum && warmRadius < radius * 1.4 && nearby) {
        positions[offset] = input.warm[offset]
        positions[offset + 1] = input.warm[offset + 1]
        positions[offset + 2] = warmZ
      } else {
        positions[offset] = seedX
        positions[offset + 1] = seedY
        positions[offset + 2] = seedZ
      }
    }
    groupIndex++
  }
  return indices
}

function hierarchySeed(input: LayoutInput, positions: Float32Array) {
  const { roots, children, queue, depth } = forest(input)
  const left = new Float32Array(input.order.length)
  const right = new Float32Array(input.order.length)
  const pending = roots.slice().reverse()
  let leaves = 0
  let maxDepth = 0
  while (pending.length) {
    const node = pending.pop()!
    const branch = children[node]
    if (!branch) left[node] = right[node] = leaves++
    else for (let i = branch.length - 1; i >= 0; i--) pending.push(branch[i])
    maxDepth = Math.max(maxDepth, depth[node])
  }
  const layer = new Uint32Array(maxDepth + 1)
  const rings = new Float32Array(maxDepth + 1)
  if (input.layout === 'radial') {
    for (const node of queue) layer[depth[node]]++
    rings[0] = roots.length === 1 ? 0 : Math.max(20, layer[0] * 6 / tau)
    for (let level = 1; level < rings.length; level++) {
      rings[level] = Math.max(rings[level - 1] + 20, layer[level] * 6 / tau)
    }
  }
  for (let i = queue.length - 1; i >= 0; i--) {
    const node = queue[i]
    const branch = children[node]
    if (branch) {
      left[node] = left[branch[0]]
      right[node] = right[branch[branch.length - 1]]
    }
    const center = (left[node] + right[node]) * 0.5
    const angle = (center + 0.5) * tau / leaves
    const offset = node * 3
    if (input.layout === 'radial') {
      const radius = rings[depth[node]]
      positions[offset] = Math.cos(angle) * radius
      positions[offset + 1] = Math.sin(angle) * radius
      if (input.dimension === '3d') positions[offset + 2] = depth[node] * 4
    } else {
      positions[offset] = (center - (leaves - 1) * 0.5) * 16
      positions[offset + 1] = (maxDepth * 0.5 - depth[node]) * 22
      if (input.dimension === '3d') {
        // Stagger populated tiers while keeping parents centered over their branch.
        positions[offset + 2] = ((layer[depth[node]]++ % 3) - 1) * 12
      }
    }
  }
}

function gridKey(x: number, y: number, z: number) {
  return (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791))
}

function relax(
  input: LayoutInput,
  positions: Float32Array,
  anchors: Float32Array,
  degree: Uint32Array,
  shellRadii: Float32Array | undefined,
  anomalies: Uint32Array,
  onProgress?: (positions: Float32Array) => void,
) {
  const count = input.order.length
  const velocity = new Float32Array(positions.length)
  const force = new Float32Array(positions.length)
  const next = new Int32Array(count)
  const grid = new Map<number, number>()
  const planar = input.dimension === '2d' || input.layout === 'clustered'
  const hasAnomalies = anomalies.length > 0
  const anchorStrength = input.layout === 'force' ? 0.034 : shellRadii ? 0.15 : 0.105
  const passes = count > 15000 ? 9 : count > 3500 ? 15 : count > 1200 ? 22 : 36
  let cell = 12
  for (const size of input.radii) cell = Math.max(cell, 2 * size + 4)

  function spring(left: number, right: number, length: number, strength: number) {
    const a = left * 3
    const b = right * 3
    const dx = positions[b] - positions[a]
    const dy = positions[b + 1] - positions[a + 1]
    const dz = positions[b + 2] - positions[a + 2]
    const distance = Math.hypot(dx, dy, dz)
    if (distance < 1e-5) return
    const tension = Math.min(65, Math.max(-14, distance - length)) * strength / distance
    const leftRate = tension / (1 + Math.sqrt(degree[left] + 1) * 0.27)
    const rightRate = tension / (1 + Math.sqrt(degree[right] + 1) * 0.27)
    force[a] += dx * leftRate
    force[a + 1] += dy * leftRate
    force[a + 2] += dz * leftRate
    force[b] -= dx * rightRate
    force[b + 1] -= dy * rightRate
    force[b + 2] -= dz * rightRate
  }

  function attracts(left: number, right: number) {
    const leftAnomaly = input.roles[left] === anomaly
    const rightAnomaly = input.roles[right] === anomaly
    return leftAnomaly === rightAnomaly &&
      (!leftAnomaly || input.anomalyClusters[left] === input.anomalyClusters[right])
  }

  for (let pass = 0; pass < passes; pass++) {
    grid.clear()
    force.fill(0)
    for (const index of input.order) {
      const offset = index * 3
      const key = gridKey(
        Math.floor(positions[offset] / cell),
        Math.floor(positions[offset + 1] / cell),
        Math.floor(positions[offset + 2] / cell),
      )
      next[index] = grid.get(key) ?? -1
      grid.set(key, index)
    }
    for (const index of input.order) {
      const offset = index * 3
      const x = Math.floor(positions[offset] / cell)
      const y = Math.floor(positions[offset + 1] / cell)
      const z = Math.floor(positions[offset + 2] / cell)
      const depth = planar ? 0 : 1
      for (let dz = -depth; dz <= depth; dz++) {
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            let other = grid.get(gridKey(x + dx, y + dy, z + dz)) ?? -1
            let checked = 0
            while (other >= 0 && checked++ < 18) {
              if (other > index) {
                const b = other * 3
                let rx = positions[offset] - positions[b]
                let ry = positions[offset + 1] - positions[b + 1]
                const rz = positions[offset + 2] - positions[b + 2]
                let squared = rx * rx + ry * ry + rz * rz
                const buffer = hasAnomalies && input.roles[index] === anomaly && input.roles[other] === anomaly ? 7 : 3
                const limit = input.radii[index] + input.radii[other] + buffer
                if (squared < limit * limit) {
                  if (squared < 1e-8) {
                    const angle = goldenAngle * (index + other)
                    rx = Math.sin(angle) * 0.001
                    ry = Math.cos(angle) * 0.001
                    squared = 1e-6
                  }
                  const distance = Math.sqrt(squared)
                  const push = (limit - distance) * 0.36 / distance
                  force[offset] += rx * push
                  force[offset + 1] += ry * push
                  force[offset + 2] += rz * push
                  force[b] -= rx * push
                  force[b + 1] -= ry * push
                  force[b + 2] -= rz * push
                }
              }
              other = next[other]
            }
          }
        }
      }
      const parent = input.parents[index]
      if (parent >= 0 && input.groups[index] === input.groups[parent] && (!hasAnomalies || attracts(index, parent))) {
        spring(index, parent, 13 + input.radii[index] + input.radii[parent], 0.024)
      }
    }
    for (let i = 0; i < input.weights.length; i++) {
      const a = input.links[i * 2]
      const b = input.links[i * 2 + 1]
      if (hasAnomalies && !attracts(a, b)) continue
      const local = input.groups[a] === input.groups[b]
      const relatedAnomalies = hasAnomalies && input.roles[a] === anomaly
      spring(a, b, (relatedAnomalies ? 9 : local ? 13 : 65) + input.radii[a] + input.radii[b],
        (local || relatedAnomalies ? 0.075 : shellRadii ? 0.009 : 0.014) * Math.sqrt(input.weights[i]))
    }
    for (let index = 0; index < count; index++) {
      const offset = index * 3
      const role = input.roles[index]
      if (role === core || (role !== anomaly && Number.isFinite(input.pinned[offset]))) continue
      const anchor = role === anomaly ? 0.19 : anchorStrength
      for (let axis = 0; axis < (planar ? 2 : 3); axis++) {
        const i = offset + axis
        const acceleration = force[i] + (anchors[i] - positions[i]) * anchor
        velocity[i] = Math.min(10, Math.max(-10, (velocity[i] + acceleration * 0.34) * 0.69))
        positions[i] += velocity[i]
      }
      if (shellRadii && role !== anomaly) {
        const length = positionRadius(positions, offset)
        const target = shellRadii[index]
        const radius = Math.max(target * 0.985, Math.min(target * 1.015, length))
        if (radius !== length) setRadius(positions, offset, radius, length)
      }
    }
    if (hasAnomalies) {
      const boundary = ordinaryBoundary(input, positions)
      for (const index of anomalies) {
        const offset = index * 3
        const minimum = boundary + anomalyGap(boundary, input.radii[index])
        const length = positionRadius(positions, offset)
        if (length < minimum) setRadius(positions, offset, minimum, length)
      }
    }
    if (onProgress && (pass + 1) % 8 === 0 && pass + 1 < passes) onProgress(positions.slice())
  }
}

export function computeLayout(input: LayoutInput, onProgress?: (positions: Float32Array) => void): Float32Array {
  const count = input.order.length
  const positions = new Float32Array(count * 3)
  if (!count) return positions
  const generated = input.layout !== 'external'
  const degree = new Uint32Array(count)
  for (let i = 0; i < input.links.length; i += 2) {
    const source = input.links[i]
    const target = input.links[i + 1]
    if ((input.roles[source] === anomaly) !== (input.roles[target] === anomaly)) continue
    degree[source]++
    degree[target]++
  }
  const physical = input.layout === 'spherical' || input.layout === 'clustered' || input.layout === 'force'
  if (input.layout === 'hierarchical' || input.layout === 'radial') hierarchySeed(input, positions)
  else {
    const spatial = input.dimension === '3d' && (input.layout === 'spherical' || input.layout === 'force')
    clusteredSeed(input, positions, spatial, degree)
    if (spatial && input.layout === 'force') {
      for (let i = 0; i < input.order.length; i++) {
        const offset = input.order[i] * 3
        const radius = 0.35 + ((i * 0.61803398875) % 1) * 0.65
        positions[offset] *= radius
        positions[offset + 1] *= radius
        positions[offset + 2] *= radius
      }
    }
  }
  const shellRadii = input.layout === 'spherical' && input.dimension === '3d'
    ? Float32Array.from(input.roles, (_, index) => positionRadius(positions, index * 3))
    : undefined
  const anchors = physical ? positions.slice() : positions
  for (let i = 0; i < count; i++) {
    const offset = i * 3
    if (generated && input.roles[i]) {
      if (input.roles[i] === core) positions.fill(0, offset, offset + 3)
      continue
    }
    const fixed = Number.isFinite(input.pinned[offset])
    const external = input.layout === 'external' && Number.isFinite(input.external[offset])
    const warm = physical && Number.isFinite(input.warm[offset])
    const source = fixed ? input.pinned : external ? input.external : warm ? input.warm : positions
    for (let axis = 0; axis < 3; axis++) {
      const index = offset + axis
      const planar = axis === 2 && (input.dimension === '2d' || (input.layout === 'clustered' && !fixed))
      positions[index] = planar ? 0 : source[index]
      if (physical && (fixed || warm)) {
        anchors[index] = fixed ? positions[index] : anchors[index] * 0.16 + positions[index] * 0.84
      }
    }
  }
  const anomalies = generated ? seedAnomalies(input, positions, input.dimension === '2d' || input.layout === 'clustered') : new Uint32Array()
  if (physical) {
    for (const index of anomalies) {
      const offset = index * 3
      anchors.set(positions.subarray(offset, offset + 3), offset)
    }
  }
  if (physical) {
    onProgress?.(positions.slice())
    relax(input, positions, anchors, degree, shellRadii, anomalies, onProgress)
  }
  return positions
}
