import { GrapheneCore } from '@reach-group/graphene-react/core'
import type { GraphOptions, GraphStats } from '@reach-group/graphene-react/core'

const host = document.querySelector<HTMLElement>('#graph')!
const nextFrame = () => new Promise<number>(requestAnimationFrame)

function open(options: GraphOptions) {
  return { graph: new GrapheneCore(host, options) }
}

async function until(read: () => GraphStats, predicate: (stats: GraphStats) => boolean) {
  const deadline = performance.now() + 30000
  while (performance.now() < deadline) {
    await nextFrame()
    const stats = read()
    if (predicate(stats)) return stats
  }
  throw new Error(`Timed out waiting for graph render: ${JSON.stringify(read())}`)
}

Object.assign(window, { testGraph: { host, open, until } })
