# Graphene

Graphene provides two React renderers. `GraphVisualization` renders a 2D or 3D graph with Three.js, Canvas fallback, and worker-based layout. `TreeGraph` shows a hierarchy with HTML cards and SVG connectors. Applications supply the data, business rules, and surrounding interface. The Visualization engine can also be used directly from the DOM.

## Installation

```sh
npm install @reach-group/graphene-react react@^19 react-dom@^19
# For TypeScript React applications
npm install -D @types/react@^19 @types/react-dom@^19
```

Graphene uses React 19's ref-as-a-prop API. React and React DOM are optional peers so DOM-only consumers can install just `@reach-group/graphene-react` and use the `/core` entry. Three.js is installed as a runtime dependency. Each entry point provides ESM and CommonJS builds with TypeScript declarations.

The graph surface requires a modern browser and mounts when the DOM is available. For server-rendered apps, mount the React adapter in a client component. WebGL rendering falls back to Canvas 2D when unavailable.

The layout worker is bundled. A Content Security Policy can enable the worker with `worker-src 'self' blob:`. Graphene computes layouts synchronously if worker startup or execution fails.

## Quick start with React

Give the graph a host with a measurable width and height. The React adapter attaches focus and touch behavior automatically.

```tsx
import { useRef } from 'react'
import { GraphVisualization } from '@reach-group/graphene-react/visualization'
import type { GraphEdge, GraphHandle, GraphNode } from '@reach-group/graphene-react/visualization'

const nodes: GraphNode[] = [
  { id: 'services', label: 'Services', children: [{ id: 'api', label: 'API' }] },
  { id: 'db', label: 'Database', groupId: 'storage' },
]
const edges: GraphEdge[] = [
  { id: 'query', source: 'api', target: 'db', directed: true },
]

export default function Explorer() {
  const graph = useRef<GraphHandle>(null)
  return (
    <>
      <button onClick={() => graph.current?.fit()}>Fit graph</button>
      <GraphVisualization
        ref={graph}
        aria-label="Service dependencies"
        style={{ height: 560 }}
        nodes={nodes}
        edges={edges}
        dimension="3d"
        theme={{
          background: '#ffffff',
          text: '#242424',
          edge: '#5a5a5a',
          selection: '#212121',
          palette: ['#1d6e5b', '#6944a1', '#235da0'],
        }}
        appearance={{ farOpacity: 0.42 }}
        onNodeSelect={node => console.log(node?.id)}
      />
    </>
  )
}
```

## Quick start with Tree Graph

Pass a root ID and a map of node records. Each node can declare its label, order its child IDs, set its box size, and opt into vertical leaf stacking. Tree Graph manages selection, expansion, and pagination by default.

```tsx
import { TreeGraph } from '@reach-group/graphene-react/tree'
import type { TreeModel } from '@reach-group/graphene-react/tree'

const tree: TreeModel = {
  root: 'docs',
  nodes: new Map([
    ['docs', { id: 'docs', label: 'Documents', children: ['guide', 'api'] }],
    ['guide', { id: 'guide', label: 'Guide', stack: true }],
    ['api', { id: 'api', label: 'API reference', stack: true }],
  ]),
}

export function DocumentTree() {
  return <TreeGraph
    tree={tree}
    style={{ height: 440 }}
    direction="vertical"
    theme="light"
    aria-label="Document hierarchy"
    edges={[{ id: 'reference', source: 'guide', target: 'api', directed: true }]}
    onSelect={id => console.log(id)}
  />
}
```

| Configure | Options |
| --- | --- |
| Layout | `direction`, `spacing`, `cornerRadius`, node `size`, `stack`, and `moreSize`. Use `layoutTree` to compute geometry without mounting a component. |
| Expansion and pagination | `expanded` and `onToggle` control expansion. `pageSize`, `limits`, and `onMore` control pagination. Set `expandable` for branches whose children will arrive later and `loading` while waiting. Pass a fresh model and maps when data changes. |
| Styling and edges | Use a light or dark preset or pass a `TreeTheme`. Additional `TreeEdge` records can set color, width, dashes, direction, and a custom SVG path. |
| Cards | `renderNode` receives the node, placement, selection, zoom detail, and a toggle action. Pagination cards expose `placement.more`. `getNodePresentation` can supply an accessible label, style, and a class that replaces the default card styling. Use `activateOnClick` to invoke `onActivate` with a single click. |
| Interactions | Control selection with `selectedId` and `onSelect`. Pass `null` to clear controlled selection. `related` keeps nodes and connectors emphasized around the selection. `interactions` configures panning, zoom and keyboard input. `animationDuration` controls camera transitions and respects reduced motion. |

Use a `GraphViewportHandle` to fit, centre, zoom, or reveal a node in either renderer. Pass the ref as `ref` on Tree Graph and `viewportRef` on Visualization. Change `fitKey` to refit after an application-level view change. For an offscreen Tree node, `reveal` waits until the caller has expanded or paged its ancestors.

### Custom content in Visualization

Set `labelLeadingSpace` on a labelled node and pass `labelContent` as a map from node ID to decorative React content. Graphene reserves that width during label collision checks and shows the content beside labels that are drawn. Use `onZoomRatioChange` to react to camera distance as a ratio of the fitted distance. Use `interactions` to toggle keyboard input, pan, orbit, wheel and pinch zoom, node dragging, user selection, or double-click activation.

## Quick start with the DOM API

```html
<div id="graph" tabindex="0" aria-label="Service dependencies"
     style="width: 100%; height: 480px; position: relative; touch-action: none"></div>
<script type="module" src="/src/graph.ts"></script>
```

```ts
import { GrapheneCore } from '@reach-group/graphene-react/core'
import type { GraphOptions } from '@reach-group/graphene-react/core'

const options: GraphOptions = {
  nodes: [{ id: 'client', label: 'Client' }, { id: 'server', label: 'Server' }],
  edges: [{ id: 'request', source: 'client', target: 'server', directed: true }],
  dimension: '2d',
  onEdgeSelect: edge => console.log(edge?.id),
}

const graph = new GrapheneCore(document.querySelector<HTMLElement>('#graph')!, options)
graph.focus('server')

// When your view unmounts, call graph.dispose() to release its resources.
```

Treat input records as immutable after passing them to the engine. The model indexes edge records by reference to keep dense graphs smaller. Use stable `nodes` and `edges` array references across React renders. New array references replace the indexed input. Use `update()` for incremental data and keep those array references stable to retain imperative changes. `selectedNodeId` synchronizes selection on prop changes. Use `null` to clear it. With no selection prop, the engine manages selection internally and reports changes through callbacks.

## Public exports and TypeScript interfaces

| Import | Exports |
| --- | --- |
| `@reach-group/graphene-react` | Both React renderers, their types, and the core exports |
| `@reach-group/graphene-react/visualization` | `GraphVisualization` (also exported as `Graphene`) and Visualization types |
| `@reach-group/graphene-react/tree` | `TreeGraph`, its types, `layoutTree`, and the default `treePageSize` |
| `@reach-group/graphene-react/core` | `GrapheneCore` and the core TypeScript types. This entry works without React. |

| Type | Purpose |
| --- | --- |
| `GraphNode` | Requires `id: string`. Optional fields describe the label, type, group, parent or nested children, position, metadata and visual overrides. |
| `GraphEdge` | Requires `id`, `source` and `target`, all strings. The endpoints refer to node IDs. Optional fields describe the relationship, direction, confidence and styling. |
| `GraphOptions` and `GrapheneProps` | Take `nodes: readonly GraphNode[]` and optionally `edges: readonly GraphEdge[]`, configuration and callbacks. The React props add `ref`, `style`, `className` and `aria-label`. |
| `Dimension`, `LayoutName`, `Position`, `Theme` | Type the dimension, layout, coordinate tuple and color theme. |
| `GraphAppearance`, `GraphAnomalyStyle`, `GraphEffects`, `GraphFilters` | Control styling, effects, grouping and visibility. |
| `GraphHandle`, `GraphUpdate`, `GraphCamera`, `GraphActivity`, `GraphStats` | Type imperative controls, patches and diagnostics. |

The [public type definitions](https://github.com/reach-group/graphene/blob/master/lib/graphene-react/src/types.ts) specify every core option. `GrapheneCore.configure(options)` accepts a complete `GraphOptions` object and updates an existing instance.

## Configuration and visibility

- Containment comes from nested `children` or normalized `parentId` values. Traversal is iterative. IDs must be unique within each collection. Duplicate IDs, conflicting nested parents, and containment cycles are rejected. Semantic relationships may be cyclic, parallel, directed, bidirectional, or self-referencing.
- Parent and edge endpoints may arrive in later patches. Missing parents appear as roots until resolved. Edges with unresolved endpoints are indexed and become eligible when their endpoints arrive. Upserts merge node fields and replace edge records. Removing a node removes its existing incident edges and leaves surviving descendants indexed.
- `initialCollapsed` applies at mount and reset. Hidden descendants resolve to their collapsed ancestor. Semantic relationships between visible representatives are aggregated by direction and type, and the edge callback includes the original member IDs.
- Set `hasChildren: true` on a lazily loaded branch. `onNodeExpand(node, signal)` can return a patch or promise, or manage its own data flow. The signal is canceled when the branch collapses or the engine is disposed. `onNodeCollapse` reports the branch being closed.
- The default budgets are 6,000 nodes and 18,000 edges before frustum and screen-space culling. Broad views admit hierarchy representatives first. Focusing and selecting prioritize the relevant branch, ancestors, and relationships. Larger inputs remain searchable and navigable by ID through the imperative API.
- `dimension` defaults to `3d`. The default layouts are `spherical` for 3D and `clustered` for 2D. Also available are `force`, `hierarchical`, `radial`, and `external`. External positions use `node.position = [x, y, z]`. In 2D the final layout has zero depth.
- Supply `theme="dark"`, `theme="light"`, or a custom theme with background, text, edge, selection and palette colors. Nodes can override color and size. Edges support width, weight, confidence, explicit dashed styling and direction.
- `effects` accepts independent switches for drift, breathing, idle rotation, particles, activity orbs, trails, heat, operation highlights, spokes, group labels and transitions. Activity, group labels and transitions are enabled by default. Ambient frames default to a cap of 24 FPS. Reduced-motion preferences disable continuous decorative motion and animated camera/layout transitions.

## Constellation roles and display

Both dimensions use flat, camera-facing circles. In 3D, ordinary nodes fade smoothly with camera-space distance. The nearest ordinary nodes are opaque, and the rear of the constellation defaults to 20% opacity. The same depth range applies to edges, labels, and spokes. Selection and relationship highlights retain higher opacity. Set `appearance.farOpacity` to adjust the rear opacity.

Set `spatialRole: 'core'` on a node to anchor it at the origin in generated layouts. Spherical layout places containment branches in distinct regions with larger radii farther from the core. High-connectivity hubs remain in the interior and ordinary peripheral nodes share a shell.

Use `anomaly: true` or `anomaly: { color, size, outline, pulse, clusterId }` to mark a record independently of its type. Anomalies remain exterior in generated layouts. A shared `clusterId` explicitly groups them, and semantic relationships group anomalies without explicit clusters. Use `appearance.anomaly` for shared styling defaults. An outline can be disabled with `outline: false`. Pulsing is opt-in and respects reduced motion. Generated layouts keep core and anomaly positions under layout control. With the external layout, supplied positions and node dragging remain caller-controlled.

```tsx
graph.current?.update({
  upsertNodes: [{ id: 'migration', anomaly: { color: '#ff8b89', clusterId: 'release' } }],
})
graph.current?.update({ upsertNodes: [{ id: 'migration', anomaly: false }] })
```

These patches preserve the node's type and relationships. Changing classification moves the node to its new placement with the existing transition setting.

| Option | Behavior |
| --- | --- |
| `appearance.colorBy(node)` | Resolve a color using any field or metadata. Anomaly styling has precedence. |
| `appearance.sizeBy(node, connectivity)` | Set the world-space radius. Connectivity counts indexed relationships, including parallel records. |
| `appearance.groupBy(node)` | Change visual groups for colors, labels, and spokes without starting a layout worker. An explicit resolved node color takes precedence over group color. |
| `appearance.layoutGroupBy(node)` | Reposition nodes by the resolved group. Returning `undefined` uses the existing group. |
| `filters.node(node)`, `filters.edge(edge)` | Include records that match the supplied predicates. Filters apply before rendering budgets and collapse aggregation. |
| `filters.showAttributeNodes` | Set to `false` to hide nodes with `attribute: true` and their relationships. Any normal metadata attributes remain available. |
| `highlightDepth` | Highlight displayed semantic relationships up to this many hops from selected nodes. Use a positive integer. The default is one. Traversal considers both endpoints and preserves edge direction visually. |

Color, size, and visual grouping changes reuse positions. Filters reuse positions when all admitted nodes have cached coordinates for the active layout. A filter that makes previously unlaid-out nodes visible starts a warm layout for the resulting view. Keep callback references stable across unrelated React renders.

Containment controls expansion and collapse through a single optional parent. Use separate semantic edges for shared ownership, multiple team memberships, dependencies, and reusable attributes. A priority or status can be stored as metadata, represented as a related node, or both.

## Events and callbacks

| Callback | Signature and meaning |
| --- | --- |
| `onNodeSelect` | `(node: GraphNode \| null, ids: readonly string[]) => void`. Reports the primary node and the selection IDs. |
| `onEdgeSelect` | `(edge: GraphEdge \| null, ids: readonly string[]) => void`. Reports the edge and its original member IDs when grouped. |
| `onNodeExpand` | `(node: GraphNode, signal: AbortSignal) => void \| GraphUpdate \| Promise<void \| GraphUpdate>`. Return a patch to add lazy children. |
| `onNodeCollapse` | `(node: GraphNode) => void`. Reports a collapsed branch. |
| `onError` | `(error: unknown) => void`. Reports initialization or runtime failures where handled by the adapter or engine. |
| `onStats` | `(stats: GraphStats) => void`. Reports backend, visible counts, draw calls, frame timings and layout state. |

```tsx
import { Graphene } from '@reach-group/graphene-react'
import type { GraphNode } from '@reach-group/graphene-react'

const roots: GraphNode[] = [{ id: 'services', label: 'Services', hasChildren: true }]

export default function LazyExplorer() {
  return (
    <Graphene
      style={{ height: 480 }}
      nodes={roots}
      initialCollapsed={['services']}
      onNodeExpand={async (node, signal) => {
        const response = await fetch(`/api/graphs/${encodeURIComponent(node.id)}/children`, { signal })
        if (!response.ok) throw new Error(`Could not load children (${response.status})`)
        const children: GraphNode[] = await response.json()
        return { upsertNodes: children.map(child => ({ ...child, parentId: node.id })) }
      }}
    />
  )
}
```

## Imperative API

| Method | Behavior |
| --- | --- |
| `focus(id)`, `fit()` | Center a node or fit the current admitted region. Focus can reveal a hidden path. |
| `select(ids)`, `selectEdge(id)` | Select a node, several nodes, or an edge. Pass `null` to clear. |
| `expand(id)`, `collapse(id)`, `toggle(id)` | Change branch visibility. `expand` returns a promise for any lazy-loading callback. |
| `setDimension(dimension)`, `setLayout(layout)` | Change camera or layout while retaining selection and camera target. |
| `getCamera()`, `setCamera(partial, animated?)` | Read or adjust target, distance, azimuth, and elevation. Angles use radians. |
| `update(patch)` | Apply node and edge upserts or explicit ID removals. |
| `addActivity(activity)`, `followActivity(id)` | Add a timed activity on a node or edge and optionally follow it. Pass `null` to stop following. Duration uses milliseconds. |
| `getStats()` | Read backend, visible counts, draw calls, CPU frame duration, GPU timer duration when available, and worker turnaround. |
| `reset()`, `dispose()` | Reset view state against the current indexed data, or release resources. Disposal is idempotent. |

## Controls

- Drag empty space to pan in 2D or orbit in 3D. Shift-drag or middle-drag pans in 3D.
- Drag an ordinary node to pin it in the current dimension. Scroll or pinch to zoom. A two-finger drag pans.
- Click to select. Ctrl, Command, or Shift-click a node to extend selection. Double-click or double-tap a node to focus and toggle its children.
- With the surface focused, use WASD or arrows to move and Q/E for vertical movement in 3D. Shift speeds up movement. Use brackets to navigate containment, F or Home to fit, and Escape to clear selection.

## Styling

Set the graph's size through `style`, `className`, or a parent with a measurable width and height. The React host fills its parent by default and supplies the positioning, overflow, and touch styles the graph needs. The DOM API takes a sized host element. Use `theme` and `appearance` to style the canvas contents. No stylesheet import is required.

## Build, test and package

Use Node.js 20.19+ in the 20.x line or 22.12+, and Bun for the unit tests. Install dependencies from the repository root with `bun install --frozen-lockfile`, then run the following from `lib/graphene-react`. In a standalone copy of the package source, you can install with `pnpm install --frozen-lockfile` or `npm install`.

```sh
npm run lint
npm run typecheck
npm test
npm run build
bunx playwright install chromium
npm run test:browser
npm pack --dry-run
npm pack
```

The `prepack` lifecycle builds both module formats and their mapped declarations from a clean `dist` directory, then checks every public entry point in ESM and CommonJS. Use `npm pack`, `bun pack` (an alias for `bun pm pack`), or `pnpm pack` to create the tarball. To try the unpublished build, install the resulting `reach-group-graphene-react-0.2.0.tgz` in a consuming project using `npm install /path/to/reach-group-graphene-react-0.2.0.tgz`.

## Licence

Graphene is distributed under the [MIT licence](LICENSE). The package includes [third-party notices](THIRD_PARTY_NOTICES.md) for Three.js and the generated Vite worker wrapper.

## Verification

The browser suite runs in Chromium and covers real pointer picking and dragging, wheel zoom, incremental updates, lazy loading, repeated branch expansion, camera continuity, forced Canvas, WebGL loss and recovery, and idempotent disposal. Pixel checks cover nodes, relationships, and labels across camera angles on WebGL and Canvas. Browser tests also verify layout-worker reuse for appearance and filter changes and runtime anomaly placement. The unit suite exercises deep containment, cyclic semantic links, layout determinism, and visibility budgets.
