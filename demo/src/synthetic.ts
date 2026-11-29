import type { GraphEdge, GraphNode } from '@reach-group/graphene-react/core'

export type Scenario = 'project' | 'software' | 'organisation' | 'knowledge' | 'database' | 'business'
export type Density = 'sparse' | 'dense'

export interface ScenarioInfo {
  id: Scenario
  title: string
  category: string
  root: string
  groups: readonly string[]
  nouns: readonly string[]
  relations: readonly string[]
  nodeType: string
  groupType: string
}

const projectTeams = ['Experience', 'Checkout', 'Payments', 'Platform', 'Risk & compliance', 'Launch operations']
const projectName = 'Atlas Checkout'

export const scenarios: readonly ScenarioInfo[] = [
  {
    id: 'project', title: 'Project management', category: 'Product delivery',
    root: projectName, groups: projectTeams, nouns: [],
    relations: ['Depends on', 'Owned by', 'Member of'], nodeType: 'Work item', groupType: 'Team',
  },
  {
    id: 'software', title: 'Software dependencies', category: 'Engineering',
    root: 'Core platform', groups: ['Infrastructure', 'Frontend', 'Platform', 'Security', 'Data services', 'Integrations'],
    nouns: ['Runtime', 'Cache', 'Gateway', 'Registry', 'Dispatcher', 'Telemetry', 'Compiler', 'Router', 'Adapter', 'Queue', 'Worker', 'Client', 'Indexer', 'Resolver', 'Scheduler', 'Pipeline'],
    relations: ['depends on', 'imports', 'publishes to'], nodeType: 'Module', groupType: 'Subsystem',
  },
  {
    id: 'organisation', title: 'Organisational structure', category: 'People',
    root: 'Aster Collective', groups: ['Engineering', 'Product', 'Design', 'Operations', 'Research', 'People'],
    nouns: ['Lead', 'Analyst', 'Coordinator', 'Associate', 'Manager', 'Partner', 'Specialist', 'Advisor', 'Director', 'Principal', 'Engineer', 'Strategist'],
    relations: ['reports to', 'collaborates with', 'advises'], nodeType: 'Role', groupType: 'Department',
  },
  {
    id: 'knowledge', title: 'Knowledge graph', category: 'Research',
    root: 'Systems atlas', groups: ['Computation', 'Biology', 'Economics', 'Philosophy', 'Mathematics', 'Sociology'],
    nouns: ['Network', 'Emergence', 'Dynamics', 'Inference', 'Topology', 'Equilibrium', 'Feedback', 'Structure', 'Uncertainty', 'Adaptation', 'Prediction', 'Model'],
    relations: ['references', 'influences', 'generalises'], nodeType: 'Concept', groupType: 'Field',
  },
  {
    id: 'database', title: 'Database relationships', category: 'Data',
    root: 'Data warehouse', groups: ['Accounts', 'Events', 'Catalogue', 'Orders', 'Billing', 'Audit'],
    nouns: ['record', 'ledger', 'status', 'history', 'snapshot', 'tag', 'index', 'mapping', 'detail', 'log', 'event', 'lookup'],
    relations: ['references', 'joins', 'feeds'], nodeType: 'Table', groupType: 'Schema',
  },
  {
    id: 'business', title: 'Business entities', category: 'Enterprise',
    root: 'Meridian Holdings', groups: ['North America', 'EMEA', 'Asia Pacific', 'Investments', 'Shared services', 'Ventures'],
    nouns: ['Portfolio', 'Division', 'Venture', 'Holdings', 'Operations', 'Advisory', 'Capital', 'Studio', 'Alliance', 'Logistics', 'Enterprise', 'Partners'],
    relations: ['owns', 'supplies', 'partners with'], nodeType: 'Entity', groupType: 'Business unit',
  },
]

const colours = ['#a78bfa', '#50d6a7', '#6aa9ff', '#f5bc67', '#f186ab', '#70d9e4']

export interface SyntheticGroup {
  id: string
  label: string
  color: string
  count: number
}

export interface SyntheticGraph {
  nodes: GraphNode[]
  edges: GraphEdge[]
  groups: SyntheticGroup[]
}

export function createSyntheticGraph(kind: Scenario, count: number, density: Density = 'sparse'): SyntheticGraph {
  const size = Math.max(0, Math.floor(Number.isFinite(count) ? count : 0))
  if (kind === 'project') return createProjectGraph(size, density)
  const scenario = scenarios.find(option => option.id === kind) ?? scenarios[1]
  const groupCount = Math.min(scenario.groups.length, Math.max(0, size - 1))
  const groups = scenario.groups.slice(0, groupCount).map((label, index) => ({
    id: `group-${index}`, color: colours[index], label, count: 1,
  }))
  const nodes: GraphNode[] = []
  const edges: GraphEdge[] = []
  if (!size) return { nodes, edges, groups }

  nodes.push({ id: 'root', label: scenario.root, type: 'Root', weight: 14, color: '#e1d9ff' })
  const members = groups.map(group => {
    nodes.push({ id: group.id, label: group.label, parentId: 'root', groupId: group.id, type: scenario.groupType, color: group.color, weight: 7 })
    return [group.id]
  })

  let seed = 0x3af6d231
  function random(upperBound: number) {
    seed ^= seed << 13
    seed ^= seed >>> 17
    seed ^= seed << 5
    return (seed >>> 0) % upperBound
  }

  function connect(source: string, target: string, variant = 0, directed = true) {
    const inferred = variant === 2
    edges.push({
      id: `r-${edges.length}`, source, target, type: scenario.relations[variant], directed,
      weight: inferred ? 0.65 : 1, confidence: inferred ? 0.52 : 1,
    })
  }

  const initialDepth = Math.min(12, Math.floor(Math.max(0, size - nodes.length) / 7))
  const trunkStart = size - initialDepth
  for (let index = nodes.length; index < size; index++) {
    const groupIndex = index >= trunkStart ? 0 : (index - groupCount - 1) % groupCount
    const group = groups[groupIndex]
    const siblings = members[groupIndex]
    const ordinal = siblings.length
    const id = `node-${index}`
    const parent = index > trunkStart ? nodes[index - 1].id : siblings[Math.floor(ordinal / 7)]
    const noun = scenario.nouns[(ordinal - 1) % scenario.nouns.length]
    const series = Math.floor((ordinal - 1) / scenario.nouns.length)
    const label = kind === 'database'
      ? `${group.label.toLowerCase().replaceAll(' ', '_')}_${noun}${series ? `_${series + 1}` : ''}`
      : `${noun}${series ? ` ${series + 1}` : ''}`
    nodes.push({ id, label, parentId: parent, groupId: group.id, color: group.color, type: scenario.nodeType, weight: ordinal % 21 === 1 ? 4 : 1 })
    siblings.push(id)
    group.count += 1
  }

  for (const group of groups) connect('root', group.id)
  if (groups.length > 1) {
    connect(groups[0].id, groups[1].id)
    connect(groups[1].id, groups[0].id)
    connect(groups[0].id, groups[1].id, 2)
  }
  connect('root', 'root', 2)
  for (let index = groupCount + 1; index < size; index++) {
    const node = nodes[index]
    const groupIndex = index >= trunkStart ? 0 : (index - groupCount - 1) % groupCount
    const siblings = members[groupIndex]
    connect(node.id, node.parentId ?? 'root')
    const inGroup = siblings[random(siblings.length)]
    const neighbour = members[(groupIndex + 1 + random(Math.max(1, groupCount - 1))) % groupCount]
    connect(node.id, index % 4 ? inGroup : neighbour[random(neighbour.length)], index % 3, index % 7 !== 0)
    if (index % 19 === 0) connect(node.id, 'root', 2)
    if (density === 'dense') {
      for (let extra = 0; extra < 10; extra++) {
        const adjacent = extra % 3 ? siblings : neighbour
        connect(node.id, adjacent[random(adjacent.length)], extra % 3, extra % 5 !== 0)
      }
    }
  }
  return { nodes, edges, groups }
}

const projectPeople = [
  ['Maya Chen', 'Lucas Wright', 'Amina Diallo', 'Noah Patel', 'Eva García'],
  ['Priya Shah', 'Jon Bell', 'Leila Haddad', 'Liam Brooks', 'Sofia Kim'],
  ['Tariq Saleh', 'Nina Rossi', 'Adam Park', 'Ava Clarke', 'Hana Ito'],
  ['Ravi Kumar', 'Elena Ruiz', 'Ben Okafor', 'Amelia Stone', 'Finn Walsh'],
  ['Samira Ali', 'Diego Costa', 'Grace Lee', 'Mina Rao', 'Eli Stein'],
  ['Riley Adams', 'Yara Nasser', 'Zoe Keller', 'Milo Green', 'Isabel Vega'],
]
const projectModules = [
  ['Guest checkout', 'Address entry', 'Order confirmation', 'Accessibility'],
  ['Cart review', 'Shipping quotes', 'Discount engine', 'Tax calculation'],
  ['Card payments', 'Digital wallets', 'Refunds', 'Payment reconciliation'],
  ['Order API', 'Inventory reservations', 'Event pipeline', 'Merchant configuration'],
  ['Fraud screening', 'Consent capture', 'Data retention', 'Audit events'],
  ['Rollout controls', 'Support readiness', 'Delivery metrics', 'Incident response'],
]
const workPatterns = [
  'Acceptance criteria', 'Fallback handling', 'Telemetry', 'Edge cases',
  'Localisation', 'Recovery notes', 'Staging check', 'Load testing',
  'Regression tests', 'Permissions', 'Launch feedback', 'Rollout checklist',
]
const priorities = ['Critical', 'High', 'Normal', 'Low']
const statuses = ['Blocked', 'In progress', 'In review', 'Ready', 'Done', 'Backlog']
const labels = ['Launch', 'Reliability', 'Accessibility', 'Security', 'Performance', 'Analytics', 'Localisation', 'Support']
const exceptions = [
  { task: 0, label: 'Resolve wallet authorisation loop', cause: 'Circular dependency', clusterId: 'authorisation' },
  { task: 2, label: 'Unblock callback verification', cause: 'Critical blocker', clusterId: 'authorisation' },
  { task: 4, label: 'Complete overdue fraud sign-off', cause: 'Overdue review', clusterId: 'approval' },
]

function createProjectGraph(size: number, density: Density): SyntheticGraph {
  const nodes: GraphNode[] = []
  const edges: GraphEdge[] = []
  const groups: SyntheticGroup[] = []
  const people: GraphNode[][] = projectTeams.map(() => [])
  const modules: GraphNode[] = []
  const work: GraphNode[] = []
  const attributes = new Map<string, GraphNode>()
  if (!size) return { nodes, edges, groups }

  function connect(source: string, target: string, type: string, inferred = false) {
    edges.push({ id: `r-${edges.length}`, source, target, type, directed: true, confidence: inferred ? .55 : 1 })
  }

  const root = 'root'
  const project = { project: projectName }
  nodes.push({ id: root, label: projectName, type: 'Project', spatialRole: 'core', weight: 18, color: '#e8deff', metadata: project })
  for (let team = 0; team < projectTeams.length && nodes.length < size; team++) {
    const group = { id: `group-${team}`, label: projectTeams[team], color: colours[team], count: 1 }
    groups.push(group)
    nodes.push({ id: group.id, label: group.label, type: 'Team', parentId: root, groupId: group.id, color: group.color, weight: 9,
      metadata: { ...project, team: group.label } })
    connect(group.id, root, 'Part of')
  }

  for (let personIndex = 0; personIndex < projectPeople[0].length; personIndex++) {
    for (let team = 0; team < groups.length && nodes.length < size; team++) {
      const group = groups[team]
      const person = { id: `node-${nodes.length}`, label: projectPeople[team][personIndex], type: 'Team member',
        parentId: group.id, groupId: group.id, color: group.color, weight: 4,
        metadata: { ...project, team: group.label, role: ['Lead', 'Engineer', 'Engineer', 'Analyst', 'Specialist'][personIndex] } }
      nodes.push(person)
      people[team].push(person)
      group.count++
      connect(person.id, group.id, 'Member of')
      if (personIndex === 1 && groups.length > 1) connect(person.id, groups[(team + 1) % groups.length].id, 'Member of')
    }
  }

  for (let moduleIndex = 0; moduleIndex < projectModules[0].length; moduleIndex++) {
    for (let team = 0; team < groups.length && nodes.length < size; team++) {
      const group = groups[team]
      const primaryOwner = people[team][moduleIndex]
      if (!primaryOwner) continue
      const label = projectModules[team][moduleIndex]
      const module = { id: `node-${nodes.length}`, label, type: 'Module', parentId: primaryOwner.id, groupId: group.id,
        color: group.color, weight: 6, metadata: { ...project, team: group.label, module: label } }
      nodes.push(module)
      modules.push(module)
      group.count++
      connect(module.id, primaryOwner.id, 'Owned by')
      const collaborator = people[(team + 1) % groups.length][(moduleIndex + 2) % projectPeople[0].length]
      if (moduleIndex % 2 === 0 && collaborator) connect(module.id, collaborator.id, 'Owned by')
    }
  }

  for (const [type, values] of [['Priority', priorities], ['Status', statuses], ['Label', labels]] as const) {
    for (const label of values) {
      if (nodes.length >= size) break
      const id = `node-${nodes.length}`
      const attribute = { id, label, type, parentId: root, groupId: 'attributes', color: '#99a8c3', attribute: true, metadata: project }
      nodes.push(attribute)
      attributes.set(`${type}:${label}`, attribute)
    }
  }

  while (modules.length && nodes.length < size) {
    const slot = work.length
    const module = modules[slot % modules.length]
    const group = groups[slot % groups.length]
    const cycle = Math.floor(slot / modules.length)
    const exception = exceptions.find(item => item.task === slot)
    const priority = exception ? 'Critical' : priorities[(slot * 7 + cycle) % priorities.length]
    const status = exception ? 'Blocked' : statuses[(slot * 5 + cycle) % statuses.length]
    const label = labels[(slot * 3 + cycle) % labels.length]
    const task = {
      id: `node-${nodes.length}`,
      label: exception?.label ?? `${module.label} · ${workPatterns[cycle % workPatterns.length]}${cycle < workPatterns.length ? '' : ` · ${Math.floor(cycle / workPatterns.length) + 1}`}`,
      type: 'Work item', parentId: module.id, groupId: module.groupId, color: module.color, weight: priority === 'Critical' ? 3 : 1,
      anomaly: exception ? { clusterId: exception.clusterId, pulse: true } : undefined,
      metadata: { ...module.metadata, priority, status, label, effort: 1 + (slot * 7 + cycle) % 8,
        issue: `ATL-${1001 + slot}`, exception: exception?.cause },
    }
    nodes.push(task)
    work.push(task)
    group.count++
    connect(task.id, module.id, 'Belongs to')
    for (const [type, value] of [['Priority', priority], ['Status', status], ['Label', label]]) {
      const attribute = attributes.get(`${type}:${value}`)
      if (attribute) connect(task.id, attribute.id, type)
    }
    if (slot >= 3 && (slot % 3 === 0 || density === 'dense')) {
      connect(task.id, work[(slot * 17 + 1) % slot].id, 'Depends on', slot % 7 === 0)
    }
    if (density === 'dense' && slot > 3) {
      for (let extra = 1; extra <= 7; extra++) connect(task.id, work[(slot * 17 + extra * 13) % slot].id, 'Related to', extra % 2 === 0)
    }
  }

  if (work.length > 2) {
    connect(work[0].id, work[2].id, 'Depends on')
    connect(work[2].id, work[0].id, 'Depends on')
    connect(work[0].id, work[2].id, 'Escalates to', true)
  }
  return { nodes, edges, groups }
}
