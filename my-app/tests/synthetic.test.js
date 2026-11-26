import { describe, expect, test } from 'bun:test'
import { createSyntheticGraph, scenarios } from '../src/synthetic'

describe('synthetic examples', () => {
  for (const scenario of scenarios.filter(scenario => scenario.id !== 'project')) {
    test(`${scenario.title} has deep containment, cross-group edges and cycles`, () => {
      const { nodes, edges } = createSyntheticGraph(scenario.id, 500)
      const byId = new Map(nodes.map(node => [node.id, node]))
      let cursor = nodes.at(-1)
      let depth = 0
      while (cursor?.parentId) {
        cursor = byId.get(cursor.parentId)
        depth += 1
      }
      expect(nodes).toHaveLength(500)
      expect(depth).toBeGreaterThan(4)
      expect(edges.some(edge => edge.source === edge.target)).toBe(true)
      expect(edges.some(edge => byId.get(edge.source)?.groupId !== byId.get(edge.target)?.groupId)).toBe(true)
      const directedPairs = new Set(edges.filter(edge => edge.directed).map(edge => `${edge.source}:${edge.target}`))
      expect(edges.some(edge => edge.directed && edge.source !== edge.target && directedPairs.has(`${edge.target}:${edge.source}`))).toBe(true)
    })
  }

  test('density increases edge count and generation is deterministic', () => {
    const sparse = createSyntheticGraph('software', 500)
    const dense = createSyntheticGraph('software', 500, 'dense')
    expect(dense.edges.length).toBeGreaterThan(sparse.edges.length * 4)
    expect(createSyntheticGraph('software', 500)).toEqual(sparse)
  })
})

test('project data models reporting and ownership separately from expandable containment', () => {
  const { nodes, edges } = createSyntheticGraph('project', 500)
  const byId = new Map(nodes.map(node => [node.id, node]))
  const core = nodes.find(node => node.spatialRole === 'core')
  expect(core?.type).toBe('Project')
  expect(nodes.filter(node => node.type === 'Team').every(team => team.parentId === core.id)).toBe(true)
  const owners = edges.filter(edge => edge.type === 'Owned by')
  const memberships = edges.filter(edge => edge.type === 'Member of')
  expect(nodes.some(node => node.type === 'Module' && owners.filter(edge => edge.source === node.id).length > 1)).toBe(true)
  expect(nodes.some(node => node.type === 'Team member' && memberships.filter(edge => edge.source === node.id).length > 1)).toBe(true)
  expect(edges.some(edge => edge.type === 'Depends on' && byId.get(edge.source)?.parentId !== byId.get(edge.target)?.parentId)).toBe(true)
  expect(nodes.filter(node => node.anomaly).length).toBeGreaterThanOrEqual(3)
  const work = nodes.find(node => node.type === 'Work item')
  for (const type of ['Priority', 'Status', 'Label']) {
    const attributes = nodes.filter(node => node.type === type)
    expect(attributes.length).toBeGreaterThan(0)
    expect(attributes.every(node => node.attribute)).toBe(true)
    expect(edges.some(edge => edge.source === work.id && byId.get(edge.target)?.type === type)).toBe(true)
    expect(typeof work.metadata[type.toLowerCase()]).toBe('string')
  }
  expect(nodes.filter(node => node.type === 'Label').some(node => edges.filter(edge => edge.target === node.id).length > 1)).toBe(true)
})

test('project data stays valid at small sizes and grows deterministically', () => {
  for (const size of [0, 1, 3, 26, 100, 2000]) {
    const { nodes, edges } = createSyntheticGraph('project', size)
    const ids = new Set(nodes.map(node => node.id))
    expect(nodes.length).toBe(size)
    expect(ids.size).toBe(size)
    expect(nodes.every(node => !node.parentId || ids.has(node.parentId))).toBe(true)
    expect(edges.every(edge => ids.has(edge.source) && ids.has(edge.target))).toBe(true)
  }
  const sparse = createSyntheticGraph('project', 500)
  expect(createSyntheticGraph('project', 500)).toEqual(sparse)
  expect(createSyntheticGraph('project', 500, 'dense').edges.length).toBeGreaterThan(sparse.edges.length)
})
