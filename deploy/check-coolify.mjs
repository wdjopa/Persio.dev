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
function rendered(override = {}) {
  const cmd = [
    'compose',
    '--env-file',
    '/dev/null',
    '-f',
    'compose.coolify.yaml',
    'config',
    '--format',
    'json',
  ]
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
console.log('Coolify Compose settings, internal routing, persistent storage and required variables passed.')
