import { useImperativeHandle, useLayoutEffect, useRef } from 'react'
import type { CSSProperties, Ref } from 'react'
import { GrapheneCore } from './engine.js'
import type { GraphHandle, GraphOptions } from './types.js'

export interface GrapheneProps extends GraphOptions {
  ref?: Ref<GraphHandle>
  className?: string
  style?: CSSProperties
  'aria-label'?: string
}

export function Graphene({ ref, className, style, 'aria-label': label, ...options }: GrapheneProps) {
  const container = useRef<HTMLDivElement>(null)
  const engine = useRef<GrapheneCore | null>(null)

  useLayoutEffect(() => () => {
    engine.current?.dispose()
    engine.current = null
  }, [])

  useLayoutEffect(() => {
    if (!container.current) return
    try {
      if (engine.current) engine.current.configure(options)
      else engine.current = new GrapheneCore(container.current, options)
    } catch (error) {
      if (!options.onError) throw error
      options.onError(error)
    }
  })

  useImperativeHandle(ref, () => engine.current!)

  return <div
    ref={container}
    className={className}
    tabIndex={0}
    role="region"
    aria-label={label ?? 'Interactive graph'}
    style={{ width: '100%', height: '100%', ...style, position: 'relative', overflow: 'hidden', touchAction: 'none' }}
  />
}
