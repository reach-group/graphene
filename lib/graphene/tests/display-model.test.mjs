import { test, expect } from 'bun:test'
import { GraphModel, traceRelationships } from '../src/model.ts'

const nodes = [
  { id: 'early', type: 'task' },
  { id: 'attribute', attribute: true },
  { id: 'parent', type: 'group', children: [{ id: 'child', type: 'task' }] },
  { id: 'late', type: 'task', metadata: { active: true } },
  { id: 'last', type: 'task', metadata: { active: true } },
]
const edges = [
  { id: 'hidden-attribute', source: 'attribute', target: 'late' },
  { id: 'inferred', source: 'late', target: 'last', type: 'inferred' },
  { id: 'confirmed', source: 'late', target: 'last', type: 'confirmed' },
  { id: 'nested', source: 'child', target: 'last', type: 'confirmed' },
]

test('applies node and edge filters before allocating the view budgets', () => {
  const model = new GraphModel(nodes, edges)
  const view = model.visible(new Set(), new Set(), 2, 1, 'inferred', {
    node: node => node.metadata?.active === true,
    edge: edge => edge.type === 'confirmed',
  })
  expect(view.nodes.map(node => node.id)).toEqual(['late', 'last'])
  expect(view.edges.map(edge => edge.id)).toEqual(['confirmed'])
  expect(model.nodeById.size).toBe(6)
})

test('treats filtered records separately from collapsed descendants', () => {
  const model = new GraphModel(nodes, edges)
  const view = model.visible(new Set(['parent']), new Set(), 100, 100, null, {
    showAttributeNodes: false, node: node => node.id !== 'child',
  })
  expect(view.nodes.map(node => node.id)).not.toContain('attribute')
  expect(view.edges.flatMap(edge => edge.members)).toEqual(['inferred', 'confirmed'])
})

test('traces visible multiedges and indirect paths up to the requested hops', () => {
  const view = new GraphModel([{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }], [
    { id: 'ab', source: 'a', target: 'b', directed: true },
    { id: 'ba', source: 'b', target: 'a', directed: true },
    { id: 'cb', source: 'c', target: 'b', directed: true },
    { id: 'cd', source: 'c', target: 'd' },
  ]).visible(new Set(), new Set(), 10, 10)
  expect(traceRelationships(view, new Set(['a']), 1)).toEqual({
    nodes: new Set(['a', 'b']), edges: new Set(['ab', 'ba']),
  })
  expect(traceRelationships(view, new Set(['a']), 2)).toEqual({
    nodes: new Set(['a', 'b', 'c']), edges: new Set(['ab', 'ba', 'cb']),
  })
})
