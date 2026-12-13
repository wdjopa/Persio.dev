import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { hostedConfig } from '../server/access.ts'
import { createApp } from '../server/app.ts'
import { connect } from '../server/storage.ts'
import { random } from '../server/model.ts'
import { starter } from '../server/discovery.ts'

test('Preview access is opt-in, private and separate from email and billing', async (t) => {
  const config = { PUBLIC_URL: 'https://preview.example', SESSION_SECRET: random() }
  const enabled = { ...config, PERSIO_PREVIEW: '1' }
  assert.throws(() => hostedConfig(config))
  assert.throws(() => hostedConfig({ ...enabled, STRIPE_SECRET_KEY: 'unused' }))
  assert.throws(() => hostedConfig({ ...enabled, SMTP_URL: 'smtp://unused' }))
  assert.throws(() => hostedConfig({ ...enabled, SESSION_SECRET: '' }))
  const store = await connect()
  const server = createApp(store, hostedConfig(enabled)).listen(0, '127.0.0.1')
  const normal = createApp(
    store,
    hostedConfig({ ...config, SMTP_URL: 'smtp://unused', EMAIL_FROM: 'login@example.test' }),
  ).listen(0, '127.0.0.1')
  t.after(async () => {
    for (const s of [server, normal]) {
      s.close()
      s.closeAllConnections()
    }
    await store.close()
  })
  await Promise.all([once(server, 'listening'), once(normal, 'listening')])
  const base = (s = server) => 'http://127.0.0.1:' + (s.address() as { port: number }).port
  const post = async (path: string, body: object = {}, cookie = '', expected = 200, s = server) => {
    const res = await fetch(base(s) + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', cookie },
      body: JSON.stringify(body),
    })
    assert.equal(res.status, expected, path)
    return res
  }
  assert.equal((await post('/console/session', {}, '', 401)).headers.get('X-Persio-Auth'), 'preview')
  await post('/auth/preview/new', {}, '', 404, normal)
  await post('/auth/code', {}, '', 404)
  await post('/console/checkout', {}, '', 404)
  const guide = await (await fetch(base() + '/docs.md')).text()
  assert.match(guide, /private workspace key/)
  assert.doesNotMatch(guide, /one-time code/)
  const create = async () => {
    const response = await post('/auth/preview/new', {}, '', 201)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    const { key } = await response.json()
    assert.match(key, /^pv_[\w-]{43}$/)
    return key
  }
  const login = async (key: string) => {
    const response = await post('/auth/preview/login', { key })
    const cookie = response.headers.get('set-cookie')!
    assert.match(cookie, /HttpOnly/)
    assert.match(cookie, /Secure/)
    return cookie.split(';')[0]
  }
  const key = await create()
  assert.ok(!JSON.stringify((await store.query('SELECT * FROM accounts')).rows).includes(key))
  await post('/auth/preview/login', { key: 'pv_' + random() }, '', 401)
  const first = await login(key)
  await post('/console/session', {}, first, 401, normal)
  const db = await (await post('/databases', starter, '', 201)).json()
  const token = new URL(db.claim_url).hash.slice(1)
  await post('/console/claim', { token }, first)
  await post('/console/logout', {}, first)
  await post('/console/session', {}, first, 401)
  const other = await login(await create())
  assert.deepEqual(await (await post('/console/session', {}, other)).json(), [])
  const second = await login(key)
  assert.equal((await (await post('/console/session', {}, second)).json())[0].id, db.id)
})
