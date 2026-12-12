import { defineConfig } from 'vite'
import { resolve } from 'node:path'

export default defineConfig({
  root: 'src',
  publicDir: '../public',
  build: { outDir: '../dist', emptyOutDir: true },
  server: { fs: { allow: [resolve('src'), resolve('public'), resolve('node_modules')] } },
})
