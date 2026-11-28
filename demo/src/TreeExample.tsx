import { useMemo, useRef, useState } from 'react'
import { TreeGraph } from '@reach-group/graphene-react/tree'
import type { GraphViewportHandle, TreeDirection, TreeEdge, TreeModel, TreeNode, TreeNodeContext } from '@reach-group/graphene-react/tree'
import { DemoSwitch, IconButton, SelectField, SiteHeader, Switch } from './ui'
import { treeThemes } from './graph-theme'
import { useTheme } from './theme'

const shelves = ['Design', 'Engineering', 'Research']
const entries: TreeNode[] = [{ id: 'collection', label: 'Library', children: shelves, size: { w: 160, h: 54 } }]
for (const shelf of shelves) {
  const children = Array.from({ length: 8 }, (_, index) => `${shelf} ${index + 1}`)
  entries.push({ id: shelf, label: shelf, children, size: { w: 180, h: 50 } })
  entries.push(...children.map(id => ({ id, label: id, stack: true, size: { w: 148, h: 40 } })))
}
const tree: TreeModel = { root: 'collection', nodes: new Map(entries.map(node => [node.id, node])) }
const edges: readonly TreeEdge[] = [
  { id: 'review', source: 'Design', target: 'Engineering', directed: true },
  { id: 'reference', source: 'Research', target: 'Engineering', color: '#d03339', dash: false, width: 2 },
]

function customCard({ node, placement, detail, toggleable, toggle }: TreeNodeContext) {
  if (placement.more) return <>Show {placement.more.remaining} more</>
  if (detail === 'minimal') return <span className="graph-demo__label-dot" />
  return <>
    <span><strong>{node?.label}</strong>{detail === 'full' && <small className="tree-example__caption">{placement.childCount ? `${placement.childCount} entries` : 'Document'}</small>}</span>
    {toggleable && <button type="button" className="tree-example__toggle" aria-label={placement.expanded ? 'Collapse' : 'Expand'}
      onClick={event => { event.stopPropagation(); toggle() }}>{placement.expanded ? '−' : '+'}</button>}
  </>
}

export function TreeExample() {
  const [direction, setDirection] = useState<TreeDirection>('vertical')
  const theme = useTheme()
  const [motion, setMotion] = useState(true)
  const [wheel, setWheel] = useState(true)
  const [links, setLinks] = useState(false)
  const [custom, setCustom] = useState(false)
  const [pageSize, setPageSize] = useState(4)
  const [selected, setSelected] = useState<string>()
  const [settings, setSettings] = useState(false)
  const camera = useRef<GraphViewportHandle>(null)
  const interactions = useMemo(() => ({ zoom: wheel }), [wheel])
  const related = useMemo(() => {
    const set = new Set<string>()
    for (const node of entries) {
      if (node.children?.includes(selected ?? '')) set.add(node.id)
      if (node.id === selected) for (const id of node.children ?? []) set.add(id)
    }
    return set
  }, [selected])
  const settingsButton = useRef<HTMLButtonElement>(null)
  function closeSettings() {
    setSettings(false)
    settingsButton.current?.focus()
  }
  return <main className="graph-demo" onKeyDown={event => { if (event.key === 'Escape' && settings) closeSettings() }}>
    <SiteHeader page="demo" />
    <div className="graph-demo__main">
      <aside className="graph-demo__sidebar" id="tree-configuration" aria-label="Tree configuration" hidden={!settings}>
        <header className="graph-demo__panel-header">
          <h2>Tree settings</h2>
          <IconButton icon="close" label="Close tree settings" tip="none" onClick={closeSettings} />
        </header>
        <div className="graph-demo__section">
          <h2>Layout</h2>
          <SelectField id="tree-direction" label="Layout" value={direction} onChange={setDirection}
            choices={[{ value: 'vertical', label: 'Vertical' }, { value: 'horizontal', label: 'Horizontal' }]} />
          <SelectField id="tree-page-size" label="Children per branch" value={pageSize} onChange={setPageSize}
            choices={[2, 4, 8].map(size => ({ value: size, label: String(size) }))} />
        </div>
        <div className="graph-demo__section">
          <h2>Content and motion</h2>
          {([
            ['Show relationships', links, setLinks], ['Custom node content', custom, setCustom],
            ['Camera animation', motion, setMotion], ['Wheel and pinch zoom', wheel, setWheel],
          ] as const).map(([label, checked, change]) => <Switch key={label} label={label} checked={checked} onChange={change} />)}
        </div>
      </aside>
      <section className="graph-demo__stage" aria-label="Tree Graph">
        <div className="graph-demo__surface">
          <TreeGraph key={pageSize} tree={tree} ref={camera} direction={direction} pageSize={pageSize}
            edges={links ? edges : undefined} theme={treeThemes[theme]} interactions={interactions} related={related}
            selectedId={selected ?? null} onSelect={setSelected} animationDuration={motion ? 200 : 0}
            renderNode={custom ? customCard : undefined} />
        </div>
        <div className="graph-demo__stage-heading">
          <DemoSwitch current="tree" />
          <h1>Library</h1>
          <p className="graph-demo__counts">3 shelves · 24 entries · {direction === 'vertical' ? 'Vertical' : 'Horizontal'} layout</p>
        </div>
        <div className="graph-demo__stage-footer">
          <div className="graph-demo__toolbar" role="group" aria-label="Tree navigation and tools">
            <IconButton icon="fit" label="Fit tree" onClick={() => camera.current?.fit()} />
            <span className="graph-demo__divider" aria-hidden="true" />
            <IconButton icon="settings" label="Tree settings" ref={settingsButton} aria-expanded={settings} aria-controls="tree-configuration"
              onClick={() => setSettings(!settings)} />
          </div>
        </div>
      </section>
    </div>
    <footer className="graph-demo__status">
      <span className="graph-demo__backend"><i className="graph-demo__status-dot" data-ready="" />DOM</span>
      <span>{selected ? `Selected: ${tree.nodes.get(selected)?.label ?? selected}` : 'Library hierarchy'}</span>
      <span className="graph-demo__status-layout">Double-click a branch to collapse it</span>
    </footer>
  </main>
}
