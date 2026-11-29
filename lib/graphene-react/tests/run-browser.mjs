import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'
import { verifyBillboards } from './billboards.browser.mjs'

const base = process.env.GRAPH_BASE_URL ?? 'http://127.0.0.1:5187'
const fixture = '/tests/browser.html'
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

const dev = localServer ? await serve(base + fixture, ['--host', '127.0.0.1', '--port', '5187', '--strictPort']) : null
let browser
try {
  browser = await chromium.launch({
    ...(process.env.GRAPH_CHROME_CHANNEL ? { channel: process.env.GRAPH_CHROME_CHANNEL } : {}),
    args: process.platform === 'darwin' ? ['--enable-gpu', '--use-angle=metal'] : ['--enable-unsafe-swiftshader'],
  })
  const open = async (fallback = false) => {
    const page = await browser.newPage({ viewport: { width: 1200, height: 800 } })
    if (fallback) await page.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function(type, ...args) {
        return type.startsWith('webgl') ? null : original.call(this, type, ...args)
      }
    })
    await page.goto(base + fixture)
    await page.waitForFunction(() => Boolean(window.testGraph))
    return page
  }

  for (const backend of ['webgl', 'canvas']) {
    const page = await open(backend === 'canvas')
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    const result = await page.evaluate(async () => {
      const { host, open, until } = window.testGraph
      const collapsed = []
      const signalById = new Map()
      const nodes = [
        { id: 'root', position: [0, -8, 0], children: [{ id: 'a', position: [0, 0, 0] }, { id: 'b', position: [12, 7, 3] }] },
        { id: 'other', position: [-12, 7, 0] }, { id: 'lazy', position: [12, -7, 0], hasChildren: true },
      ]
      const { graph } = open({
        nodes,
        edges: [{ id: 'a-other', source: 'a', target: 'other', directed: true, width: 2 },
          { id: 'loop', source: 'a', target: 'a' }, { id: 'reverse', source: 'other', target: 'a' }],
        initialCollapsed: ['root'],
        dimension: '2d', layout: 'external', effects: { transitions: false },
        onNodeExpand(node, signal) {
          signalById.set(node.id, signal)
          if (node.id === 'lazy') return Promise.resolve({ upsertNodes: [{ id: 'loaded', parentId: 'lazy', position: [15, -10, 3] }] })
        },
        onNodeCollapse(node) { collapsed.push(node.id) },
        onNodeSelect(node, ids) { window.lastSelection = [node?.id, ids] },
      })
      const read = () => graph.getStats()
      const wait = (nodes, edges) => until(read, stats => !stats.layoutPending &&
        stats.visibleNodes === nodes && (edges === undefined || stats.visibleEdges === edges))
      const initial = await wait(3, 2)
      for (let repeat = 0; repeat < 3; repeat++) {
        await graph.expand('root')
        await wait(5, 3)
        graph.collapse('root')
        await wait(3, 2)
      }
      await graph.expand('root')
      graph.select('a')
      await wait(5, 3)
      graph.setCamera({ target: [0, 0, 0], distance: 60 }, false)
      await new Promise(requestAnimationFrame)
      await new Promise(requestAnimationFrame)
      const rect = host.getBoundingClientRect()
      window.pickPoint = [rect.width / 2, rect.height / 2]
      window.verifyGraph = graph
      window.verifyWait = wait
      return { initial, collapsed, signal: signalById.has('root'), camera: graph.getCamera() }
    })
    assert.equal(result.initial.backend, backend)
    assert.deepEqual(result.collapsed, ['root', 'root', 'root'])
    assert.equal(result.signal, true)
    const [x, y] = await page.evaluate(() => window.pickPoint)
    await page.mouse.click(x, y)
    assert.deepEqual(await page.evaluate(() => window.lastSelection), ['a', ['a']])
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + 52, y + 20, { steps: 3 })
    await page.mouse.up()
    await page.mouse.click(x + 52, y + 20)
    assert.deepEqual(await page.evaluate(() => window.lastSelection), ['a', ['a']])
    await page.mouse.wheel(0, -150)
    await page.waitForFunction(distance => window.verifyGraph.getCamera().distance < distance, result.camera.distance)
    await page.evaluate(async () => {
      const graph = window.verifyGraph
      const wait = window.verifyWait
      const camera = graph.getCamera()
      graph.update({ upsertNodes: [{ id: 'incremental', position: [1, 2, 3] }] })
      await wait(6, 3)
      if (JSON.stringify(camera) !== JSON.stringify(graph.getCamera())) throw new Error('Update moved camera')
      await graph.expand('lazy')
      await wait(7, 3)
      graph.setDimension('3d')
      await wait(7, 3)
      graph.setLayout('spherical')
      await window.testGraph.until(() => graph.getStats(), stats => !stats.layoutPending)
      if (JSON.stringify(camera) !== JSON.stringify(graph.getCamera())) throw new Error('Dimension switch moved camera target')
    })
    if (backend === 'webgl') {
      const lost = await page.evaluate(() => {
        const gl = document.querySelector('[data-graph-surface=webgl]').getContext('webgl2')
        window.contextLoss = gl?.getExtension('WEBGL_lose_context')
        window.contextLoss?.loseContext()
        return Boolean(window.contextLoss)
      })
      assert.ok(lost, 'Chromium exposes WEBGL_lose_context')
      await page.waitForFunction(() => window.verifyGraph.getStats().backend === 'canvas')
      await page.evaluate(() => window.contextLoss.restoreContext())
      await page.waitForFunction(() => window.verifyGraph.getStats().backend === 'webgl')
      await page.evaluate(async () => {
        const graph = window.verifyGraph
        graph.setDimension('2d')
        await window.testGraph.until(() => graph.getStats(), stats => !stats.layoutPending)
      })
      assert.equal(await page.evaluate(() => document.querySelector('[data-graph-surface=webgl]').getContext('webgl2').getError()), 0)
    }
    await page.evaluate(() => {
      window.verifyGraph.dispose()
      window.verifyGraph.dispose()
    })
    assert.equal(await page.locator('#graph canvas').count(), 0)
    await page.evaluate(async () => {
      const { open, until } = window.testGraph
      const left = { id: 'left', position: [-12, 0, 0] }
      const right = { id: 'right', position: [12, 0, 0] }
      const nodes = [left, right, { id: 'lazy', hasChildren: true, position: [0, -10, 0] }]
      const edges = [
        { id: 'first', source: 'left', target: 'right', width: 2 },
        { id: 'second', source: 'left', target: 'right', width: 2 },
      ]
      let resolveChildren
      let lazySignal
      const options = {
        nodes, edges, dimension: '2d', layout: 'external', edgeBudget: 1,
        effects: { transitions: false },
        onEdgeSelect: edge => { window.lastEdge = edge?.id },
        onNodeExpand: (_node, signal) => {
          lazySignal = signal
          return new Promise(resolve => { resolveChildren = resolve })
        },
      }
      const { graph } = open(options)
      const ready = () => until(() => graph.getStats(), stats =>
        !stats.layoutPending && stats.visibleNodes === 3 && stats.visibleEdges === 1)
      await ready()
      const pending = graph.expand('lazy')
      graph.configure({ ...options, nodes: [...nodes] })
      if (!lazySignal.aborted) throw new Error('Replaced graph did not cancel lazy load')
      resolveChildren({ upsertNodes: [{ id: 'stale', parentId: 'lazy' }] })
      await pending
      await ready()
      graph.selectEdge('second')
      await ready()
      graph.setCamera({ target: [0, 0, 0], distance: 60 }, false)
      await new Promise(requestAnimationFrame)
      window.lastEdge = null
      window.edgeGraph = graph
    })
    await page.mouse.click(x, y)
    assert.equal(await page.evaluate(() => window.lastEdge), 'second')
    await page.evaluate(() => window.edgeGraph.dispose())
    assert.equal(await page.locator('#graph canvas').count(), 0)
    const initialAzimuth = await page.evaluate(async () => {
      const { open, until } = window.testGraph
      const { graph } = open({
        nodes: [{ id: 'left', position: [-12, 0, 0] }, { id: 'right', position: [12, 0, 0] }],
        edges: [{ id: 'edge', source: 'left', target: 'right' }],
        dimension: '3d', layout: 'external', effects: { transitions: false, trails: true },
      })
      await until(() => graph.getStats(), stats => stats.visibleNodes === 2)
      graph.addActivity({ id: 'orb', edgeId: 'edge', duration: 60000 })
      window.orbitGraph = graph
      return graph.getCamera().azimuth
    })
    await page.waitForFunction(() => window.orbitGraph.activityFrame[0]?.progress > 0)
    await page.mouse.move(30, 30)
    await page.mouse.down()
    await page.mouse.move(70, 45)
    await page.waitForFunction(azimuth => window.orbitGraph.getCamera().azimuth !== azimuth, initialAzimuth)
    const readActivity = () => page.evaluate(() => window.orbitGraph.activityFrame[0])
    const paused = await readActivity()
    await page.mouse.move(110, 55, { steps: 4 })
    await page.evaluate(async () => {
      for (let frame = 0; frame < 4; frame++) await new Promise(requestAnimationFrame)
    })
    assert.deepEqual(await readActivity(), paused, 'Orb and trail stay fixed during an orbit drag')
    await page.mouse.up()
    await page.waitForFunction(progress => window.orbitGraph.activityFrame[0]?.progress > progress, paused.progress)
    await page.evaluate(() => window.orbitGraph.dispose())
    for (const theme of ['dark', 'light']) await verifyBillboards(page, backend, theme)
    await page.evaluate(async () => {
      const { open, until } = window.testGraph
      const originalWorker = window.Worker
      let workerStarts = 0
      let workerCompletions = 0
      window.Worker = class extends originalWorker {
        constructor(...args) {
          super(...args)
          workerStarts++
          this.addEventListener('message', event => {
            if (event.data.done) workerCompletions++
          })
        }
      }
      let graph
      try {
        const nodes = [
          { id: 'core', spatialRole: 'core' },
          { id: 'module', parentId: 'core' },
          { id: 'task', parentId: 'module', type: 'task' },
          { id: 'label', attribute: true },
        ]
        const edges = [
          { id: 'work', source: 'module', target: 'task', type: 'dependency' },
          { id: 'tag', source: 'task', target: 'label', type: 'label' },
        ]
        const options = { nodes, edges, effects: { transitions: false } }
        graph = open(options).graph
        const ready = nodeCount => until(() => graph.getStats(), stats =>
          !stats.layoutPending && stats.visibleNodes === nodeCount)
        await ready(4)
        const position = id => {
          graph.focus(id)
          return graph.getCamera().target
        }
        const radius = id => Math.hypot(...position(id))
        const ordinaryRadius = radius('task')
        if (radius('core') > 1e-4) throw new Error('Declared core did not stay at the centre')
        graph.fit()
        await ready(4)
        const before = workerStarts
        if (!workerCompletions) throw new Error('Packaged layout worker did not complete')
        const appearance = { colorBy: () => '#ffffff', groupBy: node => node.type, sizeBy: () => 2 }
        graph.configure({ ...options, appearance, highlightDepth: 2 })
        await ready(4)
        graph.configure({ ...options, appearance, filters: { showAttributeNodes: false, edge: edge => edge.type === 'dependency' } })
        await ready(3)
        if (graph.getStats().visibleEdges !== 1) throw new Error('Filtered relationship remained visible')
        graph.configure({ ...options, appearance, filters: { edge: edge => edge.type === 'label' } })
        await ready(4)
        const cameraBeforeActivity = graph.getCamera()
        graph.addActivity({ id: 'hidden-activity', edgeId: 'work', duration: 100 })
        graph.followActivity('hidden-activity')
        await new Promise(requestAnimationFrame)
        await new Promise(requestAnimationFrame)
        if (JSON.stringify(graph.getCamera()) !== JSON.stringify(cameraBeforeActivity)) {
          throw new Error('Filtered relationship remained active')
        }
        graph.followActivity(null)
        graph.configure({ ...options, appearance })
        await ready(4)
        if (workerStarts !== before) throw new Error('Display changes started a layout worker')
        if (Math.abs(radius('task') - ordinaryRadius) > 1e-4) throw new Error('Display changes moved the task')
        graph.fit()
        graph.update({ upsertNodes: [{ id: 'task', anomaly: { outline: '#fb7185' } }] })
        await until(() => graph.getStats(), stats => !stats.layoutPending)
        if (radius('task') <= ordinaryRadius * 1.12) throw new Error('Marked anomaly stayed inside the constellation')
        graph.fit()
        graph.update({ upsertNodes: [{ id: 'task', anomaly: false }] })
        await until(() => graph.getStats(), stats => !stats.layoutPending)
        if (Math.abs(radius('task') - ordinaryRadius) > ordinaryRadius * 0.2) {
          throw new Error('Unmarked anomaly did not return to the ordinary shell')
        }
      } finally {
        graph?.dispose()
        window.Worker = originalWorker
      }
    })
    assert.deepEqual(errors, [])
    await page.close()
    console.log(`PASS ${backend} browser lifecycle, picking, dragging, zoom, camera continuity, billboards, filtering and anomaly updates`)
  }
} finally {
  await browser?.close()
  dev?.kill()
}
