import { expect, test } from 'bun:test'
import { computeLayout, createLayoutInput } from '../src/layout.ts'
import { GraphModel } from '../src/model.ts'

function build(nodes, edges = []) {
  return new GraphModel(nodes, edges).visible(new Set(), new Set(), nodes.length, edges.length)
}

function measure(view, dimension = '3d', layout = 'spherical', warm, onProgress) {
  const positions = computeLayout(createLayoutInput(view, dimension, layout, warm), onProgress)
  return new Map(view.nodes.map((node, index) => [node.id, Array.from(positions.slice(index * 3, index * 3 + 3))]))
}

const norm = point => Math.hypot(...point)
const gap = (left, right) => Math.hypot(...left.map((value, index) => value - right[index]))

test('keeps a declared core centered and places each containment tier farther out', () => {
  const nodes = [{ id: 'core', spatialRole: 'core' }]
  for (const groupId of ['alpha', 'beta', 'gamma']) {
    let parentId = 'core'
    for (const kind of ['team', 'member', 'module', 'work']) {
      const id = `${groupId}-${kind}`
      nodes.push({ id, parentId, groupId })
      parentId = id
    }
    for (let index = 0; index < 40; index++) nodes.push({
      id: `${groupId}-leaf-${index}`, parentId: `${groupId}-module`, groupId,
    })
  }
  const view = build(nodes)
  const warm = new Map([['core', [2, 3, 4]]])
  const result = measure(view, '3d', 'spherical', warm)
  expect(result.get('core')).toEqual([0, 0, 0])
  for (const groupId of ['alpha', 'beta', 'gamma']) {
    const radii = ['team', 'member', 'module', 'work'].map(kind => norm(result.get(`${groupId}-${kind}`)))
    expect(radii.every((radius, index) => index === 0 || radius > radii[index - 1] + 3)).toBe(true)
  }
  expect(gap(result.get('alpha-team'), result.get('beta-team'))).toBeGreaterThan(30)
  const radii = Array.from(result).filter(([id]) => id.includes('-leaf-')).map(([, point]) => norm(point))
  expect(Math.max(...radii) / Math.min(...radii)).toBeLessThan(1.08)
})

test('keeps related anomalies safely outside the shell throughout force relaxation', () => {
  const ordinary = Array.from({ length: 80 }, (_, index) => ({ id: `n-${index}`, groupId: String(index % 6) }))
  const anomalies = [
    { id: 'a', anomaly: true }, { id: 'b', anomaly: true },
    { id: 'c', anomaly: { clusterId: 'outage' } }, { id: 'd', anomaly: { clusterId: 'outage' } },
    { id: 'e', anomaly: true },
  ]
  const edges = [
    { id: 'a-b', source: 'a', target: 'b' },
    ...ordinary.map(node => ({ id: node.id, source: 'a', target: node.id, weight: 100 })),
  ]
  const view = build([...ordinary, ...anomalies], edges)
  const warm = new Map([['a', [1, 2, 3]]])
  const verify = result => {
    const boundary = Math.max(...ordinary.map(node => norm(result.get(node.id))))
    for (const { id } of anomalies) expect(norm(result.get(id))).toBeGreaterThan(boundary + 12)
  }
  let snapshots = 0
  const result = measure(view, '3d', 'spherical', warm, positions => {
    snapshots++
    verify(new Map(view.nodes.map((node, index) => [node.id, Array.from(positions.slice(index * 3, index * 3 + 3))])))
  })
  verify(result)
  expect(snapshots).toBeGreaterThan(1)
  expect(gap(result.get('a'), result.get('b'))).toBeGreaterThan(7)
  expect(gap(result.get('a'), result.get('b'))).toBeLessThan(gap(result.get('a'), result.get('e')) * 0.5)
  expect(gap(result.get('c'), result.get('d'))).toBeLessThan(gap(result.get('c'), result.get('e')) * 0.5)
  expect(result).toEqual(measure(view, '3d', 'spherical', warm))
})

test('separates 2D anomalies while external positions remain caller-controlled', () => {
  const nodes = [
    { id: 'core', spatialRole: 'core', position: [10, 15, 20] },
    { id: 'normal', position: [20, 30, 40] },
    { id: 'outlier', anomaly: true, position: [30, 45, 60] },
  ]
  const view = build(nodes)
  const result = measure(view, '2d', 'clustered')
  expect(result.get('core')).toEqual([0, 0, 0])
  expect(result.get('outlier')[2]).toBe(0)
  expect(norm(result.get('outlier'))).toBeGreaterThan(norm(result.get('normal')) + 12)
  for (const node of nodes) expect(measure(view, '3d', 'external').get(node.id)).toEqual(node.position)
})

test('retains established ordinary positions during anomaly reclassification', () => {
  const nodes = Array.from({ length: 48 }, (_, index) => ({ id: String(index), groupId: String(index % 6) }))
  const initial = measure(build(nodes))
  const next = nodes.map(node => node.id === '2' ? { ...node, anomaly: true } : node)
  const moved = measure(build(next), '3d', 'spherical', initial)
  for (const node of nodes) {
    if (node.id === '2') expect(norm(moved.get(node.id))).toBeGreaterThan(norm(initial.get(node.id)) + 12)
    else expect(gap(moved.get(node.id), initial.get(node.id))).toBeLessThan(3)
  }
})
