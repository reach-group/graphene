export type TreeDirection = 'vertical' | 'horizontal'
export type TreeSize = { w: number; h: number }
export type TreeBox = TreeSize & { x: number; y: number }
export type TreeSpacing = { level: number; sibling: number; indent: number; stack: number }

export interface TreeNode {
  id: string
  label?: string
  metadata?: Readonly<Record<string, unknown>>
  children?: readonly string[]
  size?: TreeSize
  /** Permit this leaf to stack under its parent in vertical layouts. */
  stack?: boolean
  expandable?: boolean
  loading?: boolean
}

export interface TreeModel {
  root: string
  nodes: ReadonlyMap<string, TreeNode>
}

export interface TreeLayoutOptions {
  direction?: TreeDirection
  expanded?: ReadonlySet<string>
  limits?: ReadonlyMap<string, number>
  /** Positive number of children to reveal at a time. */
  pageSize?: number
  moreSize?: TreeSize
  spacing?: Partial<TreeSpacing>
  cornerRadius?: number
}

export interface TreePlacement extends TreeBox {
  id: string
  parent: string | null
  depth: number
  children: readonly string[]
  childCount: number
  expanded: boolean
  more?: { parent: string; remaining: number }
}

export interface TreeConnector {
  source: string
  target: string
  path: string
  bounds: TreeBox
}

export interface TreeLayout {
  nodes: ReadonlyMap<string, TreePlacement>
  connectors: readonly TreeConnector[]
  bounds: TreeBox
}

export const treePageSize = 12
const nodeSize = { w: 200, h: 48 }
const pageSize = { w: 200, h: 40 }

type Point = [number, number]
type Branch = { box: TreePlacement; span: number; stack: boolean }

export function intersects(a: TreeBox, b: TreeBox) {
  return a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h
}

/** Positions the visible hierarchy using disjoint cross-axis bands for sibling subtrees. */
export function layoutTree(model: TreeModel, options: TreeLayoutOptions = {}): TreeLayout {
  const vertical = options.direction !== 'horizontal'
  const gap = {
    ...(vertical ? { level: 56, sibling: 20, indent: 28, stack: 8 } : { level: 72, sibling: 12, indent: 0, stack: 0 }),
    ...options.spacing,
  }
  const nodes = new Map<string, TreePlacement>()
  const connectors: TreeConnector[] = []
  const root = model.nodes.get(model.root)
  if (!root) return { nodes, connectors, bounds: { x: 0, y: 0, w: 0, h: 0 } }

  const branches = new Map<string, Branch>()
  const taken = new Set([root.id])
  const order: { id: string; parent: string | null; depth: number }[] = [{ id: root.id, parent: null, depth: 0 }]
  const pages: TreePlacement[] = []
  const crossSize = (box: TreeBox) => vertical ? box.w : box.h
  const mainSize = (box: TreeBox) => vertical ? box.h : box.w

  for (let i = 0; i < order.length; i++) {
    const { id, parent, depth } = order[i]
    const node = model.nodes.get(id)!
    const available = [...new Set(node.children)].filter(child => !taken.has(child) && model.nodes.has(child))
    const expanded = available.length > 0 && (options.expanded?.has(id) ?? true)
    const limit = Math.max(1, Math.floor(options.limits?.get(id) ?? options.pageSize ?? treePageSize))
    const shown = expanded ? available.slice(0, limit) : []
    const remaining = expanded ? available.length - shown.length : 0
    const children = shown.slice()
    for (const child of shown) {
      taken.add(child)
      order.push({ id: child, parent: id, depth: depth + 1 })
    }
    if (remaining) {
      let moreId = `more:${id}`
      while (model.nodes.has(moreId) || taken.has(moreId)) moreId = `:${moreId}`
      taken.add(moreId)
      children.push(moreId)
      pages.push({
        id: moreId, parent: id, depth: depth + 1, children: [], childCount: 0, expanded: false,
        x: 0, y: 0, ...(options.moreSize ?? pageSize), more: { parent: id, remaining },
      })
    }
    const box = { id, parent, depth, children, childCount: available.length, expanded, x: 0, y: 0, ...(node.size ?? nodeSize) }
    nodes.set(id, box)
    branches.set(id, { box, span: 0, stack: false })
  }
  for (const box of pages) {
    nodes.set(box.id, box)
    branches.set(box.id, { box, span: crossSize(box), stack: false })
  }

  for (let i = order.length - 1; i >= 0; i--) {
    const branch = branches.get(order[i].id)!
    const { box } = branch
    const children = box.children.map(id => branches.get(id)!)
    branch.stack = vertical && children.length > 1 && children.every(({ box: child }) =>
      child.children.length === 0 && (child.more || model.nodes.get(child.id)?.stack))
    const occupied = branch.stack
      ? children.reduce((width, child) => Math.max(width, child.span + gap.indent), 0)
      : children.reduce((width, child) => width + child.span, 0) + gap.sibling * Math.max(0, children.length - 1)
    branch.span = Math.max(crossSize(box), occupied)
  }

  const setPosition = (box: TreeBox, main: number, cross: number) => {
    box.x = vertical ? cross : main
    box.y = vertical ? main : cross
  }
  const coordinates = new Map([[root.id, { start: 0, main: 0 }]])
  for (const { id } of order) {
    const { box, span, stack } = branches.get(id)!
    const slot = coordinates.get(id)
    if (!slot) continue
    const cross = slot.start + (span - crossSize(box)) / 2
    setPosition(box, slot.main, cross)
    const children = box.children.map(child => branches.get(child)!)
    if (!children.length) continue
    if (stack) {
      setPosition(box, slot.main, slot.start)
      let main = slot.main + mainSize(box) + gap.level / 2
      for (const child of children) {
        setPosition(child.box, main, slot.start + gap.indent)
        main += mainSize(child.box) + gap.stack
      }
      continue
    }
    const width = children.reduce((total, child) => total + child.span, 0) + (children.length - 1) * gap.sibling
    let start = slot.start + (span - width) / 2
    const main = slot.main + mainSize(box) + gap.level
    for (const child of children) {
      if (child.box.more) setPosition(child.box, main, start)
      else coordinates.set(child.box.id, { start, main })
      start += child.span + gap.sibling
    }
  }
  const center = (box: TreeBox) => vertical ? box.x + box.w / 2 : box.y + box.h / 2
  for (let i = order.length - 1; i >= 0; i--) {
    const { box, stack } = branches.get(order[i].id)!
    if (!box.children.length || stack) continue
    const first = nodes.get(box.children[0])!
    const last = nodes.get(box.children.at(-1)!)!
    const middle = (center(first) + center(last) - crossSize(box)) / 2
    const { start } = coordinates.get(box.id)!
    const cross = Math.min(start + branches.get(box.id)!.span - crossSize(box), Math.max(start, middle))
    setPosition(box, vertical ? box.y : box.x, cross)
  }

  let x = Infinity, y = Infinity, right = -Infinity, bottom = -Infinity
  for (const box of nodes.values()) {
    x = Math.min(x, box.x)
    y = Math.min(y, box.y)
    right = Math.max(right, box.x + box.w)
    bottom = Math.max(bottom, box.y + box.h)
    for (const target of box.children) {
      const child = nodes.get(target)!
      const points = connectorPoints(box, child, vertical, branches.get(box.id)!.stack, gap)
      const xs = points.map(point => point[0])
      const ys = points.map(point => point[1])
      const left = Math.min(...xs)
      const top = Math.min(...ys)
      connectors.push({
        source: box.id, target, path: roundedPath(points, options.cornerRadius ?? 8),
        bounds: { x: left, y: top, w: Math.max(...xs) - left, h: Math.max(...ys) - top },
      })
    }
  }
  return { nodes, connectors, bounds: { x, y, w: right - x, h: bottom - y } }
}

function connectorPoints(parent: TreeBox, child: TreeBox, vertical: boolean, stack: boolean, gap: TreeSpacing): Point[] {
  if (stack) {
    const spine = parent.x + gap.indent / 2
    const target = child.y + child.h / 2
    return [[spine, parent.y + parent.h], [spine, target], [child.x, target]]
  }
  const source = vertical ? parent.x + parent.w / 2 : parent.y + parent.h / 2
  const target = vertical ? child.x + child.w / 2 : child.y + child.h / 2
  const start = vertical ? parent.y + parent.h : parent.x + parent.w
  const end = vertical ? child.y : child.x
  const middle = start + gap.level / 2
  const points: Point[] = [[source, start], [source, middle], [target, middle], [target, end]]
  return vertical ? points : points.map(([cross, main]) => [main, cross])
}

function roundedPath(points: Point[], radius: number) {
  const corners = points.filter(([x, y], index) => {
    if (index === 0 || index === points.length - 1) return true
    const [px, py] = points[index - 1]
    const [nx, ny] = points[index + 1]
    return !(x === px && x === nx || y === py && y === ny)
  })
  let path = `M${corners[0].join(' ')}`
  for (let i = 1; i < corners.length - 1; i++) {
    const [x, y] = corners[i]
    const [px, py] = corners[i - 1]
    const [nx, ny] = corners[i + 1]
    const r = Math.min(Math.max(0, radius), Math.hypot(x - px, y - py) / 2, Math.hypot(nx - x, ny - y) / 2)
    path += `L${x + Math.sign(px - x) * r} ${y + Math.sign(py - y) * r}`
    path += `Q${x} ${y} ${x + Math.sign(nx - x) * r} ${y + Math.sign(ny - y) * r}`
  }
  return path + `L${corners.at(-1)!.join(' ')}`
}
