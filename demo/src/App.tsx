import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { GraphVisualisation } from '@reach-group/graphene-react/visualisation'
import type { Dimension, GraphAppearance, GraphEdge, GraphEffects, GraphFilters, GraphHandle, GraphNode, GraphStats, LayoutName } from '@reach-group/graphene-react/visualisation'
import { createSyntheticGraph, scenarios } from './synthetic'
import type { Density, Scenario } from './synthetic'
import { DemoSwitch, Icon, IconButton, Segmented, SelectField, SiteHeader, Switch } from './ui'
import { categorical, createColourResolver, crimson, graphThemes, neutral } from './graph-theme'
import { useTheme } from './theme'
import { TreeExample } from './TreeExample'
import { Documentation } from './Documentation'
import './App.css'

const number = new Intl.NumberFormat('en')
const counts = [500, 2_000, 10_000, 50_000, 100_000]
const layoutChoices: { value: LayoutName; label: string; dimension?: Dimension }[] = [
  { value: 'spherical', label: 'Spherical', dimension: '3d' },
  { value: 'clustered', label: 'Clustered force', dimension: '2d' },
  { value: 'force', label: 'Force-directed' },
  { value: 'hierarchical', label: 'Hierarchical' },
  { value: 'radial', label: 'Radial' },
  { value: 'external', label: 'Custom positions' },
]

const effectChoices: { key: keyof GraphEffects; label: string }[] = [
  { key: 'drift', label: 'Ambient drift' },
  { key: 'breathing', label: 'Breathing' },
  { key: 'idleRotation', label: 'Idle rotation' },
  { key: 'particles', label: 'Edge particles' },
  { key: 'activity', label: 'Activity orbs' },
  { key: 'trails', label: 'Orb trails' },
  { key: 'heatmap', label: 'Activity heatmap' },
  { key: 'highlights', label: 'Operation highlights' },
  { key: 'spokes', label: 'Group spokes' },
  { key: 'groupLabels', label: 'Group labels' },
  { key: 'transitions', label: 'Smooth transitions' },
]

const defaultEffects: GraphEffects = {
  drift: false, breathing: false, idleRotation: false, particles: false, activity: true, trails: true,
  heatmap: false, highlights: true, spokes: false, groupLabels: false, transitions: true,
}

const visualFields = [
  { value: 'group', label: 'Default groups' },
  { value: 'type', label: 'Entity type' },
  { value: 'project', label: 'Project' },
  { value: 'team', label: 'Team' },
  { value: 'module', label: 'Module' },
  { value: 'priority', label: 'Priority' },
  { value: 'status', label: 'Status' },
  { value: 'label', label: 'Label' },
] as const

type VisualField = (typeof visualFields)[number]['value']
type SizeField = 'importance' | 'connectivity' | 'effort'

const visualPalette = [...categorical, '#b9d36a', '#ffb3a1']
const signals: Readonly<Record<string, string>> = {
  Critical: '#e8656a', High: '#ff9a4d', Normal: '#5cc4ff', Low: neutral,
  Blocked: '#e8656a', 'In progress': '#5cc4ff', 'In review': '#c39bff', Ready: '#ffd166', Done: '#5fd4a8', Backlog: neutral,
}
const anomalyStyle = { color: crimson, outline: '#f0999c' }
const attributeTypes = ['Priority', 'Status', 'Label'] as const

function meta(node: GraphNode, key: string) {
  const value = node.metadata?.[key]
  return typeof value === 'string' ? value : undefined
}

function colourForField(node: GraphNode, field: VisualField) {
  if (field === 'group' || field === 'team') return node.color
  const value = field === 'type' ? node.type : meta(node, field)
  if (!value) return neutral
  if ((field === 'priority' || field === 'status') && signals[value]) return signals[value]
  let hash = 0
  for (const char of value) hash = (Math.imul(31, hash) + char.charCodeAt(0)) >>> 0
  return visualPalette[hash % visualPalette.length]
}

function readView() {
  // Earlier releases linked to the #visualization spelling.
  if (location.hash === '#visualisation' || location.hash === '#visualization') return 'visualisation'
  if (location.hash === '#tree') return 'tree'
  return 'docs'
}

export default function App() {
  const [view, setView] = useState(readView)
  useEffect(() => {
    function onHashChange() { setView(readView()) }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])
  useEffect(() => {
    const anchor = view === 'docs' && document.getElementById(location.hash.slice(1))
    if (anchor) anchor.scrollIntoView()
    else window.scrollTo(0, 0)
  }, [view])
  if (view === 'tree') return <TreeExample />
  if (view === 'visualisation') return <VisualisationExample />
  return <Documentation />
}

function VisualisationExample() {
  const graph = useRef<GraphHandle>(null)
  const activityNumber = useRef(0)
  const follow = useRef(false)
  const guide = useRef<HTMLDialogElement>(null)
  const [scenario, setScenario] = useState<Scenario>('project')
  const [count, setCount] = useState(500)
  const [density, setDensity] = useState<Density>('sparse')
  const [dimension, setDimension] = useState<Dimension>('3d')
  const [layout, setLayout] = useState<LayoutName>('spherical')
  const theme = useTheme()
  const [effects, setEffects] = useState(defaultEffects)
  const [selection, setSelection] = useState<GraphNode | null>(null)
  const [selectionCount, setSelectionCount] = useState(0)
  const [selectedEdge, setSelectedEdge] = useState<GraphEdge | null>(null)
  const [edgeCount, setEdgeCount] = useState(0)
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set())
  const [stats, setStats] = useState<GraphStats | null>(null)
  const [activity, setActivity] = useState(false)
  const [following, setFollowing] = useState(false)
  const [controls, setControls] = useState(false)
  const [groupsOpen, setGroupsOpen] = useState(false)
  const settingsButton = useRef<HTMLButtonElement>(null)
  const groupsButton = useRef<HTMLButtonElement>(null)
  const [customLabel, setCustomLabel] = useState(false)
  const [dragNodes, setDragNodes] = useState(true)
  const interactions = useMemo(() => ({ dragNodes }), [dragNodes])
  const [error, setError] = useState('')
  const [colourField, setColourField] = useState<VisualField>('group')
  const [sizeField, setSizeField] = useState<SizeField>('importance')
  const [groupField, setGroupField] = useState<VisualField>('group')
  const [spatialGrouping, setSpatialGrouping] = useState(false)
  const [nodeType, setNodeType] = useState('')
  const [edgeType, setEdgeType] = useState('')
  const [status, setStatus] = useState('')
  const [showAttributeNodes, setShowAttributeNodes] = useState(false)
  const [hiddenAttributeTypes, setHiddenAttributeTypes] = useState<ReadonlySet<string>>(new Set())
  const [highlightDepth, setHighlightDepth] = useState(1)
  const [anomalyOverrides, setAnomalyOverrides] = useState<ReadonlyMap<string, boolean>>(new Map())
  const isProject = scenario === 'project'

  const example = scenarios.find(choice => choice.id === scenario) ?? scenarios[0]
  const data = useMemo(() => createSyntheticGraph(scenario, count, density), [scenario, count, density])
  const indexed = useMemo(() => {
    const nodes = new Map<string, GraphNode>()
    const children = new Map<string, number>()
    const nodeTypes = new Set<string>()
    const edgeTypes = new Set<string>()
    const statuses = new Set<string>()
    const exceptions: GraphNode[] = []
    for (const node of data.nodes) {
      nodes.set(node.id, node)
      if (node.parentId) children.set(node.parentId, (children.get(node.parentId) ?? 0) + 1)
      if (node.type) nodeTypes.add(node.type)
      const status = meta(node, 'status')
      if (status) statuses.add(status)
      if (node.anomaly) exceptions.push(node)
    }
    for (const edge of data.edges) if (edge.type) edgeTypes.add(edge.type)
    return { nodes, children, exceptions, nodeTypes: [...nodeTypes], edgeTypes: [...edgeTypes], statuses: [...statuses] }
  }, [data])
  const externalNodes = useMemo(() => {
    if (layout !== 'external') return data.nodes
    return data.nodes.map((node, index) => {
      if (!node.groupId) return { ...node, position: [0, 0, 0] as const }
      const group = node.attribute ? 6 : Number(node.groupId.slice('group-'.length))
      const angle = (Number.isFinite(group) ? group : 0) * Math.PI / (isProject ? 3.5 : 3)
      const orbit = index * 2.399963229728653
      const offset = index < 7 ? 0 : 0.27 * Math.sqrt(index)
      return {
        ...node,
        position: [18 * Math.cos(angle) + offset * Math.cos(orbit), 15 * Math.sin(angle) + offset * Math.sin(orbit), offset * Math.sin(orbit * 1.618)] as const,
      }
    })
  }, [data.nodes, isProject, layout])

  const groupBy = useMemo<GraphAppearance['groupBy']>(() => {
    if (groupField === 'group') return undefined
    return node => groupField === 'type' ? node.type : meta(node, groupField) ?? 'Unassigned'
  }, [groupField])
  const resolveColour = useMemo(() => createColourResolver(theme), [theme])
  const featured = externalNodes[0]?.id
  const displayNodes = useMemo(() => customLabel && featured
    ? externalNodes.map(node => node.id === featured ? { ...node, labelLeadingSpace: 18 } : node)
    : externalNodes, [customLabel, externalNodes, featured])
  const labelContent = useMemo(() => customLabel && featured
    ? new Map([[featured, <span key={featured} className="graph-demo__label-dot" />]])
    : undefined, [customLabel, featured])
  const appearance = useMemo<GraphAppearance>(() => ({
    colorBy: theme === 'dark' && colourField === 'group' ? undefined : node => resolveColour(colourForField(node, colourField)),
    sizeBy: sizeField === 'importance' ? undefined
      : (node, connectivity) => sizeField === 'connectivity'
        ? Math.min(5, 1.05 + Math.log2(1 + connectivity) * .44)
        : .85 + (typeof node.metadata?.effort === 'number' ? node.metadata.effort * .33 : .6),
    groupBy,
    layoutGroupBy: spatialGrouping ? groupBy : undefined,
    anomaly: { color: resolveColour(anomalyStyle.color), outline: resolveColour(anomalyStyle.outline) },
    farOpacity: theme === 'light' ? .44 : .32,
  }), [colourField, sizeField, groupBy, resolveColour, spatialGrouping, theme])
  const filters = useMemo<GraphFilters>(() => ({
    showAttributeNodes,
    node: nodeType || status || hiddenAttributeTypes.size ? node =>
      (!nodeType || node.type === nodeType) &&
      (!status || meta(node, 'status') === status) &&
      (!node.attribute || !hiddenAttributeTypes.has(node.type ?? '')) : undefined,
    edge: edgeType ? edge => edge.type === edgeType : undefined,
  }), [nodeType, status, edgeType, showAttributeNodes, hiddenAttributeTypes])

  useEffect(() => {
    if (!anomalyOverrides.size) return
    const upsertNodes: GraphNode[] = []
    for (const [id, marked] of anomalyOverrides) {
      const original = indexed.nodes.get(id)
      if (original) upsertNodes.push({ id, anomaly: marked ? (original.anomaly || true) : false })
    }
    if (upsertNodes.length) graph.current?.update({ upsertNodes })
  }, [anomalyOverrides, externalNodes, data.edges, indexed.nodes])

  const updateStats = useCallback((next: GraphStats) => {
    setStats(previous => previous
      && next.layoutPending === previous.layoutPending
      && next.backend === previous.backend
      && next.visibleNodes === previous.visibleNodes
      && next.visibleEdges === previous.visibleEdges ? previous : next)
  }, [])
  const selectNode = useCallback((node: GraphNode | null, ids: readonly string[]) => {
    setSelection(node)
    setSelectionCount(ids.length)
    if (node) {
      setSelectedEdge(null)
      setEdgeCount(0)
      setCollapsed(previous => {
        if (!previous.size) return previous
        let next: Set<string> | undefined
        let id = node.parentId
        while (id) {
          if (previous.has(id)) {
            next ??= new Set(previous)
            next.delete(id)
          }
          id = indexed.nodes.get(id)?.parentId
        }
        return next ?? previous
      })
    }
  }, [indexed.nodes])
  const selectEdge = useCallback((edge: GraphEdge | null, ids: readonly string[]) => {
    setSelectedEdge(edge)
    setEdgeCount(ids.length)
    if (edge) {
      setSelection(null)
      setSelectionCount(0)
    }
  }, [])
  const trackExpand = useCallback((node: GraphNode) => {
    setCollapsed(previous => {
      const next = new Set(previous)
      next.delete(node.id)
      return next
    })
  }, [])
  const trackCollapse = useCallback((node: GraphNode) => {
    setCollapsed(previous => new Set(previous).add(node.id))
  }, [])

  useEffect(() => {
    if (!activity || !effects.activity || !data.edges.length) return
    function emit() {
      const sequence = activityNumber.current++
      const edge = data.edges[sequence % 3 === 0 ? sequence % Math.min(7, data.edges.length) : (sequence * 31) % data.edges.length]
      const id = `demo-activity-${sequence}`
      graph.current?.addActivity({ id, edgeId: edge.id, color: sequence % 2 ? '#ffd166' : '#e8656a', duration: 2300 })
      if (follow.current) graph.current?.followActivity(id)
    }
    emit()
    const timer = window.setInterval(emit, 1300)
    return () => window.clearInterval(timer)
  }, [activity, data.edges, effects.activity])

  const summary = selection && indexed.nodes.get(selection.id)
  const breadcrumb: GraphNode[] = []
  let ancestor = summary?.parentId ? indexed.nodes.get(summary.parentId) : undefined
  let ancestorCount = 0
  while (ancestor) {
    ancestorCount += 1
    if (breadcrumb.length < 5) breadcrumb.push(ancestor)
    ancestor = ancestor.parentId ? indexed.nodes.get(ancestor.parentId) : undefined
  }
  breadcrumb.reverse()

  function clearEdge() {
    graph.current?.selectEdge(null)
    setSelectedEdge(null)
    setEdgeCount(0)
  }

  function clearSelection() {
    graph.current?.select(null)
    setSelection(null)
    setSelectionCount(0)
    clearEdge()
  }

  function showNode(id: string) {
    graph.current?.select(id)
    graph.current?.focus(id)
    setControls(false)
    setGroupsOpen(false)
  }

  function resetSettings() {
    clearSelection()
    setDimension('3d')
    setLayout('spherical')
    setCustomLabel(false)
    setDragNodes(true)
    setColourField('group')
    setSizeField('importance')
    setGroupField('group')
    setSpatialGrouping(false)
    setHighlightDepth(1)
    setNodeType('')
    setEdgeType('')
    setStatus('')
    setShowAttributeNodes(false)
    setHiddenAttributeTypes(new Set())
    setCount(500)
    setDensity('sparse')
    setEffects(defaultEffects)
    setActivity(false)
    changeFollowing(false)
  }

  function changeScenario(next: Scenario) {
    if (next === scenario) return
    clearSelection()
    setCollapsed(new Set())
    setScenario(next)
    setNodeType('')
    setEdgeType('')
    setStatus('')
    setColourField('group')
    setSizeField('importance')
    setGroupField('group')
    setSpatialGrouping(false)
    setShowAttributeNodes(false)
    setHiddenAttributeTypes(new Set())
    setAnomalyOverrides(new Map())
    setError('')
    setControls(false)
    setGroupsOpen(false)
  }

  function toggleAnomaly(node: GraphNode) {
    setAnomalyOverrides(previous => {
      const next = new Map(previous)
      next.set(node.id, !(previous.get(node.id) ?? Boolean(node.anomaly)))
      return next
    })
  }

  function applyNodeFilter(next: string, nextStatus: string) {
    if (selection && ((next && selection.type !== next) || (nextStatus && meta(selection, 'status') !== nextStatus))) clearSelection()
    setNodeType(next)
    setStatus(nextStatus)
  }

  function changeDimension(next: Dimension) {
    setDimension(next)
    if (layout === 'spherical' && next === '2d') setLayout('clustered')
    if (layout === 'clustered' && next === '3d') setLayout('spherical')
  }

  function changeFollowing(next: boolean) {
    follow.current = next
    setFollowing(next)
    if (!next) graph.current?.followActivity(null)
    if (next) setActivity(true)
  }

  function toggleActivity() {
    if (activity) {
      setActivity(false)
      changeFollowing(false)
      return
    }
    setEffects(previous => ({ ...previous, activity: true }))
    setActivity(true)
  }

  const fields = isProject ? visualFields.filter(field => field.value !== 'team').map(field => (
    field.value === 'group' ? { ...field, label: 'Team' } : field
  )) : visualFields.slice(0, 2)
  const selectChoices = (values: string[]) => [{ value: '', label: 'All' }, ...values.map(value => ({ value, label: value }))]
  const summaryMarked = summary ? anomalyOverrides.get(summary.id) ?? Boolean(summary.anomaly) : false
  const visibleExceptions = indexed.exceptions.filter(node => anomalyOverrides.get(node.id) !== false)
  const extraExceptions = [...anomalyOverrides].flatMap(([id, marked]) => {
    const node = indexed.nodes.get(id)
    return marked && node && !node.anomaly ? [node] : []
  })
  const anomalyNodes = [...visibleExceptions, ...extraExceptions]

  return (
    <main className="graph-demo" data-theme={theme} onKeyDown={event => {
      if (event.key !== 'Escape' || guide.current?.open) return
      if (controls) {
        setControls(false)
        settingsButton.current?.focus()
      } else if (groupsOpen) {
        setGroupsOpen(false)
        groupsButton.current?.focus()
      }
    }}>
      <SiteHeader page="demo" />

      <div className="graph-demo__main">
        <aside className="graph-demo__sidebar" id="graph-configuration" hidden={!controls} aria-label="Graph configuration">
          <header className="graph-demo__panel-header">
            <h2>Graph settings</h2>
            <IconButton icon="reset" label="Reset settings" tip="bottom" onClick={resetSettings} />
            <IconButton icon="close" label="Close settings" tip="none" onClick={() => {
              setControls(false)
              settingsButton.current?.focus()
            }} />
          </header>
          <div className="graph-demo__section">
            <h2>View</h2>
            <div className="ui-field">
              <span>Dimension</span>
              <Segmented label="Dimension" value={dimension} onChange={changeDimension} choices={[{ value: '3d', label: '3D' }, { value: '2d', label: '2D' }]} />
            </div>
            <SelectField id="demo-layout" label="Layout" value={layout} onChange={setLayout}
              choices={layoutChoices.filter(choice => !choice.dimension || choice.dimension === dimension)} />
          </div>

          <div className="graph-demo__section">
            <h2>Appearance</h2>
            <Switch label="Custom label content" checked={customLabel} onChange={setCustomLabel} />
            <Switch label="Drag nodes" checked={dragNodes} onChange={setDragNodes} />
            <SelectField id="demo-colour" label="Colour by" value={colourField} choices={fields} onChange={setColourField} />
            <SelectField id="demo-size" label="Size by" value={sizeField} choices={[
              { value: 'importance', label: 'Importance' },
              { value: 'connectivity', label: 'Connectivity' },
              ...(isProject ? [{ value: 'effort', label: 'Effort' } as const] : []),
            ]} onChange={setSizeField} />
            <SelectField id="demo-group" label="Group by" value={groupField} choices={fields} onChange={next => {
              setGroupField(next)
              if (next !== 'group') setEffects(previous => ({ ...previous, groupLabels: true }))
              else setSpatialGrouping(false)
            }} />
            {groupField !== 'group' && <Switch label="Reposition by group" checked={spatialGrouping} onChange={setSpatialGrouping} />}
            <div className="ui-field">
              <span>Highlight</span>
              <Segmented label="Relationship highlight" value={highlightDepth === 1 ? 'direct' : 'indirect'}
                onChange={value => setHighlightDepth(value === 'direct' ? 1 : 2)}
                choices={[{ value: 'direct', label: 'Direct links' }, { value: 'indirect', label: '2-hop links' }]} />
            </div>
          </div>

          <div className="graph-demo__section">
            <h2>Data</h2>
            <details className="graph-demo__disclosure">
              <summary>Filters</summary>
              <SelectField id="demo-node-type" label="Node type" value={nodeType} choices={selectChoices(indexed.nodeTypes)} onChange={next => applyNodeFilter(next, status)} />
              <SelectField id="demo-edge-type" label="Relationship" value={edgeType} choices={selectChoices(indexed.edgeTypes)} onChange={next => {
                if (selectedEdge) clearEdge()
                setEdgeType(next)
              }} />
              {isProject && <SelectField id="demo-status" label="Status" value={status} choices={selectChoices(indexed.statuses)} onChange={next => applyNodeFilter(nodeType, next)} />}
              {isProject && showAttributeNodes && attributeTypes.map(type => (
                <Switch key={type} label={`Show ${type.toLowerCase()} nodes`} checked={!hiddenAttributeTypes.has(type)} onChange={checked => {
                  if (!checked && summary?.attribute && summary.type === type) clearSelection()
                  setHiddenAttributeTypes(previous => {
                    const next = new Set(previous)
                    if (checked) next.delete(type)
                    else next.add(type)
                    return next
                  })
                }} />
              ))}
            </details>
            {isProject && <Switch label="Show attribute nodes" checked={showAttributeNodes} onChange={visible => {
              if (!visible && (summary?.attribute || selectedEdge)) clearSelection()
              setShowAttributeNodes(visible)
            }} />}
          </div>

          <div className="graph-demo__section">
            <h2>Complexity</h2>
            <SelectField id="demo-node-count" label="Indexed nodes" value={count}
              choices={counts.map(value => ({ value, label: number.format(value) }))} onChange={next => {
                if (selection && Number(selection.id.replace('node-', '')) >= next) clearSelection()
                else if (selectedEdge) clearEdge()
                setCount(next)
              }} />
            <div className="ui-field">
              <span>Edge density</span>
              <Segmented label="Edge density" value={density} onChange={next => {
                if (density === next) return
                if (selectedEdge) clearEdge()
                setDensity(next)
              }} choices={[{ value: 'sparse', label: 'Sparse' }, { value: 'dense', label: 'Dense' }]} />
            </div>
          </div>

          <div className="graph-demo__section">
            <h2>Motion &amp; effects</h2>
            {effectChoices.slice(0, 4).map(item => <Switch key={item.key} label={item.label} checked={!!effects[item.key]} onChange={value => setEffects(previous => ({ ...previous, [item.key]: value }))} />)}
            <details className="graph-demo__disclosure">
              <summary>More effects</summary>
              {effectChoices.slice(4).map(item => <Switch key={item.key} label={item.label} checked={!!effects[item.key]} onChange={value => {
                setEffects(previous => ({ ...previous, [item.key]: value }))
                if (item.key === 'activity' && !value) {
                  setActivity(false)
                  changeFollowing(false)
                }
              }} />)}
            </details>
          </div>
        </aside>

        <section className="graph-demo__stage" aria-label="Graph visualisation">
          <div className="graph-demo__surface">
            <GraphVisualisation
              key={scenario} ref={graph} nodes={displayNodes} edges={data.edges} dimension={dimension} layout={layout} theme={graphThemes[theme]} effects={effects}
              appearance={appearance} labelContent={labelContent} interactions={interactions} filters={filters} highlightDepth={highlightDepth}
              onNodeSelect={selectNode} onEdgeSelect={selectEdge} onNodeExpand={trackExpand} onNodeCollapse={trackCollapse}
              onStats={updateStats} onError={reason => setError(reason instanceof Error ? reason.message : String(reason))}
            />
          </div>

          <div className="graph-demo__stage-heading">
            <DemoSwitch current="visualisation" />
            <h1>{isProject ? example.root : example.title}</h1>
            <div className="graph-demo__dataset">
              <select className="ui-select" aria-label="Dataset" title="Choose a dataset"
                value={scenario} onChange={event => changeScenario(event.target.value as Scenario)}>
                {scenarios.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
              </select>
              <p className="graph-demo__counts">{number.format(data.nodes.length)} nodes · {number.format(data.edges.length)} relationships</p>
            </div>
          </div>

          <div className="graph-demo__float" hidden={controls}>
            {groupsOpen ? (
              <section className="graph-demo__legend" id="graph-groups" aria-label="Group legend">
                <header className="graph-demo__panel-header">
                  <h2>{isProject ? 'Teams' : 'Groups'}</h2>
                  <IconButton icon="close" label="Close groups" tip="none" onClick={() => {
                    setGroupsOpen(false)
                    groupsButton.current?.focus()
                  }} />
                </header>
                {data.groups.map(group => (
                  <button type="button" key={group.id} onClick={() => showNode(group.id)}>
                    <span className="graph-demo__dot" style={{ background: resolveColour(group.color) }} />
                    <span>{group.label}</span>
                    <span className="graph-demo__group-count">{number.format(group.count)}</span>
                  </button>
                ))}
                {isProject && anomalyNodes.length > 0 && <div className="graph-demo__anomalies">
                  <h2>Anomalies</h2>
                  {anomalyNodes.slice(0, 5).map(node => (
                    <button type="button" key={node.id} onClick={() => showNode(node.id)} title={node.label}>
                      <span className="graph-demo__dot" style={{ background: resolveColour(anomalyStyle.color) }} />
                      <span>{meta(node, 'exception') ?? meta(node, 'issue') ?? node.label}</span>
                    </button>
                  ))}
                </div>}
              </section>
            ) : (summary || selectedEdge) && (
              <section className="graph-demo__inspector" aria-label="Selection details">
                <header className="graph-demo__panel-header">
                  <h2>{summary ? 'Node details' : 'Relationship'}</h2>
                  <IconButton icon="close" label="Clear selection" tip="none" onClick={clearSelection} />
                </header>
                {summary ? (
                  <>
                    <h3><span className="graph-demo__dot" style={{ background: resolveColour(summaryMarked ? anomalyStyle.color : colourForField(summary, colourField)) }} />{summary.label ?? summary.id}</h3>
                    <p>{summary.type ?? 'Node'}{meta(summary, 'issue') ? ` · ${meta(summary, 'issue')}` : ''}{selectionCount > 1 ? ` · ${selectionCount} selected` : ''}</p>
                    {isProject && summary.type === 'Work item' && <div className="graph-demo__attributes" aria-label="Work item attributes">
                      {[meta(summary, 'priority'), meta(summary, 'status'), meta(summary, 'label')].map(value =>
                        value && <span key={value} style={{ '--chip-accent': resolveColour(signals[value]) } as CSSProperties}>{value}</span>)}
                      {summary.metadata?.effort != null && <span>{String(summary.metadata.effort)} pts</span>}
                    </div>}
                    {summaryMarked && <p className="graph-demo__anomaly-reason">{meta(summary, 'exception') ?? 'Spatial anomaly'}</p>}
                    {breadcrumb.length > 0 && (
                      <nav className="graph-demo__breadcrumb" aria-label="Parent nodes">
                        {ancestorCount > breadcrumb.length && <span>…</span>}
                        {breadcrumb.map(item => <button type="button" key={item.id} onClick={() => showNode(item.id)}>{item.label ?? item.id}</button>)}
                      </nav>
                    )}
                    <div className="graph-demo__inspector-actions">
                      <button className="ui-button" type="button" onClick={() => graph.current?.focus(summary.id)}>Focus</button>
                      {!!indexed.children.get(summary.id) && <button className="ui-button" type="button" onClick={() => graph.current?.toggle(summary.id)}>{collapsed.has(summary.id) ? 'Expand' : 'Collapse'}</button>}
                      {isProject && summary.type === 'Work item' && <button className="ui-button" type="button" onClick={() => toggleAnomaly(summary)}>{summaryMarked ? 'Move inside' : 'Mark anomaly'}</button>}
                    </div>
                  </>
                ) : selectedEdge && (
                  <>
                    <h3>{selectedEdge.type ?? 'Relationship'}</h3>
                    <p>{edgeCount > 1 ? `${edgeCount} grouped relationships` : selectedEdge.directed ? 'Directed' : 'Undirected'}</p>
                    <div className="graph-demo__breadcrumb" aria-label="Endpoints">
                      <button type="button" onClick={() => showNode(selectedEdge.source)}>{indexed.nodes.get(selectedEdge.source)?.label ?? selectedEdge.source}</button>
                      <button type="button" onClick={() => showNode(selectedEdge.target)}>{indexed.nodes.get(selectedEdge.target)?.label ?? selectedEdge.target}</button>
                    </div>
                  </>
                )}
              </section>
            )}
          </div>

          {(stats?.layoutPending || error) && <div className="graph-demo__notice" role="status">{error || 'Arranging graph…'}</div>}

          <div className="graph-demo__stage-footer">
            {activity && <div className="graph-demo__follow"><Switch label="Follow activity" checked={following} onChange={changeFollowing} /></div>}
            <div className="graph-demo__toolbar" role="group" aria-label="Graph navigation and tools">
              <IconButton icon="fit" label="Fit view" onClick={() => graph.current?.fit()} />
              <IconButton icon={dimension === '3d' ? 'cube' : 'plane'} label={dimension === '3d' ? 'Switch to 2D' : 'Switch to 3D'}
                onClick={() => changeDimension(dimension === '3d' ? '2d' : '3d')} />
              <IconButton icon="activity" label="Live activity" aria-pressed={activity} onClick={toggleActivity} />
              <span className="graph-demo__divider" aria-hidden="true" />
              <IconButton icon="groups" label="Groups and anomalies" ref={groupsButton} aria-expanded={groupsOpen}
                onClick={() => {
                  setControls(false)
                  setGroupsOpen(!groupsOpen)
                }} />
              <IconButton icon="settings" label="Graph settings" ref={settingsButton} aria-expanded={controls} aria-controls="graph-configuration"
                onClick={() => {
                  setGroupsOpen(false)
                  setControls(!controls)
                }} />
              <IconButton icon="help" label="Graph controls" onClick={() => guide.current?.showModal()} />
            </div>
          </div>
        </section>
      </div>

      <footer className="graph-demo__status">
        <span className="graph-demo__backend"><i className="graph-demo__status-dot" data-ready={stats ? '' : undefined} />{stats?.backend === 'canvas' ? 'Canvas' : stats?.backend === 'webgl' ? 'WebGL' : 'Initialising'}</span>
        {stats && <span>{number.format(stats.visibleNodes)} nodes visible</span>}
        {stats && <span>{number.format(stats.visibleEdges)} edges visible</span>}
        <span className="graph-demo__status-layout">{layoutChoices.find(item => item.value === layout)?.label} layout</span>
      </footer>

      <dialog className="graph-demo__guide" ref={guide} aria-labelledby="graph-guide-title">
        <form method="dialog">
          <header className="graph-demo__panel-header">
            <h2 id="graph-guide-title">Graph controls</h2>
            <button className="ui-icon-button" aria-label="Close controls"><Icon name="close" size={17} /></button>
          </header>
          <dl>
            <div><dt>Navigate</dt><dd>Drag to orbit in 3D or pan in 2D. In 3D, hold Shift or use the middle button to pan.</dd></div>
            <div><dt>Zoom</dt><dd>Scroll towards the point of interest, or pinch with two fingers.</dd></div>
            <div><dt>Select</dt><dd>Click a node or edge. Hold Shift to select multiple nodes.</dd></div>
            <div><dt>Explore hierarchy</dt><dd>Double-click a group to expand or collapse it. Double-click a leaf to focus. Use the bracket keys to move to a parent or child.</dd></div>
            <div><dt>Move</dt><dd>Drag nodes to reposition them. Use WASD or arrow keys for camera movement, Q/E for elevation, and Shift to move faster. Press F to fit the view.</dd></div>
          </dl>
          <button className="ui-button ui-button--primary">Done</button>
        </form>
      </dialog>
    </main>
  )
}
