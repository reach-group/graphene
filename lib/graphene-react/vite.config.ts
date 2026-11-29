import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

export default defineConfig(({ mode }) => ({
  build: {
    target: 'es2023',
    emptyOutDir: mode !== 'development',
    lib: {
      entry: {
        index: fileURLToPath(new URL('./src/index.ts', import.meta.url)),
        tree: fileURLToPath(new URL('./src/tree.ts', import.meta.url)),
        visualisation: fileURLToPath(new URL('./src/visualisation.ts', import.meta.url)),
        core: fileURLToPath(new URL('./src/core.ts', import.meta.url)),
      },
      formats: ['es', 'cjs'],
      fileName: (format, entry) => `${entry}.${format === 'es' ? 'js' : 'cjs'}`,
    },
    rolldownOptions: {
      external: ['react', 'react/jsx-runtime', 'three'],
    },
  },
}))
