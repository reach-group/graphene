import { useMemo, useRef, useState } from 'react'
import { GraphVisualisation } from '@reach-group/graphene-react/visualisation'
import type { Dimension, GraphEdge, GraphEffects, GraphNode, GraphViewportHandle } from '@reach-group/graphene-react/visualisation'
import { TreeGraph } from '@reach-group/graphene-react/tree'
import type { TreeDirection, TreeEdge, TreeModel } from '@reach-group/graphene-react/tree'
import { HexMark, Icon, IconButton, Segmented, SiteHeader } from './ui'
import { categorical, createColourResolver, graphThemes, treeThemes } from './graph-theme'
import { useTheme } from './theme'
import type { Mode } from './theme'
import { highlight } from './highlight'
import reachDark from '../../lib/graphene-react/assets/reach-logo/dark.svg'
import reachLight from '../../lib/graphene-react/assets/reach-logo/light.svg'
import './Documentation.css'

const install = 'npm install @reach-group/graphene-react react@^19 react-dom@^19'
const installShort = 'npm i @reach-group/graphene-react'

const visualisationExample = `import { GraphVisualisation } from '@reach-group/graphene-react/visualisation'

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
    <GraphVisualisation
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
  { id: 'design', label: 'Design', parentId: 'launch', groupId: 'design', color: categorical[2], size: 3 },
  { id: 'build', label: 'Engineering', parentId: 'launch', groupId: 'build', color: categorical[3], size: 3 },
  { id: 'release', label: 'Release', parentId: 'launch', groupId: 'release', color: categorical[0], size: 3 },
  { id: 'research', label: 'Research', parentId: 'design', groupId: 'design', color: categorical[2], size: 1.9 },
  { id: 'prototype', label: 'Prototype', parentId: 'design', groupId: 'design', color: categorical[2], size: 1.9 },
  { id: 'frontend', label: 'Frontend', parentId: 'build', groupId: 'build', color: categorical[3], size: 1.9 },
  { id: 'backend', label: 'Backend', parentId: 'build', groupId: 'build', color: categorical[3], size: 1.9 },
  { id: 'qa', label: 'QA', parentId: 'release', groupId: 'release', color: categorical[0], size: 1.9 },
  { id: 'deploy', label: 'Deploy', parentId: 'release', groupId: 'release', color: categorical[0], size: 1.9 },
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

const previewEffects: GraphEffects = { transitions: true, highlights: true, groupLabels: false }
const previewAppearance = { farOpacity: 0.55 }
const previewColours = {
  dark: previewNodes,
  light: previewNodes.map(node => ({ ...node, color: createColourResolver('light')(node.color) })),
} satisfies Record<Mode, readonly GraphNode[]>

function useCopy(text: string) {
  const [feedback, setFeedback] = useState('')
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setFeedback('Copied')
      window.setTimeout(() => setFeedback(''), 1800)
    } catch {
      setFeedback('Select the code to copy it.')
    }
  }
  return [feedback, copy] as const
}

function CopyButton({ label, feedback, onCopy }: { label: string; feedback: string; onCopy(): void }) {
  const copied = feedback === 'Copied'
  return <>
    <button type="button" className="docs-copy" aria-label={label} data-copied={copied ? '' : undefined} onClick={onCopy}>
      <Icon name={copied ? 'check' : 'copy'} size={14} />
      <span aria-hidden="true">{copied ? 'Copied' : 'Copy'}</span>
    </button>
    <span className="ui-sr-only" role="status">{feedback}</span>
  </>
}

function CodeSample({ code, label, title }: { code: string; label: string; title?: string }) {
  const [feedback, copy] = useCopy(code)
  const shell = !title
  return <div className="docs-code">
    <div className="docs-code__toolbar">
      <span>{title ?? 'Terminal'}</span>
      <CopyButton label={label} feedback={feedback} onCopy={() => void copy()} />
    </div>
    <pre tabIndex={0}><code>{shell && <span className="docs-code__prompt" aria-hidden="true">$ </span>}{highlight(code, shell)}</code></pre>
  </div>
}

function InstallLine() {
  const [feedback, copy] = useCopy(installShort)
  return <div className="docs-install">
    <code><span className="docs-code__prompt" aria-hidden="true">$ </span>{highlight(installShort, true)}</code>
    <CopyButton label="Copy package install command" feedback={feedback} onCopy={() => void copy()} />
  </div>
}

/** The banner's hexagonal lattice, faded towards the edges. */
function Lattice() {
  return <svg className="docs-lattice" aria-hidden="true" focusable="false">
    <defs>
      <pattern id="docs-hex" width="78" height="45" patternUnits="userSpaceOnUse">
        <path d="M0 22.5 13 0h26l13 22.5L39 45H13ZM52 22.5h26" fill="none" stroke="var(--hex)" strokeWidth="1" />
      </pattern>
    </defs>
    <rect width="100%" height="100%" fill="url(#docs-hex)" />
  </svg>
}

function LivePreview({ theme }: { theme: Mode }) {
  const [renderer, setRenderer] = useState<'visualisation' | 'tree'>('visualisation')
  const [dimension, setDimension] = useState<Dimension>('3d')
  const [direction, setDirection] = useState<TreeDirection>('vertical')
  const [selection, setSelection] = useState<string>()
  const [failed, setFailed] = useState(false)
  const camera = useRef<GraphViewportHandle>(null)
  const visual = renderer === 'visualisation'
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
      <Segmented label="Preview renderer" value={renderer} onChange={setRenderer}
        choices={[{ value: 'visualisation', label: 'Visualisation' }, { value: 'tree', label: 'Tree Graph' }]} />
      <a className="docs-text-link" href={`#${renderer}`}>Open playground</a>
    </div>
    <div className="docs-preview__viewport">
      {visual ? failed ? <p role="status">Visualisation could not load. Try the Tree Graph preview.</p> : (
        <GraphVisualisation
          aria-label="Visualisation preview"
          viewportRef={camera}
          centreNodeId={selection ?? 'launch'}
          fitKey={dimension}
          dimension={dimension}
          layout={dimension === '3d' ? 'spherical' : 'clustered'}
          nodes={previewColours[theme]}
          edges={previewEdges}
          theme={graphThemes[theme]}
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
        theme={treeThemes[theme]}
        onSelect={setSelection}
      />}
    </div>
    <div className="docs-preview__footer">
      {visual ? <Segmented label="Visualisation dimension" value={dimension} onChange={setDimension}
        choices={[{ value: '3d', label: '3D' }, { value: '2d', label: '2D' }]} />
        : <Segmented label="Tree orientation" value={direction} onChange={setDirection}
          choices={[{ value: 'vertical', label: 'Vertical' }, { value: 'horizontal', label: 'Horizontal' }]} />}
      <span className="docs-preview__selection" aria-live="polite">
        {previewNodes.find(node => node.id === selection)?.label ?? 'Select a node to inspect'}
      </span>
      <IconButton icon="fit" label="Fit preview" onClick={() => camera.current?.fit()} />
    </div>
  </section>
}

function Quickstart() {
  const [example, setExample] = useState<'visualisation' | 'tree'>('visualisation')
  const visual = example === 'visualisation'
  return <section id="quickstart" className="docs-section">
    <h2>Quick start</h2>
    <p>Give either renderer a container with a height. Supply your own data and connect the callbacks to your application.</p>
    <Segmented className="docs-quickstart__choices" label="Quick-start example" value={example} onChange={setExample}
      choices={[{ value: 'visualisation', label: 'Visualisation' }, { value: 'tree', label: 'Tree Graph' }]} />
    <CodeSample key={example} label="Copy quick-start example" title={visual ? 'ServiceMap.tsx' : 'DocumentTree.tsx'}
      code={visual ? visualisationExample : treeExample} />
    <a className="docs-text-link" href={`#${example}`}>Try the {visual ? 'Visualisation' : 'Tree Graph'} playground</a>
  </section>
}

function Reference() {
  return <section id="api" className="docs-section">
    <h2>API reference</h2>
    <p>Import a renderer by subpath. The package root also exports both React renderers.</p>
    <div className="docs-reference">
      <article>
        <h3>GraphVisualisation <code className="docs-import">@reach-group/graphene-react/visualisation</code></h3>
        <dl>
          <div><dt>Data</dt><dd><code>nodes</code>, <code>edges</code>, <code>filters</code></dd></div>
          <div><dt>Layout</dt><dd><code>dimension</code>, <code>layout</code>, external positions</dd></div>
          <div><dt>Appearance</dt><dd><code>theme</code>, <code>appearance</code>, <code>effects</code>, <code>labelContent</code></dd></div>
          <div><dt>Interactions</dt><dd><code>interactions</code>, <code>onNodeSelect</code>, <code>onEdgeSelect</code>, <code>onNodeExpand</code></dd></div>
          <div><dt>Handles</dt><dd><code>ref</code> for camera and data updates. <code>viewportRef</code> for shared navigation.</dd></div>
        </dl>
      </article>
      <article>
        <h3>TreeGraph <code className="docs-import">@reach-group/graphene-react/tree</code></h3>
        <dl>
          <div><dt>Data</dt><dd><code>tree</code> with a root and node map, plus optional <code>edges</code></dd></div>
          <div><dt>Layout</dt><dd><code>direction</code>, <code>spacing</code>, <code>pageSize</code>, <code>limits</code></dd></div>
          <div><dt>Appearance</dt><dd><code>theme</code>, <code>renderNode</code>, <code>getNodePresentation</code>, <code>animationDuration</code></dd></div>
          <div><dt>Interactions</dt><dd><code>interactions</code>, <code>onSelect</code>, <code>onToggle</code>, <code>onMore</code></dd></div>
          <div><dt>Handles</dt><dd><code>ref</code> to fit, centre, zoom or reveal a node.</dd></div>
        </dl>
      </article>
    </div>
    <a className="docs-text-link" data-external="" href="https://github.com/reach-group/graphene/tree/master/lib/graphene-react#readme">Full package API and options</a>
  </section>
}

export function Documentation() {
  const theme = useTheme()
  return <div className="docs" id="docs">
    <a className="docs-skip" href="#main">Skip to content</a>
    <SiteHeader page="docs" />
    <main id="main" className="docs-main">
      <div className="docs-hero">
        <Lattice />
        <div className="docs-hero__copy">
          <h1>Interactive graphs for React</h1>
          <p>Show relationships in 2D or 3D, or explore a hierarchy with expandable cards. Try both renderers with the same data.</p>
          <InstallLine />
          <div className="docs-hero__actions">
            <a className="ui-button ui-button--primary" href="#install">Get started <Icon name="arrowDown" size={14} /></a>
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
              <div><dt>WebGL and workers</dt><dd>Visualisation falls back to Canvas 2D when WebGL is unavailable. Its bundled layout worker can use <code>worker-src 'self' blob:</code>. Layout runs on the main thread if the worker cannot start.</dd></div>
              <div><dt>Application state</dt><dd>Control selection and expansion with props. Load and filter data in your app, then pass the results into Graphene.</dd></div>
              <div><dt>DOM integration</dt><dd>Use <code>@reach-group/graphene-react/core</code> to mount Visualisation directly in an HTML element.</dd></div>
            </dl>
          </section>
        </div>
      </div>
    </main>
    <footer className="docs-footer">
      <div className="docs-footer__brand">
        <img className="docs-reach" src={theme === 'dark' ? reachDark : reachLight} alt="Reach Group" width="190" height="14" />
        <a className="site-brand" href="#docs"><HexMark size={18} /><span>Graphene</span></a>
      </div>
      <nav aria-label="Project links">
        <a href="https://github.com/reach-group/graphene" data-external="">GitHub</a>
        <a href="https://www.npmjs.com/package/@reach-group/graphene-react" data-external="">npm package</a>
      </nav>
    </footer>
  </div>
}
