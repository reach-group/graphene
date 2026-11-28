# Graphene documentation and playground

Run the documentation and playground from the workspace root.

```sh
bun install --frozen-lockfile
bun run dev
```

The home page includes installation instructions, copyable examples, an API reference, and a live preview that switches renderers without leaving the documentation. Follow the playground links or open `#visualization` and `#tree` directly to try the full configurations. The Visualization settings demonstrate 2D and 3D layouts, filtering, motion, node dragging, and custom label content. Tree settings demonstrate direction, branch pagination, node cards, relationship styling, camera animation, and wheel and pinch zoom. Each example has theme and fit controls.

To check the production demo after a workspace build, run `bun run --filter graphene-demo test:browser`. The shared graph implementation and integration guide live in the [Graphene package](../lib/graphene-react/README.md).

