import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { connect } from '../server/storage.ts'
import { createApp } from '../server/app.ts'
import { hostedConfig } from '../server/access.ts'
import { hash, random } from '../server/model.ts'
import { managedBilling, endpointVault } from '../server/managedBilling.ts'
import { termsVersion } from '../server/billing.ts'

const origin = 'https://persio.example'
test('Promotion keeps old keys and claims, enables permanent workspaces and publishes business policies', async (t) => {
  const store = await connect()
  const config = { PUBLIC_URL: origin, SESSION_SECRET: random(), PERSIO_AUTH: 'workspace' }
  const hosted = hostedConfig(config)
  assert.ok(hosted?.workspace && !hosted.preview && !hosted.billing)
  assert.throws(() => hostedConfig({ ...config, PERSIO_PREVIEW: '1' }))
  const key = 'pv_' + random()
  const id = 'preview_' + hash(key)
  await store.query('INSERT INTO accounts(id,email) VALUES ($1,$2)', [id, 'legacy@preview.invalid'])
  await store.query('INSERT INTO databases(id,name,owner_hash) VALUES ($1,$2,$3)', [
    'db_initial',
    'Original database',
    id,
  ])
  const server = createApp(store, hosted).listen(0, '127.0.0.1')
  t.after(async () => {
    server.close()
    server.closeAllConnections()
    await store.close()
  })
  await once(server, 'listening')
  const url = 'http://127.0.0.1:' + (server.address() as { port: number }).port
  let cookie = ''
  const call = async (path: string, body?: object, status = 200) => {
    const res = await fetch(url + path, {
      method: body ? 'POST' : 'GET',
      headers: { cookie, 'Content-Type': 'application/json', Origin: origin },
      body: JSON.stringify(body),
    })
    assert.equal(res.status, status, path)
    if (res.headers.has('set-cookie')) cookie = res.headers.get('set-cookie')!.split(';')[0]
    return res
  }
  for (const path of ['/terms', '/privacy', '/refunds', '/legal']) {
    const html = await (await call(path)).text()
    assert.ok(html.includes('lang="en"') && html.includes('contact@devoile.net') && html.includes('Devoile'))
    assert.ok(html.includes(origin + path))
    if (path === '/legal') assert.ok(html.includes('tel:+237682015063'))
    assert.ok((await (await call('/sitemap.xml')).text()).includes(origin + path))
  }
  assert.match(await (await call('/docs.md')).text(), /private workspace key/)
  assert.doesNotMatch(await (await call('/docs.md')).text(), /preview workspace|one-time code/)
  assert.equal((await call('/console/session', {}, 401)).headers.get('X-Persio-Auth'), 'workspace')
  await call('/auth/preview/new', {}, 404)
  await call('/auth/workspace/login', { key })
  assert.equal((await (await call('/console/session', {})).json())[0].id, 'db_initial')
  await call('/console/logout', {})
  const fresh = await (await call('/auth/workspace/new', {}, 201)).json()
  assert.match(fresh.key, /^wk_/)
  await call('/auth/workspace/login', fresh)
  const account = await (await call('/console/account')).json()
  assert.equal(account.auth, 'workspace')
  assert.equal(account.termsVersion, termsVersion)
  assert.equal(account.billing, false)
  assert.deepEqual(await (await call('/console/session', {})).json(), [])
  await call('/stripe/webhook', {}, 503)
  await call('/console/checkout', { business: true, termsVersion, plan: 'personal' }, 404)
})

test('Endpoint signing secrets are encrypted, authenticated and bound to the deployment', async (t) => {
  const store = await connect()
  t.after(() => store.close())
  const session = random()
  const vault = endpointVault(store, origin, session)
  const secret = 'whsec_' + random()
  await vault.save('we_1', secret)
  const [record] = (await store.query('SELECT * FROM stripe_endpoints')).rows
  assert.ok(!JSON.stringify(record).includes(secret))
  assert.equal(await endpointVault(store, origin, session).load('we_1'), secret)
  assert.equal(await vault.load('we_2'), undefined)
  await assert.rejects(endpointVault(store, origin, random()).load('we_1'))
  await assert.rejects(
    managedBilling(store, origin, session, { STRIPE_SECRET_KEY: 'sk_test_example' }),
    /live/,
  )
  await assert.rejects(
    managedBilling(store, origin, session, {
      STRIPE_SECRET_KEY: 'sk_live_example',
      STRIPE_WEBHOOK_SECRET: 'pk_test_invalid',
    }),
    /whsec/,
  )
})
