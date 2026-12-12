// Local Compose preview only. The SMTP sink never sends real messages.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { gzipSync } from 'node:zlib'
const coolify = process.argv[2] === 'coolify'
const origin = coolify ? 'https://localhost:14438' : 'https://localhost:14437'
const inbox = 'http://127.0.0.1:' + (coolify ? '14326' : '14325') + '/api/v1'
const email = randomUUID() + '@example.test'
let cookie = ''
async function call(path, body, token, expected = 200) {
  const response = await fetch(origin + path, {
    method: body ? 'POST' : 'GET',
    body: JSON.stringify(body),
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { authorization: 'Bearer ' + token } : cookie ? { cookie } : {}),
    },
  })
  assert.equal(response.status, expected, path + ' returned ' + response.status)
  if (response.headers.has('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0]
  return response.json()
}
assert.equal((await call('/healthz')).hosted, true)
for (const path of [
  '/',
  '/fr',
  '/docs',
  '/pricing',
  '/docs/mcp',
  '/app',
  '/persio.js',
  '/llms.txt',
  '/openapi.json',
  '/skill.md',
  '/robots.txt',
  '/sitemap.xml',
  '/geist.woff2',
]) {
  const start = performance.now()
  const response = await fetch(origin + path)
  assert.equal(response.status, 200, path)
  const data = Buffer.from(await response.arrayBuffer())
  if (path === '/') {
    assert.match(data.toString(), /application\/ld\+json/)
    assert.ok(gzipSync(data).length < 12000)
  }
  console.log(path, Math.round(performance.now() - start) + 'ms', gzipSync(data).length + 'B gzip')
}
const start = performance.now()
const db = await call(
  '/databases',
  { agent_key: true, first_document: { collection: 'tasks', data: { name: 'Docker test' } } },
  undefined,
  201,
)
assert.equal(db.document.name, 'Docker test')
assert.equal(db.url, origin + '/' + db.id)
assert.equal(db.mcp_url, origin + '/mcp')
assert.equal(new URL(db.claim_url).origin, origin)
console.log('Provision + first write', Math.round(performance.now() - start) + 'ms')
await call('/console/session', {}, undefined, 401)
await call('/auth/code', { email })
const messages = await fetch(inbox + '/messages').then((r) => r.json())
const message = messages.messages.find((m) => m.To.some((to) => to.Address === email))
assert.ok(message)
const mail = await fetch(inbox + '/message/' + message.ID).then((r) => r.json())
assert.match(mail.Text, /Your Persio.dev sign-in code is/)
const code = mail.Text.match(/\b\d{8}\b/)[0]
await call('/auth/verify', { email, code })
const token = new URL(db.claim_url).hash.slice(1)
const preview = await call('/console/preview', { token })
assert.equal(preview.documents, 1)
await call('/console/claim', { token, keep: [preview.keys[0].id] })
await call('/console/claim', { token }, undefined, 404)
await call('/' + db.id + '/tasks', undefined, db.secret, 401)
const docs = await call('/' + db.id + '/tasks', undefined, db.agent_token)
assert.equal(docs[0].name, 'Docker test')
assert.equal((await call('/console/account')).operations, 1)
assert.deepEqual((await call('/' + db.id + '/export', undefined, db.agent_token)).tasks, docs)
assert.equal((await call('/console/account')).operations, 2)
assert.ok((await call('/console/account')).bytes > 0)
await call('/console/logout', {})
await call('/console/account', undefined, undefined, 401)
console.log('HTTPS, PostgreSQL, email, ownership, permissions, quotas and logout passed.')
