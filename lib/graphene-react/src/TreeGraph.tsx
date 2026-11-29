import { memo, useCallback, useId, useEffect, useImperativeHandle, useMemo, useState } from 'react'
import type { CSSProperties, KeyboardEvent, ReactNode, Ref } from 'react'
import { intersects, layoutTree, treePageSize } from './tree-layout.js'
import type { TreeBox, TreeDirection, TreeLayoutOptions, TreeModel, TreeNode, TreePlacement } from './tree-layout.js'
import { useTreeViewport } from './tree-viewport.js'
import type { TreeInteractions } from './tree-viewport.js'
import type { GraphViewportHandle } from './types.js'

export type TreeDetail = 'minimal' | 'compact' | 'full'

export interface TreeNodeContext {
  node?: TreeNode
  placement: TreePlacement
  direction: TreeDirection
  detail: TreeDetail
  selected: boolean
  dimmed: boolean
  toggleable: boolean
  toggle(): void
}

export interface TreeNodePresentation {
  className?: string
  style?: CSSProperties
  label?: string
  activateOnClick?: boolean
}

export interface TreeEdge {
  id: string
  source: string
  target: string
  directed?: boolean
  color?: string
  width?: number
  dash?: readonly [number, number] | false
  path?: (source: TreeBox, target: TreeBox, direction: TreeDirection) => string
}

export interface TreeTheme {
  background?: string
  grid?: string | false
  gridSize?: number
  node?: string
  text?: string
  border?: string
  selection?: string
  edge?: string
  highlightedEdge?: string
  relationship?: string
}

export interface TreeGraphProps extends TreeLayoutOptions {
  tree: TreeModel
  ref?: Ref<GraphViewportHandle>
  selectedId?: string | null
  related?: ReadonlySet<string>
  edges?: readonly TreeEdge[]
  theme?: 'light' | 'dark' | TreeTheme
  fitKey?: string | number
  interactions?: TreeInteractions
  /** Duration in milliseconds. Set to zero to disable camera transitions. */
  animationDuration?: number
  className?: string
  style?: CSSProperties
  'aria-label'?: string
  renderNode?: (context: TreeNodeContext) => ReactNode
  getNodePresentation?: (context: TreeNodeContext) => TreeNodePresentation
  onSelect?: (id: string | undefined) => void
  onActivate?: (id: string) => void
  onToggle?: (id: string, expanded: boolean) => void
  onMore?: (parentId: string, nextLimit: number) => void
}

const light: TreeTheme = {
  background: '#fff', grid: '#e2e8f0', node: '#fff', text: '#1e293b', border: '#cbd5e1',
  selection: '#2563eb', edge: '#94a3b8', highlightedEdge: '#334155', relationship: '#b45309',
}
const dark: TreeTheme = {
  background: '#121826', grid: '#273449', node: '#1b2536', text: '#e2e8f0', border: '#475569',
  selection: '#93c5fd', edge: '#64748b', highlightedEdge: '#e2e8f0', relationship: '#fbbf24',
}
const noEdges: readonly TreeEdge[] = []
const noRelated: ReadonlySet<string> = new Set()

export function TreeGraph({
  tree, ref, direction = 'vertical', expanded, limits, pageSize = treePageSize, moreSize, spacing, cornerRadius,
  selectedId, related = noRelated, edges = noEdges, theme, fitKey, interactions, animationDuration = 200,
  className, style, 'aria-label': label, renderNode, getNodePresentation, onSelect, onActivate, onToggle, onMore,
}: TreeGraphProps) {
  const instanceId = useId()
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set())
  const [pageLimits, setPageLimits] = useState<ReadonlyMap<string, number>>(new Map())
  const [selection, setSelection] = useState<string>()
  const active = selectedId === undefined ? selection : selectedId
  const controlledExpansion = useMemo(() => {
    if (expanded || !collapsed.size) return expanded
    return new Set([...tree.nodes.keys()].filter(id => !collapsed.has(id)))
  }, [collapsed, expanded, tree])
  const layout = useMemo(() => layoutTree(tree, {
    direction, expanded: controlledExpansion, limits: limits ?? pageLimits, pageSize, moreSize, spacing, cornerRadius,
  }), [tree, direction, controlledExpansion, limits, pageLimits, pageSize, moreSize, spacing, cornerRadius])
  const colours = useMemo(() => theme === 'dark' ? dark : typeof theme === 'object' ? { ...light, ...theme } : light, [theme])
  const focusId = active && layout.nodes.has(active) ? active : tree.root
  const select = useCallback((id?: string) => {
    if (selectedId === undefined) setSelection(id)
    onSelect?.(id)
  }, [onSelect, selectedId])
  const camera = useTreeViewport(layout, tree.root, direction, fitKey, interactions, select)
  const { pin } = camera
  const { x, y, scale, animate } = camera.view
  const detail = scale < 0.28 ? 'minimal' : scale < 0.55 ? 'compact' : 'full'
  const overscan = 240 / scale
  const visible: TreeBox = {
    x: -x / scale - overscan, y: -y / scale - overscan,
    w: camera.w / scale + 2 * overscan, h: camera.h / scale + 2 * overscan,
  }
  const visibleNodes = [...layout.nodes.values()].filter(box => box.id === focusId || intersects(box, visible))
  const visibleConnectors = layout.connectors.filter(connector => intersects(connector.bounds, visible))
  const gridSize = (colours.gridSize ?? 24) * scale
  const edgeScale = Math.max(0.6, scale)
  const hasSelection = !!active && layout.nodes.has(active)
  const touchesSelection = (id: string) => id === active || related.has(id)

  const paths = useMemo(() => edges.flatMap(edge => {
    const source = layout.nodes.get(edge.source)
    const target = layout.nodes.get(edge.target)
    if (!source || !target) return []
    return [{ edge, path: (edge.path ?? relationshipPath)(source, target, direction) }]
  }), [edges, layout, direction])
  useImperativeHandle(ref, () => ({
    fit: camera.fit, centre: () => camera.centre(active ?? undefined), zoomBy: camera.zoomBy, reveal: camera.reveal,
  }))

  useEffect(() => {
    const host = camera.host.current
    const focused = document.activeElement
    if (!host?.contains(focused) || !focused?.hasAttribute('data-graphene-tree-node')) return
    const target = host.querySelector<HTMLElement>(`[data-graphene-tree-node="${CSS.escape(focusId)}"]`)
    if (target !== focused) target?.focus({ preventScroll: true })
  }, [camera.host, focusId, layout])

  const toggle = useCallback((box: TreePlacement) => {
    const node = tree.nodes.get(box.id)
    if (!box.childCount && !node?.expandable) return
    pin(box.id, !box.childCount && !!(node?.expandable || node?.loading))
    if (!expanded) setCollapsed(previous => {
      const next = new Set(previous)
      if (box.expanded) next.add(box.id)
      else next.delete(box.id)
      return next
    })
    onToggle?.(box.id, !box.expanded)
  }, [expanded, onToggle, pin, tree])
  const activate = useCallback((box: TreePlacement) => {
    if (box.more) {
      const id = box.more.parent
      const next = ((limits ?? pageLimits).get(id) ?? pageSize) + pageSize
      if (!limits) setPageLimits(previous => new Map(previous).set(id, next))
      onMore?.(id, next)
    } else if (onActivate) onActivate(box.id)
    else toggle(box)
  }, [limits, onActivate, onMore, pageLimits, pageSize, toggle])

  function navigate(event: KeyboardEvent<HTMLDivElement>) {
    if (interactions?.keyboard === false || event.defaultPrevented) return
    if ((event.target as Element).closest('button,a,input,select,textarea,[contenteditable]')) return
    const box = layout.nodes.get(focusId)
    if (!box) return
    const vertical = direction === 'vertical'
    const siblings = box.parent ? layout.nodes.get(box.parent)?.children ?? [] : [box.id]
    const index = siblings.indexOf(box.id)
    let next: string | undefined
    switch (event.key) {
      case vertical ? 'ArrowUp' : 'ArrowLeft': next = box.parent ?? undefined; break
      case vertical ? 'ArrowDown' : 'ArrowRight':
        next = box.children[0]
        if (!next) toggle(box)
        break
      case vertical ? 'ArrowLeft' : 'ArrowUp': next = siblings[index - 1]; break
      case vertical ? 'ArrowRight' : 'ArrowDown': next = siblings[index + 1]; break
      case 'Home': next = tree.root; break
      case 'Enter': activate(box); break
      case ' ': if (box.more) activate(box); else toggle(box); break
      case 'Escape': select(); break
      case '+':
      case '=': if (interactions?.zoom !== false) camera.zoomBy(1.25); break
      case '-': if (interactions?.zoom !== false) camera.zoomBy(0.8); break
      case '0':
      case 'f': camera.fit(); break
      case 'c': camera.centre(focusId); break
      default: return
    }
    event.preventDefault()
    if (next !== undefined) {
      select(next)
      camera.reveal(next)
    }
  }

  return <div
    ref={camera.host}
    role="tree"
    aria-label={label ?? 'Hierarchy graph'}
    className={className}
    style={{
      position: 'relative', width: '100%', height: '100%', overflow: 'hidden', userSelect: 'none',
      cursor: interactions?.pan === false ? undefined : camera.dragging ? 'grabbing' : 'grab',
      touchAction: interactions?.pan === false && interactions.zoom === false ? 'auto' : 'none',
      backgroundColor: colours.background,
      backgroundImage: colours.grid === false ? undefined : `radial-gradient(${colours.grid} 1px, transparent 1.25px)`,
      backgroundPosition: `${x}px ${y}px`, backgroundSize: `${gridSize}px ${gridSize}px`,
      ...style,
    }}
    {...camera.events}
    onKeyDown={navigate}
  >
    <style>{'@media(prefers-reduced-motion:no-preference){[data-graphene-tree-motion]{transition:transform var(--graphene-tree-duration) ease-out}}'}</style>
    <div
      data-graphene-tree-motion={animate && animationDuration > 0 ? '' : undefined}
      style={{
        position: 'absolute', top: 0, left: 0, transformOrigin: 'top left',
        transform: `translate(${x}px, ${y}px) scale(${scale})`,
        '--graphene-tree-duration': `${animationDuration}ms`,
      } as CSSProperties}
    >
      <svg width="1" height="1" aria-hidden style={{ pointerEvents: 'none', position: 'absolute', top: 0, left: 0, overflow: 'visible' }}>
        <defs>
          <marker id={`${instanceId}-arrow`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" orient="auto">
            <path d="M0 0L8 4L0 8z" fill="context-stroke" />
          </marker>
        </defs>
        {visibleConnectors.map(connector => {
          const highlighted = hasSelection && touchesSelection(connector.source) && touchesSelection(connector.target)
          return <path key={connector.target} d={connector.path} fill="none" strokeLinecap="round" strokeLinejoin="round"
            stroke={highlighted ? colours.highlightedEdge : colours.edge}
            strokeWidth={(highlighted ? 2 : 1.25) / edgeScale} opacity={hasSelection && !highlighted ? 0.45 : 1} />
        })}
        {paths.map(({ edge, path }) => {
          const [dash, gap] = edge.dash || [6, 5]
          return <path key={edge.id} d={path} fill="none" stroke={edge.color ?? colours.relationship} strokeWidth={(edge.width ?? 1.75) / edgeScale}
            strokeDasharray={edge.dash === false ? undefined : `${dash / edgeScale} ${gap / edgeScale}`}
            markerEnd={edge.directed ? `url(#${instanceId}-arrow)` : undefined} />
        })}
      </svg>
      {visibleNodes.map(box => <NodeBox key={box.id} placement={box} node={tree.nodes.get(box.id)} direction={direction} detail={detail}
          selected={box.id === active} dimmed={hasSelection && !touchesSelection(box.id)} focusable={box.id === focusId}
          colours={colours} renderNode={renderNode} getNodePresentation={getNodePresentation}
          select={select} activate={activate} toggle={toggle} />
      )}
    </div>
  </div>
}

type NodeBoxProps = Omit<TreeNodeContext, 'toggle' | 'toggleable'> & {
  focusable: boolean
  colours: TreeTheme
  renderNode: TreeGraphProps['renderNode']
  getNodePresentation: TreeGraphProps['getNodePresentation']
  select(id: string): void
  activate(box: TreePlacement): void
  toggle(box: TreePlacement): void
}

const NodeBox = memo(function NodeBox({
  placement, node, direction, detail, selected, dimmed, focusable, colours, renderNode, getNodePresentation,
  select, activate, toggle,
}: NodeBoxProps) {
  const toggleable = !!(placement.childCount || node?.expandable)
  const context = { node, placement, direction, detail, selected, dimmed, toggleable, toggle: () => toggle(placement) }
  const presentation = getNodePresentation?.(context)
  const label = placement.more ? `Show more · ${placement.more.remaining} hidden` : node?.label ?? placement.id
  const defaults: CSSProperties = presentation?.className ? {} : {
    border: `1px ${placement.more ? 'dashed' : 'solid'} ${selected ? colours.selection : colours.border}`,
    borderRadius: 8, background: colours.node, color: colours.text, padding: '0 10px',
    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    opacity: dimmed ? 0.4 : 1, cursor: 'pointer', boxShadow: selected ? `0 0 0 1px ${colours.selection}` : undefined,
  }
  return <div role="treeitem" tabIndex={focusable ? 0 : -1} aria-level={placement.depth + 1}
    aria-selected={selected} aria-expanded={toggleable ? placement.expanded : undefined}
    aria-label={presentation?.label ?? label} data-graphene-tree-node={placement.id}
    className={presentation?.className} style={{
      ...defaults, ...presentation?.style, boxSizing: 'border-box', position: 'absolute',
      left: placement.x, top: placement.y, width: placement.w, height: placement.h,
    }}
    onClick={() => {
      if (!placement.more) select(placement.id)
      if (placement.more || presentation?.activateOnClick) activate(placement)
    }}
    onDoubleClick={() => { if (toggleable) toggle(placement) }}
  >
    {renderNode ? renderNode(context) : <>
      {detail === 'minimal' ? <span aria-hidden style={{ width: '65%', height: 5, background: colours.border, borderRadius: 3 }} /> : label}
      {toggleable && detail !== 'minimal' && <button type="button" tabIndex={-1}
        aria-label={placement.expanded ? 'Collapse' : 'Expand'}
        onClick={event => { event.stopPropagation(); toggle(placement) }}>{placement.expanded ? '−' : '+'}</button>}
    </>}
  </div>
})

function relationshipPath(source: TreeBox, target: TreeBox, direction: TreeDirection) {
  const vertical = direction === 'vertical'
  const sx = source.x + (vertical ? source.w : source.w / 2)
  const sy = source.y + (vertical ? source.h / 2 : source.h)
  const tx = target.x + (vertical ? target.w : target.w / 2)
  const ty = target.y + (vertical ? target.h / 2 : target.h)
  if (vertical) {
    const bulge = Math.max(sx, tx) + 48 + Math.abs(ty - sy) * 0.08
    return `M${sx} ${sy}C${bulge} ${sy} ${bulge} ${ty} ${tx + 2} ${ty}`
  }
  const bulge = Math.max(sy, ty) + 40 + Math.abs(tx - sx) * 0.08
  return `M${sx} ${sy}C${sx} ${bulge} ${tx} ${bulge} ${tx} ${ty + 2}`
}
