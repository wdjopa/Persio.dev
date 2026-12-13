import express from 'express'
import { createServer } from 'node:http'
import { resolve } from 'node:path'
import { connect } from './storage.ts'
import { createApp } from './app.ts'
import { managedBilling } from './managedBilling.ts'
import { hostedConfig } from './access.ts'
import { existsSync } from 'node:fs'

if (existsSync('.env')) process.loadEnvFile('.env')
const managed = process.env.PERSIO_AUTH === 'workspace' && process.env.STRIPE_SETUP === 'live'
const hosted = hostedConfig(
  managed
    ? {
        ...process.env,
        STRIPE_SECRET_KEY: '',
        STRIPE_WEBHOOK_SECRET: '',
        STRIPE_PRICE_PERSONAL: '',
        STRIPE_PRICE_DEVELOPER: '',
      }
    : process.env,
)
const host = hosted ? '0.0.0.0' : '127.0.0.1'
if (hosted && process.argv.includes('--dev'))
  throw new Error('Development mode is only available on the local server.')
if (hosted && !process.env.DATABASE_URL) throw new Error('DATABASE_URL is required in hosted mode.')

const port = Number(process.env.PORT ?? 4317)
const store = await connect(process.env.DATABASE_URL, process.env.DATA_DIR ?? '.data')
if (hosted?.workspace && managed && process.env.STRIPE_SECRET_KEY) {
  try {
    hosted.billing = await managedBilling(store, hosted.origin, hosted.signingKey, process.env)
    console.log('Stripe subscriptions ready.')
  } catch (error) {
    // Stripe outages and incomplete credentials must not prevent database access.
    const reason =
      error instanceof Error &&
      error.constructor === Error &&
      /^(Set a Stripe|Test keys|Check enabled|Copy the existing|Unexpected existing|The supplied signing|Retrieve the webhook|Expected a live)/.test(
        error.message,
      )
        ? error.message
        : 'Check Stripe permissions and connectivity.'
    console.error('Billing unavailable.', reason)
  }
}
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
