import assert from 'node:assert/strict'
import { access } from 'node:fs/promises'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { name, exports: entryPoints } = require('../package.json')
const expected = {
  '.': ['Graphene', 'GraphVisualisation', 'GraphVisualization', 'TreeGraph', 'GrapheneCore'],
  './core': ['GrapheneCore'],
  './tree': ['TreeGraph', 'layoutTree'],
  './visualisation': ['Graphene', 'GraphVisualisation', 'GraphVisualization'],
  './visualization': ['Graphene', 'GraphVisualisation', 'GraphVisualization'],
}

for (const [entry, conditions] of Object.entries(entryPoints)) {
  const specifier = name + entry.slice(1)
  for (const loaded of [await import(specifier), require(specifier)]) {
    for (const symbol of expected[entry]) assert.equal(typeof loaded[symbol], 'function', `${entry}: ${symbol}`)
  }
  for (const condition of ['import', 'require']) {
    await access(new URL(conditions[condition].types, new URL('../', import.meta.url)))
  }
}
