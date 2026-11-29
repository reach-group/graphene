import assert from 'node:assert/strict'

export async function verifyBillboards(page, backend, mode) {
  const visual = await page.evaluate(async mode => {
    const [{ GraphRenderer }, { GraphInteraction }] = await Promise.all([
      import('/src/renderer.ts'),
      import('/src/interaction.ts'),
    ])
    const host = document.createElement('div')
    document.body.append(host)
    const interaction = new GraphInteraction(host, { invalidate() {} })
    const renderer = new GraphRenderer(host, () => {})
    const canvas = host.querySelector('[data-graph-surface=webgl]')
    const gl = canvas.getContext('webgl2')
    const overlay = host.querySelector('[data-graph-surface=overlay]')
    const ctx = overlay.getContext('2d')
    const dark = mode === 'dark'
    // Complementary colours let the assertions measure contrast from either background.
    const contrast = value => dark ? value : 255 - value
    const nodeColour = dark ? '#ff0000' : '#00ffff'
    const edgeColour = dark ? '#0000ff' : '#ffff00'
    const anomalyColour = dark ? '#00ff00' : '#ff00ff'
    const background = dark ? '#000000' : '#ffffff'
    const foreground = dark ? '#ffffff' : '#000000'
    const frame = {
      view: { nodes: ['a', 'b', 'c'].map(id => ({ id, label: 'Node', size: 3, color: nodeColour })), edges: [] },
      positions: new Float32Array([-12, -8, 14, 0, 0, 0, 12, 8, -14]),
      dimension: '3d',
      theme: { background, text: foreground, edge: foreground, selection: foreground, palette: [] },
      effects: {},
      time: 0,
      selected: new Set(),
      selectedEdge: null,
      hovered: null,
      activity: [],
      width: 600, height: 400, quality: 1,
    }
    const canvasPixel = (x, y) => {
      const target = gl ? canvas : overlay
      const px = Math.round(x * target.width / frame.width)
      const py = Math.round(y * target.height / frame.height)
      const pixel = new Uint8Array(4)
      if (gl) gl.readPixels(px, target.height - 1 - py, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
      else pixel.set(ctx.getImageData(px, py, 1, 1).data)
      return pixel
    }
    const read = (azimuth, elevation, dimension = '3d') => {
      frame.dimension = dimension
      interaction.configure(dimension, frame.width, frame.height)
      interaction.setState({ azimuth, elevation, distance: 70, target: [0, 0, 0] }, false)
      const camera = interaction.camera
      const status = renderer.render({ ...frame, camera })
      const readings = []
      for (let index = 0; index < frame.view.nodes.length; index++) {
        const world = camera.position.clone().fromArray(frame.positions, index * 3)
        const point = world.clone().project(camera)
        const x = (point.x + 1) * frame.width / 2
        const y = (1 - point.y) * frame.height / 2
        const pixel = canvasPixel(x, y)
        const perspectiveScale = camera.isPerspectiveCamera ? -world.applyMatrix4(camera.matrixWorldInverse).z : 1
        const radius = camera.projectionMatrix.elements[5] * frame.height * 1.5 / perspectiveScale
        const ratio = overlay.width / frame.width
        const label = ctx.getImageData(Math.round((x + radius + 6) * ratio), Math.round((y - 8) * ratio),
          Math.round(29 * ratio), Math.round(16 * ratio)).data
        let ink = 0
        for (let offset = 0; offset < label.length; offset += 4) ink = Math.max(ink, contrast(label[offset + 1]) * label[offset + 3] / 255)
        readings.push({ red: contrast(pixel[0]), green: contrast(pixel[1]), pick: renderer.pick(x, y)?.id, ink })
      }
      return { readings, backend: status.backend }
    }
    try {
      const forward = read(0, 0)
      const reverse = read(Math.PI, 0)
      const lateral = read(Math.PI / 2, .28)
      const opposite = read(-Math.PI / 2, -.28)
      // Highlight the furthest node while looking along the original axis.
      frame.highlightedNodes = new Set(['c'])
      const emphasised = read(0, 0)
      frame.highlightedNodes = undefined
      const flat = read(0, 0, '2d')
      frame.view = {
        nodes: ['a', 'b', 'c', 'd'].map(id => ({ id, color: nodeColour, size: .5 })),
        edges: [
          { id: 'front', source: 'a', target: 'b', width: 2, color: edgeColour, members: ['front'] },
          { id: 'back', source: 'c', target: 'd', width: 2, color: edgeColour, members: ['back'] },
        ],
      }
      frame.positions = new Float32Array([-14, -12, 14, 14, -12, 14, -14, 12, -14, 14, 12, -14])
      const edgeStrength = (azimuth) => {
        read(azimuth, 0)
        const camera = interaction.camera
        return [[0, -12, 14], [0, 12, -14]].map(position => {
          const projected = camera.position.clone().fromArray(position).project(camera)
          const y = (1 - projected.y) * frame.height / 2
          let blue = 0
          for (let dy = -2; dy <= 2; dy++) blue = Math.max(blue, contrast(canvasPixel(frame.width / 2, y + dy)[2]))
          return blue
        })
      }
      const edges = [edgeStrength(0), edgeStrength(Math.PI)]

      frame.view = { nodes: [{ id: 'anomaly', anomaly: { color: anomalyColour, outline: false, size: 3 }, size: 3 }], edges: [] }
      frame.positions = new Float32Array([0, 0, 0])
      const anomaly = read(0, 0)
      return { forward, reverse, lateral, opposite, emphasised, flat, edges, anomaly }
    } finally {
      renderer.dispose()
      interaction.dispose()
      host.remove()
    }
  }, mode)

  const checkRamp = (frame, near, far) => {
    assert.equal(frame.backend, backend)
    assert.deepEqual(frame.readings.map(point => point.pick), ['a', 'b', 'c'])
    assert.ok(frame.readings[near].red >= 245, JSON.stringify(frame))
    assert.ok(frame.readings[1].red > 120 && frame.readings[1].red < 181, JSON.stringify(frame))
    assert.ok(frame.readings[far].red >= 38 && frame.readings[far].red <= 65, JSON.stringify(frame))
    assert.ok(frame.readings.every(point => point.green === 0), JSON.stringify(frame))
  }
  checkRamp(visual.forward, 0, 2)
  checkRamp(visual.reverse, 2, 0)
  checkRamp(visual.lateral, 2, 0)
  checkRamp(visual.opposite, 0, 2)
  assert.ok(visual.emphasised.readings[2].red >= 218, JSON.stringify(visual.emphasised))
  assert.ok(visual.flat.readings.every(point => point.red >= 245), JSON.stringify(visual.flat))
  assert.ok(visual.forward.readings[0].ink > visual.forward.readings[1].ink, JSON.stringify(visual.forward))
  assert.ok(visual.forward.readings[1].ink > 2 * visual.forward.readings[2].ink, JSON.stringify(visual.forward))
  assert.ok(visual.edges[0][0] > 3 * visual.edges[0][1], JSON.stringify(visual.edges))
  assert.ok(visual.edges[1][1] > 3 * visual.edges[1][0], JSON.stringify(visual.edges))
  assert.ok(visual.anomaly.readings[0].green >= 245, JSON.stringify(visual.anomaly))
}
