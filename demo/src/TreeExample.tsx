import { useMemo, useRef, useState } from 'react'
import { TreeGraph } from '@reach-group/graphene-react/tree'
import type { GraphViewportHandle, TreeDirection, TreeEdge, TreeModel, TreeNode, TreeNodeContext } from '@reach-group/graphene-react/tree'
import { IconButton } from './IconButton'
import { readMode, saveMode } from './graph-theme'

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
  { id: 'reference', source: 'Research', target: 'Engineering', color: '#7c83f6', dash: false, width: 2 },
]

function customCard({ node, placement, detail, toggleable, toggle }: TreeNodeContext) {
  if (placement.more) return <>Show {placement.more.remaining} more</>
  if (detail === 'minimal') return <span className="graph-demo__label-dot" />
  return <>
    <span><strong>{node?.label}</strong>{detail === 'full' && <small className="tree-example__caption">{placement.childCount ? `${placement.childCount} entries` : 'Document'}</small>}</span>
    {toggleable && <button type="button" className="graph-demo__button" aria-label={placement.expanded ? 'Collapse' : 'Expand'}
      onClick={event => { event.stopPropagation(); toggle() }}>{placement.expanded ? '−' : '+'}</button>}
  </>
}

export function TreeExample({ onVisualization }: { onVisualization(): void }) {
  const [direction, setDirection] = useState<TreeDirection>('vertical')
  const [theme, setTheme] = useState(readMode)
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
  return <main className="graph-demo" data-theme={theme}>
    <header className="graph-demo__header">
      <a className="graph-demo__brand" href="#docs">Graphene</a>
      <a className="graph-demo__docs-link" href="#docs">Documentation</a>
      <button type="button" className="graph-demo__button" onClick={onVisualization}>Visualization</button>
    </header>
    <div className="graph-demo__main">
      <aside className="graph-demo__sidebar" id="tree-configuration" aria-label="Tree configuration" hidden={!settings}>
        <header className="graph-demo__panel-header">
          <h2>Tree settings</h2>
          <button className="graph-demo__close" type="button" aria-label="Close tree settings" onClick={() => setSettings(false)}>×</button>
        </header>
        <div className="graph-demo__section">
          <div className="graph-demo__field">
            <label htmlFor="tree-direction">Layout</label>
            <select id="tree-direction" value={direction} onChange={event => setDirection(event.target.value as TreeDirection)}>
              <option value="vertical">Vertical</option>
              <option value="horizontal">Horizontal</option>
            </select>
          </div>
          <div className="graph-demo__field">
            <label htmlFor="tree-page-size">Children per branch</label>
            <select id="tree-page-size" value={pageSize} onChange={event => setPageSize(Number(event.target.value))}>
              {[2, 4, 8].map(size => <option key={size}>{size}</option>)}
            </select>
          </div>
        </div>
        <div className="graph-demo__section">
          {([
            ['Show relationships', links, setLinks], ['Custom node content', custom, setCustom],
            ['Camera animation', motion, setMotion], ['Wheel and pinch zoom', wheel, setWheel],
          ] as const).map(([label, checked, change]) => <label key={label} className="graph-demo__toggle">
            <span>{label}</span><input type="checkbox" checked={checked} onChange={event => change(event.target.checked)} />
          </label>)}
        </div>
      </aside>
      <section className="graph-demo__stage" aria-label="Tree Graph">
        <div className="graph-demo__surface">
          <TreeGraph key={pageSize} tree={tree} ref={camera} direction={direction} pageSize={pageSize}
            edges={links ? edges : undefined} theme={theme} interactions={interactions} related={related}
            selectedId={selected ?? null} onSelect={setSelected} animationDuration={motion ? 200 : 0}
            renderNode={custom ? customCard : undefined} />
        </div>
        <div className="graph-demo__stage-footer">
          <div className="graph-demo__toolbar" role="group" aria-label="Tree navigation and tools">
            <IconButton icon="fit" label="Fit tree" onClick={() => camera.current?.fit()} />
            <IconButton icon="settings" label="Tree settings" aria-expanded={settings} aria-controls="tree-configuration"
              onClick={() => setSettings(!settings)} />
            <IconButton icon={theme === 'dark' ? 'sun' : 'moon'} label={theme === 'dark' ? 'Use light theme' : 'Use dark theme'}
              onClick={() => { const next = theme === 'dark' ? 'light' : 'dark'; setTheme(next); saveMode(next) }} />
          </div>
        </div>
      </section>
    </div>
    <footer className="graph-demo__status">{selected ? `Selected: ${tree.nodes.get(selected)?.label ?? selected}` : 'Library hierarchy'}</footer>
  </main>
}
