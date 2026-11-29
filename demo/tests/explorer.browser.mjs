import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { setTimeout } from 'node:timers/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const base = process.env.GRAPH_DEMO_URL ?? 'http://127.0.0.1:5188'
const server = process.env.GRAPH_DEMO_URL ? null : spawn(process.execPath, [
  fileURLToPath(import.meta.resolve('vite/package.json')).replace(/package\.json$/, 'bin/vite.js'),
  'preview', '--host', '127.0.0.1', '--port', '5188', '--strictPort',
], { stdio: 'inherit' })

let browser
try {
  const deadline = Date.now() + 10000
  for (;;) {
    if (await fetch(base).then(response => response.ok, () => false)) break
    if (Date.now() >= deadline) throw new Error('Demo preview failed to start')
    await setTimeout(100)
  }

  browser = await chromium.launch({
    args: process.platform === 'darwin' ? ['--enable-gpu', '--use-angle=metal'] : ['--enable-unsafe-swiftshader'],
  })
  for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 760 }]) {
    const docs = await browser.newPage({ viewport, colorScheme: 'dark', permissions: ['clipboard-read', 'clipboard-write'] })
    await docs.goto(base)
    await docs.getByRole('heading', { name: 'Interactive graphs for React' }).waitFor()
    if (process.env.GRAPH_SCREENSHOT_DIR) {
      await docs.screenshot({ path: join(process.env.GRAPH_SCREENSHOT_DIR, `docs-${viewport.width}.png`) })
    }
    const preview = docs.getByRole('region', { name: 'Visualisation preview' })
    await preview.locator('canvas').first().waitFor()
    await docs.getByRole('button', { name: '2D', exact: true }).click()
    assert.equal(await docs.getByRole('button', { name: '2D', exact: true }).getAttribute('aria-pressed'), 'true')
    await docs.getByRole('group', { name: 'Preview renderer' }).getByRole('button', { name: 'Tree Graph', exact: true }).click()
    const tree = docs.getByRole('tree', { name: 'Tree Graph preview' })
    await tree.getByRole('treeitem', { name: 'Launch', exact: true }).waitFor()
    await docs.getByRole('button', { name: 'Horizontal', exact: true }).click()
    await docs.getByRole('button', { name: 'Fit preview' }).click()
    assert.equal(await docs.getByRole('button', { name: 'Horizontal', exact: true }).getAttribute('aria-pressed'), 'true')
    await docs.getByRole('button', { name: 'Copy install command' }).click()
    assert.match(await docs.evaluate(() => navigator.clipboard.readText()), /npm install @reach-group\/graphene-react/)
    await docs.getByRole('link', { name: 'Browse the API' }).click()
    await docs.getByRole('heading', { name: 'API reference' }).waitFor()
    assert.equal(await docs.evaluate(() => document.documentElement.scrollWidth), viewport.width)
    await docs.getByRole('link', { name: 'Open playground', exact: true }).click()
    await docs.getByRole('tree', { name: 'Hierarchy graph' }).waitFor()
    await docs.getByRole('link', { name: 'Documentation', exact: true }).click()
    await docs.getByRole('heading', { name: 'Interactive graphs for React' }).waitFor()
    await docs.close()
    console.log(`PASS documentation with embedded previews at ${viewport.width}px`)
  }
  for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 660 }, { width: 320, height: 480 }]) {
    const page = await browser.newPage({ viewport, colorScheme: 'dark', hasTouch: viewport.width < 500 })
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.goto(base + "#visualisation")
    await page.getByRole('heading', { name: 'Atlas Checkout' }).waitFor()
    const graph = page.getByRole('region', { name: 'Interactive graph' })
    const settings = page.getByRole('button', { name: 'Graph settings' })
    const sidebar = page.locator('#graph-configuration')
    assert.equal(await sidebar.isVisible(), false)
    assert.equal(await page.locator('main').evaluate(element => getComputedStyle(element).backgroundColor), 'rgb(0, 0, 0)')
    assert.equal(await graph.evaluate(element => element.clientWidth), viewport.width)
    assert.ok(await graph.evaluate(element => element.clientHeight) > viewport.height * .8)
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), viewport.width)

    await page.getByText('482 nodes visible', { exact: true }).waitFor()
    await page.getByText('Arranging graph…').waitFor({ state: 'hidden' })
    if (process.env.GRAPH_SCREENSHOT_DIR) {
      await page.screenshot({ path: join(process.env.GRAPH_SCREENSHOT_DIR, `dark-${viewport.width}.png`) })
    }
    await page.getByRole('button', { name: 'Use light theme' }).click()
    // The theme switch runs inside a view transition, so the DOM updates a frame later.
    await page.waitForFunction(() => getComputedStyle(document.querySelector('main')).backgroundColor === 'rgb(255, 255, 255)')
    await page.reload()
    await page.getByRole('button', { name: 'Use dark theme' }).waitFor()
    await page.getByText('482 nodes visible', { exact: true }).waitFor()
    await page.getByText('Arranging graph…').waitFor({ state: 'hidden' })
    const canvas = graph.locator('canvas').first()
    assert.ok(await canvas.isVisible())
    if (process.env.GRAPH_SCREENSHOT_DIR) {
      await page.screenshot({ path: join(process.env.GRAPH_SCREENSHOT_DIR, `light-${viewport.width}.png`) })
    }

    await settings.click()
    await page.getByRole('checkbox', { name: 'Show attribute nodes', exact: true }).check()
    await page.getByText('500 nodes visible', { exact: true }).waitFor()
    await page.getByText('Filters', { exact: true }).click()
    await page.getByRole('checkbox', { name: 'Show priority nodes', exact: true }).uncheck()
    await page.getByText('496 nodes visible', { exact: true }).waitFor()
    await page.getByLabel('Colour by', { exact: true }).selectOption('priority')
    await page.getByRole('button', { name: '2-hop links' }).click()
    await page.keyboard.press('Escape')
    assert.equal(await sidebar.isVisible(), false)
    await page.getByRole('button', { name: 'Switch to 2D' }).click()
    await page.getByText('Clustered force layout', { exact: true }).waitFor({ state: 'attached' })
    await page.getByRole('button', { name: 'Fit view' }).click()
    await page.getByRole('button', { name: 'Groups and anomalies' }).click()
    await page.getByRole('button', { name: /Experience/ }).click()
    await page.getByRole('region', { name: 'Selection details' }).waitFor()
    await page.getByRole('button', { name: 'Clear selection' }).click()
    await page.getByLabel('Dataset', { exact: true }).selectOption('software')
    await page.getByRole('heading', { name: 'Software dependencies' }).waitFor()
    await page.getByRole('button', { name: 'Use dark theme' }).click()
    await page.reload()
    await page.getByRole('button', { name: 'Use light theme' }).waitFor()
    assert.deepEqual(errors, [])
    await page.close()
    console.log(`PASS demo at ${viewport.width} × ${viewport.height}`)
  }
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, colorScheme: 'dark' })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  // Links using the previous spelling still open the playground.
  await page.goto(base + "#visualization")
  await page.getByRole('region', { name: 'Graph visualisation' }).waitFor()
  await page.goto(base + "#visualisation")
  await page.getByRole('button', { name: 'Graph settings' }).click()
  await page.getByRole('checkbox', { name: 'Custom label content' }).check()
  const label = page.locator('.graph-demo__label-dot')
  await label.waitFor()
  const labelTransform = await label.locator('..').evaluate(element => element.style.transform)
  assert.match(labelTransform, /^translate\(/)
  await page.getByRole('checkbox', { name: 'Custom label content' }).uncheck()
  await label.waitFor({ state: 'detached' })

  await page.getByRole('navigation', { name: 'Demos' }).getByRole('link', { name: 'Tree Graph' }).click()
  const tree = page.getByRole('tree', { name: 'Hierarchy graph' })
  const root = tree.getByRole('treeitem', { name: 'Library', exact: true })
  const design = tree.getByRole('treeitem', { name: 'Design', exact: true })
  await root.focus()
  await root.press('ArrowDown')
  assert.equal(await design.getAttribute('aria-selected'), 'true')
  assert.equal(await design.evaluate(element => element === document.activeElement), true)
  await design.press('Space')
  assert.equal(await design.getAttribute('aria-expanded'), 'false')
  await design.press('Space')
  assert.equal(await design.getAttribute('aria-expanded'), 'true')
  const more = tree.getByRole('treeitem', { name: 'Show more · 4 hidden', exact: true }).first()
  await more.click()
  await tree.getByRole('treeitem', { name: 'Design 8', exact: true }).waitFor()
  await page.getByRole('button', { name: 'Tree settings' }).click()
  await page.getByLabel('Layout', { exact: true }).selectOption('horizontal')
  await page.getByRole('checkbox', { name: 'Show relationships' }).check()
  assert.equal(await tree.locator('path[marker-end]').count(), 1)
  await page.getByRole('checkbox', { name: 'Custom node content' }).check()
  await tree.getByText('8 entries', { exact: true }).first().waitFor()
  await page.getByRole('button', { name: 'Use light theme' }).click()
  await tree.evaluate(element => new Promise(resolve => {
    const check = () => getComputedStyle(element).backgroundColor === 'rgb(255, 255, 255)' ? resolve() : requestAnimationFrame(check)
    check()
  }))
  await page.getByRole('navigation', { name: 'Demos' }).getByRole('link', { name: 'Visualisation' }).click()
  await page.getByRole('region', { name: 'Interactive graph' }).waitFor()
  assert.deepEqual(errors, [])
  await page.close()
  console.log('PASS both renderer entry points, custom content, tree keyboard navigation, paging, layout and theme')

} finally {
  await browser?.close()
  server?.kill()
}
