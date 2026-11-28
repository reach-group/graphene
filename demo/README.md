# Graphene

Run the demo from the workspace root.

```sh
bun install --frozen-lockfile
bun run dev
```

Use the header switch to open either standalone renderer. The Visualization settings demonstrate 2D and 3D layouts, filtering, motion, node dragging, and custom label content. Tree settings demonstrate direction, branch pagination, node cards, relationship styling, camera animation, and wheel and pinch zoom. Each example has theme and fit controls.

To check the production demo after a workspace build, run `bun run --filter graphene-demo test:browser`. The shared graph implementation and integration guide live in the [Graphene package](../lib/graphene-react/README.md).

