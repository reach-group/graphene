import { test, expect } from 'bun:test'
import { GraphModel } from '../src/model.ts'
import { computeLayout, createLayoutInput, layoutTransfers } from '../src/layout.ts'

test('normalises deep containment and rejects only containment cycles', () => {
  let root = { id: 'last' }
  for (let i = 15_000; i >= 0; i--) root = { id: String(i), children: [root] }
  const model = new GraphModel([root], [
    { id: 'forward', source: '0', target: 'last' },
    { id: 'back', source: 'last', target: '0' },
    { id: 'self', source: '0', target: '0' },
  ])
  expect(model.nodeById.size).toBe(15_002)
  expect(model.nodeById.get('last').parentId).toBe('15000')
  expect(model.adjacency.get('0').map(edge => edge.id)).toEqual(['forward', 'back', 'self'])
  expect(model.visible(new Set(), new Set(['last']), 4, 10).nodes[0].id).toBe('last')
  expect(() => model.update({ upsertNodes: [{ id: '0', parentId: 'last' }] })).toThrow(/cycle/i)
  expect(model.nodeById.get('0').parentId).toBeUndefined()
})

test('preserves direct multiedges and folds hidden directed relationships by endpoint and type', () => {
  const model = new GraphModel([
    { id: 'a', children: [{ id: 'a1' }, { id: 'a2' }] },
    { id: 'b', children: [{ id: 'b1' }] },
  ], [
    { id: 'one', source: 'a1', target: 'b1', directed: true, weight: 2 },
    { id: 'two', source: 'a2', target: 'b1', directed: true, weight: 3 },
    { id: 'reverse', source: 'b1', target: 'a1', directed: true },
    { id: 'direct', source: 'a', target: 'b', directed: true },
    { id: 'direct2', source: 'a', target: 'b', directed: true },
    { id: 'internal', source: 'a1', target: 'a2' },
    { id: 'self', source: 'b', target: 'b' },
  ])
  for (let i = 0; i < 12; i++) {
    expect(model.visible(new Set(), new Set(), 10, 20).edges).toHaveLength(7)
    const { nodes, edges } = model.visible(new Set(['a', 'b']), new Set(), 10, 20)
    expect(nodes.map(node => node.id)).toEqual(['a', 'b'])
    expect(edges).toHaveLength(5)
    expect(edges.find(edge => edge.members.includes('one'))).toMatchObject({
      source: 'a', target: 'b', directed: true, weight: 5, members: ['one', 'two'],
    })
    expect(edges.find(edge => edge.members.includes('reverse'))).toMatchObject({ source: 'b', target: 'a' })
  }
})

test('retains unresolved links for lazy loads and removes incident links on deletion', () => {
  const model = new GraphModel([{ id: 'a', hasChildren: true }], [{ id: 'link', source: 'a', target: 'b' }])
  expect(model.visible(new Set(), new Set(), 10, 10).edges).toHaveLength(0)
  model.update({ upsertNodes: [{ id: 'b', parentId: 'a' }] })
  expect(model.children.get('a')).toEqual(['b'])
  expect(model.visible(new Set(), new Set(), 10, 10).edges.map(edge => edge.id)).toEqual(['link'])
  model.update({ removeNodeIds: ['a'] })
  expect(model.nodeById.has('b')).toBe(true)
  expect(model.edgesById.size).toBe(0)
})

test('keeps selected endpoints and relationships ahead of the visibility budget', () => {
  const model = new GraphModel(
    Array.from({ length: 100 }, (_, i) => ({ id: String(i) })),
    [{ id: 'early', source: '0', target: '1' }, { id: 'late', source: '98', target: '99' }],
  )
  const view = model.visible(new Set(), new Set(['99']), 3, 1)
  expect(view.nodes.map(node => node.id).slice(0, 2)).toEqual(['99', '98'])
  expect(view.edges.map(edge => edge.id)).toEqual(['late'])
})

test('prioritises a focused subtree and an explicit relationship when budgets are tight', () => {
  const model = new GraphModel([
    { id: 'first', children: Array.from({ length: 20 }, (_, i) => ({ id: `early-${i}` })) },
    { id: 'focused', children: [{ id: 'late-child' }] },
  ], [
    { id: 'usual-edge', source: 'focused', target: 'first' },
    { id: 'selected-edge', source: 'focused', target: 'first' },
  ])
  const view = model.visible(new Set(), new Set(['focused']), 5, 1, 'selected-edge')
  expect(view.nodes.map(node => node.id)).toEqual(['focused', 'first', 'late-child', 'early-0', 'early-1'])
  expect(view.edges.map(edge => edge.id)).toEqual(['selected-edge'])
})

const nodes = Array.from({ length: 24 }, (_, index) => ({
  id: String(index), groupId: String(index % 3), parentId: index >= 3 ? String(index % 3) : undefined,
  position: [index + 5, -index, index * 2],
}))
const view = new GraphModel(nodes, [
  { id: 'e', source: '0', target: '7' },
  { id: 'f', source: '0', target: '10', weight: 2 },
]).visible(new Set(), new Set(), 100, 100)

test('computes deterministic layouts with a flat plane in 2D and independently transferable input buffers', () => {
  for (const dimension of ['2d', '3d']) {
    for (const layout of ['spherical', 'clustered', 'force', 'hierarchical', 'radial', 'external']) {
      const input = createLayoutInput(view, dimension, layout)
      const transfer = layoutTransfers(input)
      expect(transfer.length).toBeGreaterThan(2)
      expect(new Set(transfer).size).toBe(transfer.length)
      expect(() => structuredClone(input, { transfer })).not.toThrow()
      const fresh = createLayoutInput(view, dimension, layout)
      const steps = []
      const first = computeLayout(fresh, step => steps.push(step))
      expect(first).toEqual(computeLayout(createLayoutInput(view, dimension, layout)))
      expect(first.length).toBe(nodes.length * 3)
      expect([...first].every(Number.isFinite)).toBe(true)
      if (dimension === '2d') expect(first.filter((_, i) => i % 3 === 2).every(z => z === 0)).toBe(true)
      if (layout === 'force') expect(steps.length).toBeGreaterThan(1)
      if (layout === 'external') expect(first[0]).toBe(5)
    }
  }
})

test('uses warm positions in the initial worker snapshot and honours pinned positions', () => {
  const warm = new Map([['0', [44, 60, 23]]])
  const pinned = new Map([['1', [31, 62, 93]]])
  const input = createLayoutInput(view, '3d', 'spherical', warm, pinned)
  const steps = []
  const positions = computeLayout(input, step => steps.push(Array.from(step)))
  expect(steps[0].slice(0, 6)).toEqual([44, 60, 23, 31, 62, 93])
  expect(Array.from(positions.slice(3, 6))).toEqual([31, 62, 93])
})

test('places connected hubs inside the sphere and keeps ordinary seed points on the shell', () => {
  const group = Array.from({ length: 20 }, (_, i) => ({ id: String(i) }))
  const edges = group.slice(1, 12).map(node => ({ id: node.id, source: '0', target: node.id }))
  const model = new GraphModel(group, edges)
  let initial
  computeLayout(createLayoutInput(model.visible(new Set(), new Set(), 20, 20), '3d', 'spherical'),
    step => { initial ??= step })
  const norm = id => Math.hypot(...initial.slice(id * 3, id * 3 + 3))
  expect(norm(0)).toBeLessThan(norm(1) * 0.7)
  expect(norm(1)).toBeCloseTo(norm(2), 5)
  expect(norm(1)).toBeCloseTo(norm(19), 5)
})

test('provides useful radial spacing on flat graphs', () => {
  const model = new GraphModel(Array.from({ length: 100 }, (_, i) => ({ id: String(i) })))
  const input = createLayoutInput(model.visible(new Set(), new Set(), 100, 0), '2d', 'radial')
  const positions = computeLayout(input)
  const first = input.order[0] * 3
  const second = input.order[1] * 3
  expect(Math.hypot(positions[first] - positions[second], positions[first + 1] - positions[second + 1])).toBeGreaterThan(5.5)
})
