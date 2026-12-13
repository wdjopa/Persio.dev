// Validate the production definition without using the operator's .env or starting services.
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const env = {
  PATH: process.env.PATH,
  HOME: process.env.HOME,
  DOMAIN: 'persio.example',
  SMTP_URL: 'smtp://smtp:1025',
  EMAIL_FROM: 'test@example.test',
  SERVICE_PASSWORD_64_POSTGRES: randomBytes(32).toString('hex'),
  SERVICE_PASSWORD_64_SESSION: randomBytes(32).toString('hex'),
}
function rendered(override = {}, definition = 'compose.coolify.yaml') {
  const cmd = ['compose', '--env-file', '/dev/null', '-f', definition, 'config', '--format', 'json']
  return spawnSync('docker', cmd, {
    cwd: fileURLToPath(new URL('../', import.meta.url)),
    env: { ...env, ...override },
    encoding: 'utf8',
  })
}
const result = rendered()
assert.equal(result.status, 0, result.error?.message || result.stderr)
const { services } = JSON.parse(result.stdout)
assert.deepEqual(Object.keys(services).sort(), ['app', 'db'])
const { app, db } = services
for (const service of [app, db]) {
  assert.ok(!service.ports?.length && !service.network_mode, 'Keep service ports behind the proxy')
  assert.ok(!service.container_name, 'Let Coolify isolate each deployment')
  assert.ok(!service.privileged)
}
assert.deepEqual(app.expose.map(String), ['4317'])
assert.equal(app.depends_on.db.condition, 'service_healthy')
assert.ok(db.healthcheck.test.includes('pg_isready -U persio -d persio'))
assert.ok(db.volumes.some((v) => v.type === 'volume' && v.target === '/var/lib/postgresql/data'))
assert.equal(db.environment.POSTGRES_PASSWORD, env.SERVICE_PASSWORD_64_POSTGRES)
assert.equal(
  app.environment.DATABASE_URL,
  'postgresql://persio:' + env.SERVICE_PASSWORD_64_POSTGRES + '@db:5432/persio',
)
assert.equal(app.environment.SESSION_SECRET, env.SERVICE_PASSWORD_64_SESSION)
assert.equal(app.environment.TRUST_PROXY, '1')
assert.equal(app.environment.PUBLIC_URL, 'https://' + env.DOMAIN)
assert.equal(app.environment.SMTP_URL, env.SMTP_URL)
assert.equal(app.environment.EMAIL_FROM, env.EMAIL_FROM)
assert.equal(app.environment.STRIPE_SECRET_KEY, '')
for (const key of ['DOMAIN', 'SMTP_URL', 'EMAIL_FROM']) {
  assert.notEqual(rendered({ [key]: '' }).status, 0, key + ' must be required')
}
const url = 'https://preview.example'
const preview = rendered({ PUBLIC_URL: url }, 'compose.preview.yaml')
assert.equal(preview.status, 0, preview.error?.message || preview.stderr)
const stack = JSON.parse(preview.stdout).services
assert.equal(stack.app.environment.PERSIO_PREVIEW, '1')
assert.equal(stack.app.environment.PUBLIC_URL, url)
assert.equal(stack.app.environment.SESSION_SECRET, env.SERVICE_PASSWORD_64_SESSION)
assert.equal(stack.app.environment.DATABASE_URL, app.environment.DATABASE_URL)
assert.ok(!Object.keys(stack.app.environment).some((key) => /^(STRIPE_|SMTP_|EMAIL_)/.test(key)))
assert.ok(stack.db.volumes.some((volume) => volume.source === 'preview-data'))
assert.ok(!stack.db.ports?.length)
assert.equal(stack.app.ports.length, 1)
assert.equal(stack.app.ports[0].host_ip, '127.0.0.1')
assert.equal(String(stack.app.ports[0].published), '14317')
assert.equal(stack.app.ports[0].target, 4317)
assert.ok(!app.environment.PERSIO_PREVIEW)
console.log('Coolify production and preview routing, storage and required variables passed.')
const production = rendered({ PUBLIC_URL: url }, 'compose.production.yaml')
assert.equal(production.status, 0, production.error?.message || production.stderr)
const live = JSON.parse(production.stdout).services
assert.equal(live.app.environment.PERSIO_AUTH, 'workspace')
assert.equal(live.app.environment.STRIPE_SETUP, 'live')
assert.equal(live.app.environment.STRIPE_SECRET_KEY, '')
assert.equal(live.app.environment.STRIPE_WEBHOOK_SECRET, '')
assert.ok(!live.app.environment.PERSIO_PREVIEW)
assert.deepEqual(live.db.volumes, stack.db.volumes)
assert.deepEqual(live.app.ports, stack.app.ports)
assert.ok(!live.db.ports?.length)
assert.equal(live.app.environment.SESSION_SECRET, env.SERVICE_PASSWORD_64_SESSION)
