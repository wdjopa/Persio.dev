import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import type { Server } from 'node:http'
import Stripe from 'stripe'
import { createApp } from '../server/app.ts'
import { connect, type Storage } from '../server/storage.ts'
import { hostedConfig } from '../server/access.ts'
import { random } from '../server/model.ts'
import { termsVersion } from '../server/billing.ts'
import { starter } from '../server/discovery.ts'

let store: Storage, server: Server, url: string
const origin = 'https://persio.example'
const webhookSecret = random()
const stripe = new Stripe('unused')
const email = 'person@example.test'
let message = '',
  status = 'active',
  priceId = 'price_personal',
  sessionCount = 0,
  syncCount = 0
let cookie = ''
let emailLanguage = ''
before(async () => {
  store = await connect()
  // Keep the Stripe SDK's real signing/verification logic. Stub only outbound requests.
  Object.assign(stripe.customers, { create: async () => ({ id: 'cus_1' }) })
  Object.assign(stripe.prices, {
    retrieve: async () => ({
      active: true,
      currency: 'usd',
      unit_amount: 500,
      recurring: { interval: 'month', interval_count: 1 },
    }),
  })
  const open = {
    url: 'https://checkout.stripe.test/1',
    id: 'cs_1',
    metadata: { plan: 'personal', terms_version: termsVersion },
    status: 'open',
  }
  Object.assign(stripe.checkout.sessions, {
    create: async (options: any) => {
      sessionCount++
      assert.equal(options.mode, 'subscription')
      assert.equal(options.metadata.terms_version, termsVersion)
      assert.equal(options.metadata.business, 'true')
      assert.ok(options.custom_text.submit.message.includes('/refunds'))
      assert.equal(options.locale, 'en')
      assert.equal(options.line_items[0].price, 'price_personal')
      return open
    },
    retrieve: async () => open,
  })
  Object.assign(stripe.billingPortal.sessions, {
    create: async (params: any) => {
      assert.equal(params.locale, 'en')
      return { url: 'https://portal.stripe.test/' + params.customer }
    },
  })
  Object.assign(stripe.subscriptions, {
    list: async () => {
      syncCount++
      return { data: [{ id: 'sub_1', status, items: { data: [{ price: { id: priceId } }] } }] }
    },
  })
  server = createApp(store, {
    origin,
    signingKey: random(),
    send: async (_email, code, language) => {
      emailLanguage = language
      message = code
    },
    billing: { stripe, webhookSecret, prices: { personal: 'price_personal', developer: 'price_developer' } },
  }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  url = 'http://127.0.0.1:' + (server.address() as { port: number }).port
})
after(async () => {
  server.close()
  server.closeAllConnections()
  await store.close()
})
async function request(path: string, body?: object, expected = 200, headers: Record<string, string> = {}) {
  const res = await fetch(url + path, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', cookie, ...headers },
    body: JSON.stringify(body),
  })
  assert.equal(res.status, expected, path + ' ' + res.status)
  if (res.headers.get('set-cookie')) cookie = res.headers.get('set-cookie')!.split(';')[0]
  return res.json()
}
async function event(id: string, valid = true) {
  const body = { id, type: 'customer.subscription.updated', data: { object: { customer: 'cus_1' } } }
  const signature = stripe.webhooks.generateTestHeaderString({
    payload: JSON.stringify(body),
    secret: valid ? webhookSecret : random(),
  })
  await request('/stripe/webhook', body, valid ? 200 : 400, { 'stripe-signature': signature })
}
test('Public discovery is server-rendered, crawlable, lightweight and host-specific', async () => {
  for (const path of ['/', '/fr', '/docs', '/pricing', '/docs/mcp']) {
    const page = await fetch(url + path)
    assert.equal(page.status, 200)
    const html = await page.text()
    assert.ok(html.includes('href="' + origin + path + '"'))
    assert.equal(html.match(/<h1>/g)?.length, 1)
    assert.ok(html.includes(path === '/fr' ? '<html lang="fr">' : '<html lang="en">'))
    if (path === '/fr') assert.ok(html.includes('href="/app?lang=fr"'))
    assert.ok(html.includes('application/ld+json'))
    assert.ok(!html.includes('127.0.0.1'))
    assert.ok(!html.includes('type="module"'))
  }
  const spec = await request('/openapi.json')
  assert.equal(spec.servers[0].url, origin)
  assert.deepEqual(spec.paths['/databases'].post.security, [])
  const guide = await (await fetch(url + '/docs', { headers: { Accept: 'text/markdown' } })).text()
  assert.match(guide, /first_document/)
  assert.match(guide, /claim_url/)
  assert.throws(() => hostedConfig({ PUBLIC_URL: 'http://example.test' }))
  assert.throws(() => hostedConfig({ PUBLIC_URL: origin }))
})
test('Email codes, handoff, plan limits and signed Stripe subscription transitions', async () => {
  await request('/console/account', undefined, 401)
  await request('/console/checkout', { plan: 'personal', business: true, termsVersion }, 401)
  const db = await request('/databases', starter, 201)
  const token = new URL(db.claim_url).hash.slice(1)
  await request('/console/claim', { token }, 401)
  await request('/auth/code', { email })
  assert.equal(emailLanguage, 'en')
  await request('/auth/verify', { email, code: '00000000' }, 401)
  await request('/auth/verify', { email, code: message })
  await request('/auth/verify', { email, code: message }, 401)
  const preview = await request('/console/preview', { token })
  assert.equal(preview.documents, 1)
  await request('/console/claim', { token, keep: [preview.keys[0].id] })
  await request('/' + db.id + '/tasks', undefined, 401, { Authorization: 'Bearer ' + db.secret })
  const tasks = await request('/' + db.id + '/tasks', undefined, 200, {
    Authorization: 'Bearer ' + db.agent_token,
  })
  assert.equal(tasks[0].id, db.document.id)
  assert.equal((await request('/console/account')).operations, 1)
  for (let i = 0; i < 4; i++) await request('/console/databases', { name: 'db' + i }, 201)
  await request('/console/databases', { name: 'over' }, 409)
  await request('/console/checkout', { plan: 'custom' }, 400)
  await request('/console/checkout', { plan: 'personal' }, 400)
  await request('/console/checkout', { plan: 'personal', business: true, termsVersion: 'old' }, 400)
  await request('/console/checkout', { plan: 'developer', business: true, termsVersion }, 503)
  const [first, second] = await Promise.all([
    request('/console/checkout', { plan: 'personal', business: true, termsVersion }),
    request('/console/checkout', { plan: 'personal', business: true, termsVersion }),
  ])
  assert.equal(first.url, second.url)
  assert.equal(sessionCount, 1)
  assert.equal(
    (await store.query('SELECT terms_version FROM checkout_acceptances')).rows[0].terms_version,
    termsVersion,
  )
  assert.equal((await request('/console/account')).plan, 'free')
  await event('evt_bad', false)
  assert.equal(syncCount, 0)
  await event('evt_1')
  await event('evt_1')
  assert.equal(syncCount, 1)
  assert.equal((await request('/console/account')).plan, 'personal')
  await request('/console/databases', { name: 'upgrade' }, 201)
  await request('/console/checkout', { plan: 'personal', business: true, termsVersion }, 409)
  assert.equal((await request('/console/portal', {})).url, 'https://portal.stripe.test/cus_1')
  priceId = 'price_developer'
  await event('evt_2')
  assert.equal((await request('/console/account')).plan, 'developer')
  status = 'canceled'
  await event('evt_3')
  assert.equal((await request('/console/account')).plan, 'free')
  assert.equal((await request('/console/session', {})).length, 6)
  await request('/console/logout', {})
  await request('/console/session', {}, 401)
})

test('API errors stay in English regardless of browser settings and French email is opt-in', async () => {
  const error = await request('/console/account', undefined, 401, { 'Accept-Language': 'fr-FR' })
  assert.equal(error.error, 'A valid session is required.')
  await request('/auth/code', { email: 'secondary@example.test', language: 'fr' })
  assert.equal(emailLanguage, 'fr')
})
