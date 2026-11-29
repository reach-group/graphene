import { useCallback, useImperativeHandle, useLayoutEffect, useRef } from 'react'
import type { CSSProperties, ReactNode, Ref } from 'react'
import { GrapheneCore } from './engine.js'
import type { GraphHandle, GraphLabelPlacement, GraphOptions, GraphViewportHandle } from './types.js'

export interface GrapheneProps extends GraphOptions {
  ref?: Ref<GraphHandle>
  viewportRef?: Ref<GraphViewportHandle>
  centreNodeId?: string
  /** Refit after setup or when this key changes. */
  fitKey?: string | number
  /** Decorative React content keyed by node ID. Set each node's labelLeadingSpace to reserve room. */
  labelContent?: ReadonlyMap<string, ReactNode>
  className?: string
  style?: CSSProperties
  'aria-label'?: string
}

export function Graphene({
  ref, viewportRef, centreNodeId, fitKey, labelContent, className, style, 'aria-label': label,
  onLabelPlacements, ...options
}: GrapheneProps) {
  const container = useRef<HTMLDivElement>(null)
  const engine = useRef<GrapheneCore | null>(null)
  const elements = useRef(new Map<string, HTMLSpanElement>())
  const visible = useRef(new Set<string>())
  const scratch = useRef(new Set<string>())
  const placements = useCallback((labels: readonly GraphLabelPlacement[]) => {
    const next = scratch.current
    next.clear()
    for (const { id, x, y, opacity } of labels) {
      const element = elements.current.get(id)
      if (!element) continue
      element.style.transform = `translate(${x}px, ${y}px) translateY(-50%)`
      element.style.opacity = String(opacity)
      element.style.visibility = 'visible'
      next.add(id)
    }
    for (const id of visible.current) {
      if (!next.has(id)) elements.current.get(id)?.style.setProperty('visibility', 'hidden')
    }
    scratch.current = visible.current
    visible.current = next
    onLabelPlacements?.(labels)
  }, [onLabelPlacements])

  useLayoutEffect(() => () => {
    engine.current?.dispose()
    engine.current = null
  }, [])

  useLayoutEffect(() => {
    if (!container.current) return
    const config = { ...options, onLabelPlacements: labelContent || onLabelPlacements ? placements : undefined }
    try {
      if (engine.current) engine.current.configure(config)
      else engine.current = new GrapheneCore(container.current, config)
    } catch (error) {
      if (!options.onError) throw error
      options.onError(error)
    }
  })
  useLayoutEffect(() => {
    if (fitKey !== undefined) engine.current?.fit()
  }, [fitKey])
  useLayoutEffect(() => {
    if (labelContent) engine.current?.refreshLabels()
  }, [labelContent])

  useImperativeHandle(ref, () => engine.current!)
  useImperativeHandle(viewportRef, () => ({
    fit: () => engine.current?.fit(),
    centre: () => {
      const id = centreNodeId ?? options.selectedNodeId
      if (id != null) engine.current?.focus(id)
      else engine.current?.fit()
    },
    zoomBy: (factor: number) => {
      const graph = engine.current
      if (graph && factor > 0 && Number.isFinite(factor)) graph.setCamera({ distance: graph.getCamera().distance / factor })
    },
    reveal: id => engine.current?.focus(id),
  }), [centreNodeId, options.selectedNodeId])

  return <div
    ref={container}
    className={className}
    tabIndex={0}
    role="region"
    aria-label={label ?? 'Interactive graph'}
    style={{ width: '100%', height: '100%', ...style, position: 'relative', overflow: 'hidden', touchAction: 'none' }}
  >
    {labelContent && <div aria-hidden style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 1 }}>
      {[...labelContent].map(([id, content]) => <span key={id}
        ref={element => {
          if (element) elements.current.set(id, element)
          else elements.current.delete(id)
        }}
        style={{ position: 'absolute', top: 0, left: 0, visibility: 'hidden', display: 'flex' }}
      >{content}</span>)}
    </div>}
  </div>
}

export {
  Graphene as GraphVisualisation,
  /** @deprecated Use GraphVisualisation. */
  Graphene as GraphVisualization,
}
export type GraphVisualisationProps = GrapheneProps
/** @deprecated Use GraphVisualisationProps. */
export type GraphVisualizationProps = GrapheneProps
