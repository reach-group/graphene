import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { PointerEvent } from 'react'
import type { TreeBox, TreeDirection, TreeLayout } from './tree-layout.js'

export interface TreeInteractions {
  pan?: boolean
  zoom?: boolean
  keyboard?: boolean
  minZoom?: number
  maxZoom?: number
}

type View = { x: number; y: number; scale: number; animate?: boolean }
type Point = { x: number; y: number }

export function useTreeViewport(
  layout: TreeLayout, root: string, direction: TreeDirection, fitKey: string | number | undefined,
  interactions: TreeInteractions | undefined, clearSelection: () => void,
) {
  const host = useRef<HTMLDivElement>(null)
  const [{ w, h }, setSize] = useState({ w: 0, h: 0 })
  const [view, setView] = useState<View>({ x: 0, y: 0, scale: 1 })
  const current = useRef(view)
  const pending = useRef<string>(undefined)
  const anchor = useRef<{ id: string; screen: Point; loading: boolean }>(undefined)
  const fitted = useRef<{ key: typeof fitKey; direction: TreeDirection; root: string }>(undefined)
  const fingers = useRef(new Map<number, Point>())
  const pointer = useRef<{ id: number; start: Point; view: View; moved: boolean }>(undefined)
  const pinch = useRef<number>(undefined)
  const min = interactions?.minZoom ?? 0.12
  const max = interactions?.maxZoom ?? 2
  const clamp = useCallback((value: number) => Math.min(max, Math.max(min, value)), [min, max])

  useLayoutEffect(() => {
    const element = host.current!
    function resize() {
      setSize({ w: element.clientWidth, h: element.clientHeight })
    }
    const observer = new ResizeObserver(resize)
    observer.observe(element)
    resize()
    return () => observer.disconnect()
  }, [])

  const move = useCallback((next: View) => {
    current.current = next
    setView(next)
  }, [])
  const zoomAt = useCallback((factor: number, { x, y }: Point, animate = false) => {
    if (!Number.isFinite(factor) || factor <= 0) return
    const before = current.current
    const scale = clamp(before.scale * factor)
    const ratio = scale / before.scale
    move({ scale, x: x - (x - before.x) * ratio, y: y - (y - before.y) * ratio, animate })
  }, [clamp, move])
  const centreBox = useCallback((box: TreeBox, scale: number, animate: boolean) => {
    move({ scale, x: w / 2 - (box.x + box.w / 2) * scale, y: h / 2 - (box.y + box.h / 2) * scale, animate })
  }, [h, move, w])
  const fitScale = useCallback((box: TreeBox, pad: number) =>
    Math.min((w - pad * 2) / Math.max(box.w, 1), (h - pad * 2) / Math.max(box.h, 1)), [h, w])
  const fit = () => centreBox(layout.bounds, clamp(Math.min(1, fitScale(layout.bounds, 48))), true)
  const centre = (id?: string) => {
    const box = layout.nodes.get(id ?? root) ?? layout.nodes.get(root)
    if (box) centreBox(box, current.current.scale, true)
  }
  const reveal = useCallback((id: string) => {
    const box = layout.nodes.get(id)
    if (!box || !w || !h) {
      pending.current = id
      return
    }
    pending.current = undefined
    const { x, y, scale } = current.current
    const left = box.x * scale + x
    const top = box.y * scale + y
    if (scale >= 0.55 && left > 48 && top > 48 && left + box.w * scale < w - 48 && top + box.h * scale < h - 48) return
    centreBox(box, clamp(Math.max(scale, 0.8)), true)
  }, [centreBox, clamp, h, layout, w])

  const pin = useCallback((id: string, loading: boolean) => {
    const box = layout.nodes.get(id)
    if (!box) return
    const { x, y, scale } = current.current
    anchor.current = { id, loading, screen: { x: x + box.x * scale, y: y + box.y * scale } }
  }, [layout])
  useLayoutEffect(() => {
    const pinned = anchor.current
    if (pinned) {
      const box = layout.nodes.get(pinned.id)
      if (!pinned.loading || !box || box.children.length) anchor.current = undefined
      if (box) {
        const { scale } = current.current
        move({ scale, x: pinned.screen.x - box.x * scale, y: pinned.screen.y - box.y * scale })
      }
    }
    if (pending.current !== undefined) reveal(pending.current)
  }, [layout, move, reveal])

  useEffect(() => {
    const box = layout.nodes.get(root)
    if (!w || !h || !box) return
    const previous = fitted.current
    if (previous?.key === fitKey && previous?.root === root && previous?.direction === direction) return
    fitted.current = { key: fitKey, direction, root }
    const bounds = layout.bounds
    const pad = 64
    const scale = clamp(Math.min(1, Math.max(0.7, fitScale(bounds, pad))))
    const across = bounds.w * scale > w - pad * 2 ? box : bounds
    move({
      scale, x: w / 2 - (across.x + across.w / 2) * scale,
      y: bounds.h * scale > h - pad * 2 ? pad - bounds.y * scale : h / 2 - (bounds.y + bounds.h / 2) * scale,
    })
  }, [clamp, direction, fitKey, fitScale, h, layout, move, root, w])

  const panEnabled = interactions?.pan !== false
  const zoomEnabled = interactions?.zoom !== false
  useEffect(() => {
    const element = host.current!
    function wheel(event: WheelEvent) {
      if (event.shiftKey && !event.ctrlKey) {
        if (!panEnabled) return
        event.preventDefault()
        const previous = current.current
        move({ ...previous, x: previous.x - event.deltaY, animate: false })
      } else if (zoomEnabled) {
        event.preventDefault()
        const rect = element.getBoundingClientRect()
        zoomAt(Math.exp(-event.deltaY * (event.ctrlKey ? 0.01 : 0.0015)), {
          x: event.clientX - rect.left, y: event.clientY - rect.top,
        })
      }
    }
    element.addEventListener('wheel', wheel, { passive: false })
    return () => element.removeEventListener('wheel', wheel)
  }, [move, panEnabled, zoomAt, zoomEnabled])

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || (event.target as Element).closest('[data-graphene-tree-node]')) return
    if (fingers.current.size >= 2) return
    event.currentTarget.setPointerCapture(event.pointerId)
    const start = { x: event.clientX, y: event.clientY }
    fingers.current.set(event.pointerId, start)
    if (fingers.current.size === 1) {
      pointer.current = { id: event.pointerId, start, view: current.current, moved: false }
    } else {
      pointer.current = undefined
      const [a, b] = fingers.current.values()
      pinch.current = Math.hypot(a.x - b.x, a.y - b.y)
    }
  }
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!fingers.current.has(event.pointerId)) return
    const point = { x: event.clientX, y: event.clientY }
    fingers.current.set(event.pointerId, point)
    if (fingers.current.size === 2 && zoomEnabled) {
      const [a, b] = fingers.current.values()
      const distance = Math.hypot(a.x - b.x, a.y - b.y)
      const rect = event.currentTarget.getBoundingClientRect()
      if (distance && pinch.current) zoomAt(distance / pinch.current, {
        x: (a.x + b.x) / 2 - rect.left, y: (a.y + b.y) / 2 - rect.top,
      })
      pinch.current = distance
      return
    }
    const drag = pointer.current
    if (!drag || drag.id !== event.pointerId) return
    const dx = point.x - drag.start.x
    const dy = point.y - drag.start.y
    if (!drag.moved && Math.hypot(dx, dy) < 4) return
    drag.moved = true
    if (panEnabled) move({ ...drag.view, x: drag.view.x + dx, y: drag.view.y + dy, animate: false })
  }
  const endPointer = (event: PointerEvent<HTMLDivElement>) => {
    if (!fingers.current.delete(event.pointerId)) return
    pinch.current = undefined
    const drag = pointer.current
    pointer.current = undefined
    if (event.type === 'pointerup' && drag && !drag.moved) clearSelection()
    if (drag?.moved && panEnabled) move({ ...current.current, animate: false })
  }

  return {
    host, view, w, h, fit, centre, reveal, pin,
    zoomBy: (factor: number) => zoomAt(factor, { x: w / 2, y: h / 2 }, true),
    dragging: panEnabled && !!pointer.current?.moved,
    events: { onPointerDown, onPointerMove, onPointerUp: endPointer, onPointerCancel: endPointer, onLostPointerCapture: endPointer },
  }
}
