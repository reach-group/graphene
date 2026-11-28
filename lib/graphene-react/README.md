# Graphene

Graphene is a lightweight, customisable graph visualisation library for React and vanilla JavaScript. It renders interactive 2D and 3D graphs using Three.js, with Canvas 2D fallback and worker-based layout processing.

## Features

- Interactive 2D and 3D visualisations.
- Spherical, clustered, force, hierarchical and radial layouts.
- Nested hierarchies with expandable and collapsible nodes.
- Customisable colours, sizing, themes and animations.
- Node grouping, filtering and relationship highlighting.
- Anomaly detection visualisation and configurable styling.
- Incremental updates and lazy loading.
- Keyboard, mouse and touch controls.
- Full TypeScript support.

Try both renderers in the [interactive documentation and playground](https://reach-group.github.io/graphene/).

## Installation

```bash
npm install @reach-group/graphene-react
```

React applications require React 19 and React DOM. Vanilla JavaScript applications can use the `/core` entry point without React.

## React usage

```tsx
import { Graphene } from '@reach-group/graphene-react'

export default function App() {
  return (
    <Graphene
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

## Configuration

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

## API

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

See the [TypeScript definitions](https://github.com/reach-group/graphene/blob/master/lib/graphene-react/src/types.ts) for the complete configuration and API reference.

## Licence

Graphene is distributed under the [MIT licence](https://github.com/reach-group/graphene/blob/HEAD/lib/graphene-react/LICENSE).