import { spawn } from 'node:child_process'
import { readFile, readdir, writeFile } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'
import os from 'node:os'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const base = process.env.GRAPH_BASE_URL ?? 'http://127.0.0.1:5190'
const fixture = '/tests/benchmark.html'
const localServer = !process.env.GRAPH_BASE_URL

async function serve(url, args) {
  const proc = spawn(process.execPath, [fileURLToPath(import.meta.resolve('vite/package.json')).replace(/package\.json$/, 'bin/vite.js'), ...args], { stdio: 'ignore' })
  const deadline = Date.now() + 10000
  while (Date.now() < deadline) {
    try {
      if ((await fetch(url)).ok) return proc
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  proc.kill()
  throw new Error(`Vite unreachable at ${url}`)
}

const dev = localServer ? await serve(base + fixture, ['--host', '127.0.0.1', '--port', '5190', '--strictPort', '--bypass-lock']) : null
let browser
try {
  browser = await chromium.launch({
    ...(process.env.GRAPH_CHROME_CHANNEL ? { channel: process.env.GRAPH_CHROME_CHANNEL } : {}),
    args: process.platform === 'darwin' ? ['--enable-gpu', '--use-angle=metal'] : ['--enable-unsafe-swiftshader'],
  })
  const system = await browser.newBrowserCDPSession()
  const info = await system.send('SystemInfo.getInfo')
  const results = []
  const scenarios = [
    ...[500, 2000, 10000, 50000, 100000].flatMap(count =>
      ['sparse', 'dense'].map(density => [count, density, 'software', '3d'])),
    [100000, 'dense', 'project', '3d'],
    [100000, 'dense', 'project', '2d'],
  ]
  for (const [count, density, scenario, dimension] of scenarios) {
    const page = await browser.newPage({ viewport: { width: 1200, height: 800 } })
    await page.goto(base + fixture)
    await page.waitForFunction(() => typeof window.createBenchmark === 'function')
    const cdp = await page.context().newCDPSession(page)
    await page.evaluate(args => { window.sampleGraph = window.createBenchmark(...args) }, [count, density, scenario, dimension])
    const ready = await page.evaluate(() => window.sampleGraph.ready())
    await cdp.send('HeapProfiler.collectGarbage')
    const memory = await cdp.send('Runtime.getHeapUsage')
    const cpuStart = (await system.send('SystemInfo.getProcessInfo')).processInfo
    const sample = await page.evaluate(() => window.sampleGraph.sample(2))
    const cpuEnd = (await system.send('SystemInfo.getProcessInfo')).processInfo
    const cpuPercent = type => cpuEnd.filter(process => process.type === type).reduce((sum, process) => {
      const previous = cpuStart.find(entry => entry.id === process.id)
      return sum + (previous ? (process.cpuTime - previous.cpuTime) * 100000 / sample.elapsedMs : 0)
    }, 0)
    const construction = await page.evaluate(() => {
      const { indexedEdges, constructionMs, generationMs } = window.sampleGraph
      window.sampleGraph.dispose()
      return { indexedEdges, constructionMs, generationMs }
    })
    const result = {
      count, density, scenario, dimension, ...construction, firstRenderMs: ready.firstRenderMs,
      layoutMs: ready.stats.layoutMs, backend: ready.stats.backend,
      visibleNodes: ready.stats.visibleNodes, visibleEdges: ready.stats.visibleEdges,
      ...sample, rendererCpuPercent: cpuPercent('renderer'), gpuProcessCpuPercent: cpuPercent('GPU'),
      jsHeapMiB: memory.usedSize / 1048576,
      backingStorageMiB: memory.backingStorageSize == null ? null : memory.backingStorageSize / 1048576,
    }
    results.push(result)
    console.log(JSON.stringify(result))
    await page.close()
  }

  const assets = []
  for (const name of (await readdir('dist/assets')).sort()) {
    if (!/\.(js|css)$/.test(name)) continue
    const data = await readFile(`dist/assets/${name}`)
    assets.push({ name, bytes: data.length, gzipBytes: gzipSync(data).length })
  }
  const report = {
    browser: browser.version(), machine: os.cpus()[0].model, platform: os.platform(),
    memoryBytes: os.totalmem(), gpu: info.gpu.devices[0], assets, results,
  }
  await writeFile(new URL('./benchmark-results.json', import.meta.url), JSON.stringify(report, null, 2) + '\n')
} finally {
  await browser?.close()
  dev?.kill()
}
