![Graphene](https://raw.githubusercontent.com/reach-group/graphene/master/lib/graphene-react/assets/banner.svg)

A customisable graph library for React and vanilla JavaScript. Visualisation renders interactive 2D and 3D graphs using Three.js, with Canvas 2D fallback and worker-based layout. Tree Graph displays hierarchies with expandable HTML cards and SVG connectors.

## Features

- Interactive 2D and 3D visualisations.
- Spherical, clustered, force, hierarchical and radial layouts.
- Expandable hierarchies, vertical and horizontal tree layouts, and branch pagination.
- Customisable colours, sizing, themes and animations.
- Node grouping, filtering and relationship highlighting.
- Anomaly visualisation and configurable styling.
- Incremental updates and lazy loading.
- Keyboard, mouse and touch controls.
- Full TypeScript support.

Try both renderers in the [interactive documentation and playground](https://reach-group.github.io/graphene/).

## Installation

```bash
npm install @reach-group/graphene-react
```

React applications require React 19 and React DOM. Vanilla JavaScript applications can use the `/core` entry point without React.

## Visualisation in React

```tsx
import { GraphVisualisation } from '@reach-group/graphene-react/visualisation'

export default function App() {
  return (
    <GraphVisualisation
      style={{ height: 500 }}
      dimension="3d"
      theme="dark"
      nodes={[
        { id: '1', label: 'Application' },
        { id: '2', label: 'Database' },
      ]}
      edges={[
        { id: 'e1', source: '1', target: '2' },
      ]}
    />
  )
}
```

## Tree Graph in React

```tsx
import { TreeGraph } from '@reach-group/graphene-react/tree'
import type { TreeModel } from '@reach-group/graphene-react/tree'

const tree: TreeModel = {
  root: 'app',
  nodes: new Map([
    ['app', { id: 'app', label: 'Application', children: ['db'] }],
    ['db', { id: 'db', label: 'Database' }],
  ]),
}

export function ApplicationTree() {
  return <TreeGraph tree={tree} direction="vertical" style={{ height: 500 }} />
}
```

Use `renderNode` for custom card content, `theme` for colours, and `animationDuration` for camera motion. Control expansion with `expanded` and `onToggle`. Both renderers accept a viewport handle for fit, centre, zoom, and reveal.

## JavaScript usage

```ts
import { GrapheneCore } from '@reach-group/graphene-react/core'

const graph = new GrapheneCore(
  document.getElementById('graph')!,
  {
    nodes: [
      { id: '1', label: 'Application' },
      { id: '2', label: 'Database' },
    ],
    edges: [
      { id: 'e1', source: '1', target: '2' },
    ],
  }
)
```

## Visualisation configuration

| Option | Description |
|---|---|
| `nodes` | Graph entities and hierarchies |
| `edges` | Relationships between nodes |
| `dimension` | 2D or 3D rendering |
| `layout` | Spatial arrangement |
| `theme` | Light, dark or custom colours |
| `appearance` | Node and relationship styling |
| `effects` | Animations and visual effects |
| `filters` | Node and relationship visibility |

## Visualisation methods

| Method | Description |
|---|---|
| `focus()` | Focus on a node |
| `fit()` | Fit the graph within the viewport |
| `select()` | Select nodes |
| `expand()` | Expand a hierarchy |
| `collapse()` | Collapse a hierarchy |
| `update()` | Update nodes and relationships |
| `setDimension()` | Switch between 2D and 3D |
| `setLayout()` | Change the layout |
| `getStats()` | Retrieve performance statistics |
| `reset()` | Reset the graph |
| `dispose()` | Release resources |

## Development

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

## Documentation

See the [interactive API reference](https://reach-group.github.io/graphene/#api) and the public definitions for [Visualisation options](https://github.com/reach-group/graphene/blob/master/lib/graphene-react/src/types.ts) and [Tree Graph props](https://github.com/reach-group/graphene/blob/master/lib/graphene-react/src/TreeGraph.tsx). The package provides ES module and CommonJS builds with TypeScript declarations.

## Licence

Graphene is distributed under the [MIT licence](https://github.com/reach-group/graphene/blob/HEAD/lib/graphene-react/LICENSE).
