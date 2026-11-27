/// <reference lib="webworker" />

import { computeLayout } from './layout.js'
import type { LayoutInput, LayoutResult } from './layout.js'

const worker = self as unknown as DedicatedWorkerGlobalScope

worker.onmessage = ({ data }: MessageEvent<LayoutInput>) => {
  const publish = (positions: Float32Array, done: boolean) => {
    const result: LayoutResult = { positions, done }
    worker.postMessage(result, [positions.buffer as ArrayBuffer])
  }
  const positions = computeLayout(data, preview => publish(preview, false))
  publish(positions, true)
}
