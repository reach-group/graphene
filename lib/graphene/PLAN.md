# Graphene implementation history

Graphene uses one indexed model and camera controller. The Three.js surface and Canvas fallback share projected coordinates and input behavior. The library is an independent Bun workspace package with its own verification tooling. Graphene Explorer consumes the public package.

- [x] Define public types and verify iterative containment, relationship indexing, visibility and incremental changes.
- [x] Implement deterministic layouts and a cancellable module worker with transferable buffers.
- [x] Build the batched renderer, camera controller, picking, effects and disposal.
- [x] Connect the imperative engine and thin React adapter.
- [x] Build synthetic examples and the interactive demo.
- [x] Run unit and browser verification, collect the sparse and dense benchmark matrix, and document the API and measured limits.

The initial implementation included 15 unit tests, Chromium lifecycle tests on both backends, and ten measured WebGL benchmark cases. See [benchmark report](../../my-app/BENCHMARK.md) for the full measurements.

## Constellation refinement

- [x] Replace shaded spheres with a shared instanced circle pipeline. Use camera-relative depth for nodes, labels, and edges.
- [x] Add explicit core and anomaly placement, including constrained external clusters and stable incremental transitions.
- [x] Expose appearance callbacks, attribute visibility, filters, and relationship highlights while preserving layout for display-only changes.
- [x] Add a project-management dataset and controls to demonstrate shared entities and anomaly updates.
- [x] Verify camera rotation, picking, focus and collapse, display changes, worker placement, and the large-graph benchmark.

Refinement verification includes 24 unit tests, WebGL and Canvas pixel and picking checks, desktop and mobile project demo checks, and twelve measured benchmark cases.
