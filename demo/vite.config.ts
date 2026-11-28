import { readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import type { Plugin } from 'vite'

const ogImage = new URL('../lib/graphene-react/assets/og.webp', import.meta.url)

/** Fills the social-preview tags with absolute URLs and ships the package's OG image. */
function socialPreview(): Plugin {
  const site = (process.env.SITE_URL || 'https://reach-group.github.io/graphene').replace(/\/$/, '')
  return {
    name: 'graphene-social-preview',
    transformIndexHtml: html => html.replaceAll('%SITE_URL%', site),
    configureServer(server) {
      server.middlewares.use('/og.webp', (_request, response) => {
        response.setHeader('Content-Type', 'image/webp')
        response.end(readFileSync(ogImage))
      })
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'og.webp', source: readFileSync(ogImage) })
    },
  }
}

export default defineConfig(({ command, isPreview }) => ({
  base: command === 'build' || isPreview ? process.env.PAGES_BASE_PATH || '/' : '/',
  plugins: [react(), socialPreview()],
}))
