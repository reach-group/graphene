import { describe, expect, test } from 'bun:test'
import { layoutTree } from '../src/tree-layout.ts'

const leaves = Array.from({ length: 15 }, (_, index) => `leaf-${index}`)
const model = {
  root: 'root',
  nodes: new Map([
    ['root', { id: 'root', children: ['branch', 'other'] }],
    ['branch', { id: 'branch', children: leaves }],
    ['other', { id: 'other', children: ['root', 'missing'] }],
    ...leaves.map(id => [id, { id, stack: true }]),
  ]),
}

describe('tree layout', () => {
  for (const direction of ['vertical', 'horizontal']) {
    test(`places boxes without overlap and pages branches in ${direction}`, () => {
      const layout = layoutTree(model, { direction, expanded: new Set(['root', 'branch', 'other']) })
      const entries = [...layout.nodes.values()]
      expect(entries.length).toBe(16)
      expect(entries.find(entry => entry.more)?.more).toEqual({ parent: 'branch', remaining: 3 })
      for (const [index, a] of entries.entries()) {
        for (const b of entries.slice(index + 1)) {
          expect(a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h).toBe(false)
        }
      }
      expect(layout.connectors.length).toBe(entries.length - 1)
    })
  }

  test('stacks vertical leaves and expands a branch up to its controlled limit', () => {
    const layout = layoutTree(model, { limits: new Map([['branch', 15]]) })
    expect(layout.nodes.get('leaf-0').x).toBe(layout.nodes.get('leaf-14').x)
    expect(layout.nodes.get('leaf-0').x).toBeGreaterThan(layout.nodes.get('branch').x)
    expect(layout.nodes.get('leaf-14').y).toBeGreaterThan(layout.nodes.get('leaf-0').y)
  })

  test('supports collapsed and empty trees', () => {
    expect([...layoutTree(model, { expanded: new Set() }).nodes.keys()]).toEqual(['root'])
    expect(layoutTree({ root: '', nodes: new Map() }).nodes.size).toBe(0)
  })
})
