import { copyFile, mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { basename } from 'node:path'

const dist = new URL('../dist/', import.meta.url)
const src = new URL('../src/', import.meta.url)
const cjs = new URL('cjs/', dist)
const sources = new URL('sources/', dist)

await Promise.all([mkdir(cjs, { recursive: true }), mkdir(sources, { recursive: true })])

// Resolve .js specifiers to CommonJS declarations under TypeScript NodeNext.
await writeFile(new URL('package.json', cjs), '{"type":"commonjs"}\n')

for (const file of await readdir(dist)) {
  const original = new URL(file, dist)
  if (file.endsWith('.d.ts')) {
    await copyFile(original, new URL(file, cjs))
  } else if (file.endsWith('.d.ts.map')) {
    const map = JSON.parse(await readFile(original, 'utf8'))
    const originalSources = map.sources.map(source => basename(source))
    await Promise.all(originalSources.map(source => copyFile(new URL(source, src), new URL(source, sources))))
    map.sources = originalSources.map(source => `./sources/${source}`)
    await writeFile(original, JSON.stringify(map))
    map.sources = originalSources.map(source => `../sources/${source}`)
    await writeFile(new URL(file, cjs), JSON.stringify(map))
  }
}
