# Graphene Explorer

Explore project plans, software dependencies, organizational structures, knowledge graphs, database relationships, and business entities. The dataset selector switches examples. Use the toolbar to fit the graph, switch between 2D and 3D, start live activity, inspect groups and anomalies, change graph settings, open the controls guide, or toggle the theme. The theme is saved in the browser.

Run the demo from the workspace root.

```sh
bun install --frozen-lockfile
bun run dev
```

To check the production demo after a workspace build, run `bun run --filter graphene-demo test:browser`. The shared graph implementation and integration guide live in the [Graphene package](../lib/graphene/README.md).

From the workspace root, run `bun run benchmark` to measure the renderer using the demo’s synthetic datasets. See the [benchmark report](BENCHMARK.md).
