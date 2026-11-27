import { GrapheneCore } from '@reach-group/graphene-react/core'
import type { Dimension, GraphStats } from '@reach-group/graphene-react/core'
import { createSyntheticGraph } from '../src/synthetic'
import type { Density, Scenario } from '../src/synthetic'

const host = document.querySelector<HTMLElement>('#graph')!
const nextFrame = () => new Promise<number>(requestAnimationFrame)

async function until(read: () => GraphStats, predicate: (stats: GraphStats) => boolean) {
  const deadline = performance.now() + 30000
  while (performance.now() < deadline) {
    await nextFrame()
    const stats = read()
    if (predicate(stats)) return stats
  }
  throw new Error(`Timed out waiting for graph render: ${JSON.stringify(read())}`)
}

function createBenchmark(count: number, density: Density, scenario: Scenario, dimension: Dimension) {
  const generationStart = performance.now()
  const input = createSyntheticGraph(scenario, count, density)
  const generationMs = performance.now() - generationStart
  const constructionStart = performance.now()
  const graph = new GrapheneCore(host, {
    nodes: input.nodes, edges: input.edges, dimension, effects: { transitions: false, groupLabels: false },
  })
  const constructionMs = performance.now() - constructionStart
  const read = () => graph.getStats()
  return {
    indexedEdges: input.edges.length,
    constructionMs,
    generationMs,
    async ready() {
      await until(read, stats => stats.visibleNodes > 0)
      const firstRenderMs = performance.now() - generationStart - generationMs
      const stats = await until(read, stats => !stats.layoutPending && stats.visibleNodes > 0)
      return { firstRenderMs, stats }
    },
    async sample(seconds: number) {
      const frameTimes: number[] = []
      const cpuTimes: number[] = []
      const gpuTimes: number[] = []
      const latencies: number[] = []
      const drawCalls: number[] = []
      const center = { clientX: host.clientWidth / 2, clientY: host.clientHeight / 2 }
      const event = (type: string, key: string) => host.dispatchEvent(new KeyboardEvent(type, { key, bubbles: true }))
      let direction = 'd'
      host.focus()
      event('keydown', direction)
      const start = await nextFrame()
      const deadline = start + seconds * 1000
      let last = start
      let nextInput = start + 80
      let nextDirection = start + 240
      while (last < deadline) {
        let dispatchedAt = 0
        if (last >= nextInput) {
          const deltaY = Number(latencies.length % 2 === 0) * 20 - 10
          dispatchedAt = performance.now()
          host.dispatchEvent(new WheelEvent('wheel', { ...center, deltaY, cancelable: true }))
          nextInput = last + 100
        }
        if (last >= nextDirection) {
          event('keyup', direction)
          direction = direction === 'd' ? 'a' : 'd'
          event('keydown', direction)
          nextDirection = last + 240
        }
        const current = await nextFrame()
        if (dispatchedAt) latencies.push(performance.now() - dispatchedAt)
        const stats = graph.getStats()
        frameTimes.push(current - last)
        cpuTimes.push(stats.frameMs)
        drawCalls.push(stats.drawCalls)
        if (stats.gpuMs != null) gpuTimes.push(stats.gpuMs)
        last = current
      }
      event('keyup', direction)
      const percentile = (values: number[], fraction: number) => {
        if (!values.length) return null
        const sorted = [...values].sort((a, b) => a - b)
        return sorted[Math.ceil(sorted.length * fraction) - 1]
      }
      return {
        elapsedMs: last - start,
        fps: frameTimes.length * 1000 / (last - start),
        frameP95Ms: percentile(frameTimes, 0.95),
        cpuFrameP95Ms: percentile(cpuTimes, 0.95),
        gpuFrameP95Ms: percentile(gpuTimes, 0.95),
        interactionP95Ms: percentile(latencies, 0.95),
        drawCalls: Math.max(...drawCalls),
      }
    },
    dispose: () => graph.dispose(),
  }
}

Object.assign(window, { createBenchmark })
