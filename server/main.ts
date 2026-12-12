import express from 'express'
import { createServer } from 'node:http'
import { resolve } from 'node:path'
import { connect } from './storage.ts'
import { createApp } from './app.ts'
import { hostedConfig } from './access.ts'
import { existsSync } from 'node:fs'

if (existsSync('.env')) process.loadEnvFile('.env')
const hosted = hostedConfig()
const host = hosted ? '0.0.0.0' : '127.0.0.1'
if (hosted && process.argv.includes('--dev'))
  throw new Error('Le mode développement est réservé au serveur local.')
if (hosted && !process.env.DATABASE_URL) throw new Error('DATABASE_URL est nécessaire pour le mode hébergé.')

const port = Number(process.env.PORT ?? 4317)
const store = await connect(process.env.DATABASE_URL, process.env.DATA_DIR ?? '.data')
if (hosted) {
  const prune = async () => {
    try {
      await store.query("DELETE FROM login_codes WHERE issued_at < now() - interval '10 minutes'")
      await store.query('DELETE FROM console_sessions WHERE expires_at < now()')
    } catch {
      console.error('Expired login cleanup failed')
    }
  }
  void prune()
  setInterval(prune, 3600000).unref()
}
const app = createApp(store, hosted)
const server = createServer(app)
if (process.argv.includes('--dev')) {
  const { createServer: createVite } = await import('vite')
  const vite = await createVite({ server: { middlewareMode: true, hmr: { server } }, appType: 'spa' })
  app.use(vite.middlewares)
} else {
  app.use('/assets', express.static('dist/assets', { immutable: true, maxAge: '1y' }))
  app.use(express.static('dist', { index: false }))
  app.get(['/claim', '/app'], (_req, res) => res.sendFile(resolve('dist/index.html')))
}
server.listen(port, host, () => console.log('Persio.dev • ' + (hosted?.origin ?? 'http://127.0.0.1:' + port)))
async function stop() {
  server.close()
  server.closeAllConnections()
  await store.close()
  process.exit(0)
}
process.once('SIGINT', stop)
process.once('SIGTERM', stop)
