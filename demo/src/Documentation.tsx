import { useMemo, useRef, useState } from 'react'
import { GraphVisualization } from '@reach-group/graphene-react/visualization'
import type { Dimension, GraphEdge, GraphEffects, GraphNode, GraphViewportHandle, Theme } from '@reach-group/graphene-react/visualization'
import { TreeGraph } from '@reach-group/graphene-react/tree'
import type { TreeDirection, TreeEdge, TreeModel, TreeTheme } from '@reach-group/graphene-react/tree'
import { IconButton } from './IconButton'
import { readMode, saveMode } from './graph-theme'
import type { Mode } from './graph-theme'
import './Documentation.css'

const install = 'npm install @reach-group/graphene-react react@^19 react-dom@^19'

const visualizationExample = `import { GraphVisualization } from '@reach-group/graphene-react/visualization'

const nodes = [
  { id: 'app', label: 'Application' },
  { id: 'api', label: 'API' },
  { id: 'data', label: 'Database' },
]

const edges = [
  { id: 'request', source: 'app', target: 'api', directed: true },
  { id: 'query', source: 'api', target: 'data', directed: true },
]

export function ServiceMap() {
  return (
    <GraphVisualization
      nodes={nodes}
      edges={edges}
      dimension="2d"
      layout="clustered"
      theme="dark"
      style={{ height: 480 }}
      onNodeSelect={node => console.log(node?.id)}
    />
  )
}`

const treeExample = `import { TreeGraph } from '@reach-group/graphene-react/tree'
import type { TreeModel } from '@reach-group/graphene-react/tree'

const tree: TreeModel = {
  root: 'docs',
  nodes: new Map([
    ['docs', { id: 'docs', label: 'Documentation', children: ['guide', 'api'] }],
    ['guide', { id: 'guide', label: 'Guide', stack: true }],
    ['api', { id: 'api', label: 'API reference', stack: true }],
  ]),
}

export function DocumentTree() {
  return (
    <TreeGraph
      tree={tree}
      direction="vertical"
      theme="light"
      style={{ height: 480 }}
      onSelect={id => console.log(id)}
    />
  )
}`

const navigation = [
  { id: 'install', label: 'Installation' },
  { id: 'quickstart', label: 'Quick start' },
  { id: 'api', label: 'API reference' },
  { id: 'integration', label: 'Integration notes' },
]

const previewNodes: readonly GraphNode[] = [
  { id: 'launch', label: 'Launch', spatialRole: 'core', size: 4.4 },
  { id: 'design', label: 'Design', parentId: 'launch', groupId: 'design', color: '#b299ff', size: 3 },
  { id: 'build', label: 'Engineering', parentId: 'launch', groupId: 'build', color: '#58d9c7', size: 3 },
  { id: 'release', label: 'Release', parentId: 'launch', groupId: 'release', color: '#68adff', size: 3 },
  { id: 'research', label: 'Research', parentId: 'design', groupId: 'design', color: '#b299ff', size: 1.9 },
  { id: 'prototype', label: 'Prototype', parentId: 'design', groupId: 'design', color: '#b299ff', size: 1.9 },
  { id: 'frontend', label: 'Frontend', parentId: 'build', groupId: 'build', color: '#58d9c7', size: 1.9 },
  { id: 'backend', label: 'Backend', parentId: 'build', groupId: 'build', color: '#58d9c7', size: 1.9 },
  { id: 'qa', label: 'QA', parentId: 'release', groupId: 'release', color: '#68adff', size: 1.9 },
  { id: 'deploy', label: 'Deploy', parentId: 'release', groupId: 'release', color: '#68adff', size: 1.9 },
]

const previewLinks: readonly TreeEdge[] = [
  { id: 'handoff', source: 'prototype', target: 'frontend', directed: true },
  { id: 'verification', source: 'backend', target: 'qa', directed: true },
]

const previewEdges: readonly GraphEdge[] = [
  ...previewNodes.flatMap(node => node.parentId ? [{ id: `parent-${node.id}`, source: node.parentId, target: node.id }] : []),
  ...previewLinks.map(({ id, source, target, directed }) => ({ id, source, target, directed, dashed: true })),
]

const previewTree: TreeModel = {
  root: 'launch',
  nodes: new Map(previewNodes.map(node => [node.id, {
    id: node.id, label: node.label,
    children: previewNodes.filter(child => child.parentId === node.id).map(child => child.id),
    size: { w: node.parentId === 'launch' ? 146 : 114, h: 42 },
    stack: node.groupId !== node.id,
  }])),
}

const lightGraph: Theme = {
  background: '#f6f8fc', text: '#263852', edge: '#647d9c', selection: '#172d49',
  palette: ['#684bc7', '#208477', '#286cc4'],
}
const darkGraph: Theme = {
  background: '#101923', text: '#dbe9f8', edge: '#6888a3', selection: '#f1f9ff',
  palette: ['#b299ff', '#58d9c7', '#68adff'],
}
const lightTree: TreeTheme = { background: '#f6f8fc', edge: '#869ab4', relationship: '#6f50c9' }
const darkTree: TreeTheme = {
  background: '#101923', grid: '#1d2e3e', node: '#142233', text: '#dbe9f8', border: '#344c65',
  edge: '#546f8a', highlightedEdge: '#bacfe4', selection: '#58d9c7', relationship: '#b299ff',
}
const previewEffects: GraphEffects = { transitions: true, highlights: true, groupLabels: false }
const previewAppearance = { farOpacity: 0.55 }

function CodeSample({ code, label, title }: { code: string; label: string; title?: string }) {
  const [feedback, setFeedback] = useState('')
  async function copy() {
    try {
      await navigator.clipboard.writeText(code)
      setFeedback('Copied')
    } catch {
      setFeedback('Select the code to copy it.')
    }
  }
  return <div className="docs-code">
    <div className="docs-code__toolbar">
      <span>{title ?? 'Terminal'}</span>
      <button type="button" aria-label={label} onClick={() => void copy()}>{feedback === 'Copied' ? 'Copied' : 'Copy'}</button>
    </div>
    <pre tabIndex={0}><code>{code}</code></pre>
    <span className="docs-sr-only" role="status">{feedback}</span>
  </div>
}

function LivePreview({ theme }: { theme: Mode }) {
  const [renderer, setRenderer] = useState<'visualization' | 'tree'>('visualization')
  const [dimension, setDimension] = useState<Dimension>('3d')
  const [direction, setDirection] = useState<TreeDirection>('vertical')
  const [selection, setSelection] = useState<string>()
  const [failed, setFailed] = useState(false)
  const camera = useRef<GraphViewportHandle>(null)
  const visual = renderer === 'visualization'
  const related = useMemo(() => {
    const ids = new Set<string>()
    for (const { source, target } of previewEdges) {
      if (source === selection) ids.add(target)
      if (target === selection) ids.add(source)
    }
    return ids
  }, [selection])
  return <section className="docs-preview" id="preview" aria-label="Live preview">
    <div className="docs-preview__header">
      <div className="docs-segmented" role="group" aria-label="Preview renderer">
        <button type="button" aria-pressed={visual} onClick={() => setRenderer('visualization')}>Visualization</button>
        <button type="button" aria-pressed={!visual} onClick={() => setRenderer('tree')}>Tree Graph</button>
      </div>
      <a href={`#${renderer}`}>Open playground <span aria-hidden>↗</span></a>
    </div>
    <div className="docs-preview__viewport">
      {visual ? failed ? <p role="status">Visualization could not load. Try the Tree Graph preview.</p> : (
        <GraphVisualization
          aria-label="Visualization preview"
          viewportRef={camera}
          centreNodeId={selection ?? 'launch'}
          fitKey={dimension}
          dimension={dimension}
          layout={dimension === '3d' ? 'spherical' : 'clustered'}
          nodes={previewNodes}
          edges={previewEdges}
          theme={theme === 'dark' ? darkGraph : lightGraph}
          effects={previewEffects}
          appearance={previewAppearance}
          selectedNodeId={selection ?? null}
          onNodeSelect={node => setSelection(node?.id)}
          onError={() => setFailed(true)}
        />
      ) : <TreeGraph
        aria-label="Tree Graph preview"
        ref={camera}
        tree={previewTree}
        edges={previewLinks}
        direction={direction}
        selectedId={selection ?? null}
        related={related}
        theme={theme === 'dark' ? darkTree : lightTree}
        onSelect={setSelection}
      />}
    </div>
    <div className="docs-preview__footer">
      {visual ? <div className="docs-segmented" role="group" aria-label="Visualization dimension">
        <button type="button" aria-pressed={dimension === '3d'} onClick={() => setDimension('3d')}>3D</button>
        <button type="button" aria-pressed={dimension === '2d'} onClick={() => setDimension('2d')}>2D</button>
      </div> : <div className="docs-segmented" role="group" aria-label="Tree orientation">
        <button type="button" aria-pressed={direction === 'vertical'} onClick={() => setDirection('vertical')}>Vertical</button>
        <button type="button" aria-pressed={direction === 'horizontal'} onClick={() => setDirection('horizontal')}>Horizontal</button>
      </div>}
      <span className="docs-preview__selection" aria-live="polite">
        {previewNodes.find(node => node.id === selection)?.label ?? 'Select a node to inspect'}
      </span>
      <IconButton icon="fit" label="Fit preview" onClick={() => camera.current?.fit()} />
    </div>
  </section>
}

function Quickstart() {
  const [example, setExample] = useState<'visualization' | 'tree'>('visualization')
  const visual = example === 'visualization'
  return <section id="quickstart" className="docs-section">
    <h2>Quick start</h2>
    <p>Give either renderer a container with a height. Supply your own data and connect the callbacks to your application.</p>
    <div className="docs-segmented docs-quickstart__choices" role="group" aria-label="Quick-start example">
      <button type="button" aria-pressed={visual} onClick={() => setExample('visualization')}>Visualization</button>
      <button type="button" aria-pressed={!visual} onClick={() => setExample('tree')}>Tree Graph</button>
    </div>
    <CodeSample key={example} label="Copy quick-start example" title={visual ? 'ServiceMap.tsx' : 'DocumentTree.tsx'}
      code={visual ? visualizationExample : treeExample} />
    <a className="docs-text-link" href={`#${example}`}>Try the {visual ? 'Visualization' : 'Tree Graph'} playground <span aria-hidden>↗</span></a>
  </section>
}

function Reference() {
  return <section id="api" className="docs-section">
    <h2>API reference</h2>
    <p>Import a renderer by subpath. The package root also exports both React renderers.</p>
    <div className="docs-reference">
      <article>
        <h3>GraphVisualization</h3>
        <code className="docs-import">/visualization</code>
        <dl>
          <div><dt>Data</dt><dd><code>nodes</code>, <code>edges</code>, <code>filters</code></dd></div>
          <div><dt>Layout</dt><dd><code>dimension</code>, <code>layout</code>, external positions</dd></div>
          <div><dt>Appearance</dt><dd><code>theme</code>, <code>appearance</code>, <code>effects</code>, <code>labelContent</code></dd></div>
          <div><dt>Interactions</dt><dd><code>interactions</code>, <code>onNodeSelect</code>, <code>onEdgeSelect</code>, <code>onNodeExpand</code></dd></div>
          <div><dt>Handles</dt><dd><code>ref</code> for camera and data updates. <code>viewportRef</code> for shared navigation.</dd></div>
        </dl>
      </article>
      <article>
        <h3>TreeGraph</h3>
        <code className="docs-import">/tree</code>
        <dl>
          <div><dt>Data</dt><dd><code>tree</code> with a root and node map, plus optional <code>edges</code></dd></div>
          <div><dt>Layout</dt><dd><code>direction</code>, <code>spacing</code>, <code>pageSize</code>, <code>limits</code></dd></div>
          <div><dt>Appearance</dt><dd><code>theme</code>, <code>renderNode</code>, <code>getNodePresentation</code>, <code>animationDuration</code></dd></div>
          <div><dt>Interactions</dt><dd><code>interactions</code>, <code>onSelect</code>, <code>onToggle</code>, <code>onMore</code></dd></div>
          <div><dt>Handles</dt><dd><code>ref</code> to fit, centre, zoom or reveal a node.</dd></div>
        </dl>
      </article>
    </div>
    <a className="docs-text-link" href="https://github.com/reach-group/graphene/tree/master/lib/graphene-react#readme">Full package API and options <span aria-hidden>↗</span></a>
  </section>
}

export function Documentation() {
  const [theme, setTheme] = useState(readMode)
  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark'
    setTheme(next)
    saveMode(next)
  }
  return <div className="docs" data-theme={theme} id="docs">
    <a className="docs-skip" href="#main">Skip to content</a>
    <header className="docs-header">
      <div className="docs-header__inner">
        <a className="docs-brand" href="#docs"><span aria-hidden>G</span>Graphene</a>
        <nav aria-label="Main navigation">
          <a href="#quickstart">Quick start</a>
          <a href="#api">API reference</a>
          <a href="#visualization">Playground</a>
        </nav>
        <div className="docs-header__actions">
          <a href="https://github.com/reach-group/graphene">GitHub <span aria-hidden>↗</span></a>
          <IconButton icon={theme === 'dark' ? 'sun' : 'moon'} label={theme === 'dark' ? 'Use light theme' : 'Use dark theme'} onClick={toggleTheme} />
        </div>
      </div>
    </header>
    <main id="main" className="docs-main">
      <div className="docs-hero">
        <div className="docs-hero__copy">
          <p className="docs-hero__package">@reach-group/graphene-react</p>
          <h1>Interactive graphs for React</h1>
          <p>Show relationships in 2D or 3D, or explore a hierarchy with expandable cards. Try both renderers with the same data.</p>
          <div className="docs-hero__actions">
            <a className="docs-primary" href="#install">Get started <span aria-hidden>↓</span></a>
            <a className="docs-text-link" href="#api">Browse the API</a>
          </div>
        </div>
        <LivePreview theme={theme} />
      </div>
      <div className="docs-guide">
        <nav className="docs-toc" aria-label="On this page">
          <span>On this page</span>
          {navigation.map(item => <a key={item.id} href={`#${item.id}`}>{item.label}</a>)}
        </nav>
        <div className="docs-guide__content">
          <section className="docs-section" id="install">
            <h2>Installation</h2>
            <p>Graphene’s React components use React 19. For TypeScript, install the matching React and React DOM types.</p>
            <CodeSample code={install} label="Copy install command" />
          </section>
          <Quickstart />
          <Reference />
          <section className="docs-section" id="integration">
            <h2>Integration notes</h2>
            <dl className="docs-notes">
              <div><dt>Server rendering</dt><dd>Mount the React renderers in a client component and give the host a measurable width and height.</dd></div>
              <div><dt>WebGL and workers</dt><dd>Visualization falls back to Canvas 2D when WebGL is unavailable. Its bundled layout worker can use <code>worker-src 'self' blob:</code>. Layout runs on the main thread if the worker cannot start.</dd></div>
              <div><dt>Application state</dt><dd>Control selection and expansion with props. Load and filter data in your app, then pass the results into Graphene.</dd></div>
              <div><dt>DOM integration</dt><dd>Use <code>@reach-group/graphene-react/core</code> to mount Visualization directly in an HTML element.</dd></div>
            </dl>
          </section>
        </div>
      </div>
    </main>
    <footer className="docs-footer">
      <a className="docs-brand" href="#docs"><span aria-hidden>G</span>Graphene</a>
      <a href="https://www.npmjs.com/package/@reach-group/graphene-react">npm package <span aria-hidden>↗</span></a>
    </footer>
  </div>
}
