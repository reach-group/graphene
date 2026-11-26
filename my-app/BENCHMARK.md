# Graphene browser benchmark

All 12 cases ran at approximately 60 FPS with two WebGL draw calls and matched the original implementation’s visible node and edge counts. The largest Atlas Checkout cases indexed 100,000 nodes and 1,199,102 relationships.

## Comparison on the same machine

| Metric | Before extraction | Packaged Graphene |
| --- | --- | --- |
| Frame p95 (ms) | 16.7–16.8 | 16.7–16.8 |
| CPU frame p95 (ms) | 1.1–7.2 | 2.1–8.1 |
| Input p95 (ms) | 17.3–19.0 | 17.1–20.6 |
| Layout (ms) | 60.5–147.4 | 35.2–113.6 |

The ranges describe variability across workloads in a run. Startup and frame-time measurements also vary between runs.

## Rendering during interaction

| Dataset | View | Indexed nodes | Density | Indexed edges | Visible nodes / edges | FPS | Frame p95 ms | CPU frame p95 ms | GPU frame p95 ms | Input p95 ms | Draw calls |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Software | 3D | 500 | sparse | 1,022 | 500 / 1,022 | 60.0 | 16.7 | 2.1 | 0.9 | 18.3 | 2 |
| Software | 3D | 500 | dense | 5,952 | 500 / 5,952 | 60.0 | 16.8 | 3.4 | 2.3 | 17.9 | 2 |
| Software | 3D | 2,000 | sparse | 4,101 | 2,000 / 4,101 | 60.0 | 16.7 | 3.1 | 1.7 | 18.2 | 2 |
| Software | 3D | 2,000 | dense | 24,031 | 2,000 / 18,000 | 60.0 | 16.7 | 3.9 | 7.6 | 18.0 | 2 |
| Software | 3D | 10,000 | sparse | 20,522 | 6,000 / 11,235 | 60.0 | 16.7 | 4.2 | 4.8 | 17.7 | 2 |
| Software | 3D | 10,000 | dense | 120,452 | 6,000 / 18,000 | 60.0 | 16.7 | 5.2 | 8.1 | 17.1 | 2 |
| Software | 3D | 50,000 | sparse | 102,627 | 6,000 / 7,488 | 60.0 | 16.8 | 3.5 | 3.2 | 17.7 | 2 |
| Software | 3D | 50,000 | dense | 602,557 | 6,000 / 17,847 | 60.0 | 16.7 | 6.4 | 7.1 | 17.8 | 2 |
| Software | 3D | 100,000 | sparse | 205,259 | 6,000 / 6,903 | 60.5 | 16.7 | 3.8 | 2.4 | 19.0 | 2 |
| Software | 3D | 100,000 | dense | 1,205,189 | 6,000 / 12,131 | 60.0 | 16.8 | 4.9 | 5.4 | 17.9 | 2 |
| Atlas Checkout | 3D | 100,000 | dense | 1,199,102 | 6,000 / 18,000 | 60.0 | 16.8 | 7.5 | 8.2 | 19.7 | 2 |
| Atlas Checkout | 2D | 100,000 | dense | 1,199,102 | 6,000 / 18,000 | 60.0 | 16.7 | 8.1 | 14.4 | 20.6 | 2 |

## Startup, layout and memory

| Dataset | View | Indexed nodes | Density | Construction ms | First graph frame ms | Layout ms | Renderer CPU | GPU process CPU | JS heap MiB | Backing storage MiB |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Software | 3D | 500 | sparse | 14.9 | 44.9 | 35.2 | 18.3% | 10.7% | 4.2 | 6.7 |
| Software | 3D | 500 | dense | 11.8 | 37.3 | 43.6 | 20.9% | 7.9% | 5.9 | 8.3 |
| Software | 3D | 2,000 | sparse | 13.2 | 54.9 | 57.2 | 20.9% | 8.4% | 6.0 | 7.5 |
| Software | 3D | 2,000 | dense | 18.9 | 55.9 | 69.7 | 27.4% | 6.5% | 11.7 | 10.1 |
| Software | 3D | 10,000 | sparse | 22.9 | 58.7 | 93.5 | 29.1% | 6.1% | 13.7 | 8.8 |
| Software | 3D | 10,000 | dense | 41.3 | 89.5 | 103.3 | 36.4% | 6.9% | 26.1 | 10.6 |
| Software | 3D | 50,000 | sparse | 62.9 | 99.9 | 98.4 | 24.1% | 6.7% | 33.0 | 8.8 |
| Software | 3D | 50,000 | dense | 326.0 | 383.9 | 113.6 | 40.8% | 6.9% | 95.2 | 10.6 |
| Software | 3D | 100,000 | sparse | 106.8 | 159.5 | 96.1 | 24.8% | 6.1% | 58.7 | 8.8 |
| Software | 3D | 100,000 | dense | 578.4 | 635.1 | 102.5 | 32.8% | 6.1% | 178.4 | 10.6 |
| Atlas Checkout | 3D | 100,000 | dense | 406.4 | 461.4 | 112.2 | 42.5% | 6.9% | 171.6 | 10.6 |
| Atlas Checkout | 2D | 100,000 | dense | 498.1 | 561.1 | 93.0 | 42.5% | 8.9% | 173.2 | 10.6 |

## Production demo assets

| Asset | Bytes | Gzip bytes |
| --- | --- | --- |
| index-BFdEu_4r.js | 859,049 | 233,259 |
| index-Dvy-JwaF.css | 8,074 | 2,149 |

The demo bundles Three.js, React, and the inline layout worker. The demo’s production JavaScript and CSS together measured 235,408 gzip bytes, compared with 236,968 gzip bytes before extraction including its separate worker.

## Method

- Machine was an Apple M5 Pro with 24 GiB RAM, Chromium 159.0.8154.6, and WebGL 2 through ANGLE (Apple, ANGLE Metal Renderer: Apple M5 Pro, Version 27.2.1 (Build 26B131)). Viewport was 1200 × 800.
- The software-dependencies matrix uses the spherical layout. Atlas Checkout uses spherical 3D and clustered 2D. All cases use the default budgets of 6,000 nodes and 18,000 edges. Ambient effects, transition animation, and group labels were disabled. The project fixture includes attribute and anomaly records. Visible counts reflect the camera after layout and before the input sample.
- Each case used a fresh page and about two seconds of animation timestamps during alternating keyboard navigation and cursor-centered wheel events. CPU frame time covers the synchronous engine and draw submission. GPU frame time comes from a WebGL disjoint timer query. Draw calls report the peak during the sample. Input latency covers synthetic wheel dispatch to the next animation-frame callback after submission.
- CPU percentages are CDP process CPU time deltas relative to elapsed time. 100% represents one fully occupied core. GPU process CPU covers the CPU work of the browser graphics process. Heap and backing storage are CDP page metrics after forced garbage collection. Dedicated GPU memory and display scanout were outside the instrumentation.
- Construction includes indexing, renderer initialization, and dispatching the layout worker. First graph frame is measured from the start of construction. Layout time includes worker startup, packing and transferring inputs, and receiving the final positions. Data generation is reported separately in the raw output.
- These figures describe one hardware and browser configuration with budgeted rendering. The suite verifies Canvas rendering and interaction separately at smaller graph sizes.

Run `bun run benchmark` from the workspace root to regenerate the [raw benchmark data](tests/benchmark-results.json).
