import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import type { Server } from 'node:http'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { connect, type Storage } from '../server/storage.ts'
import { createApp } from '../server/app.ts'
// @ts-expect-error The public SDK is a vanilla JS module usable without a build.
import { Persio } from '../public/persio.js'

let store: Storage, server: Server, url: string
before(async () => {
  store = await connect()
  server = createApp(store).listen(0, '127.0.0.1')
  await once(server, 'listening')
  url = 'http://127.0.0.1:' + (server.address() as { port: number }).port
})
after(async () => {
  server.close()
  server.closeAllConnections()
  await store.close()
})
async function api(
  path: string,
  method = 'GET',
  body?: any,
  token?: string,
  expected = method === 'POST' ? 201 : 200,
  headers = {},
) {
  const response = await fetch(url + '/' + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...headers,
    },
    body: JSON.stringify(body),
  })
  const result = await response.json()
  assert.equal(response.status, expected, JSON.stringify(result))
  return result
}
test('Provision without an account, isolate tenants, infer types, filter and export JSON', async () => {
  const { id, secret } = await api('databases', 'POST', { name: 'Test' })
  const other = await api('new', 'POST')
  const path = id + '/recipes'
  const first = await api(path, 'POST', { name: 'a', category: 'salad', x: 3, nested: { a: 1 } }, secret)
  await api(path, 'POST', { name: 'b', x: ['a'] }, secret)
  await api(path, 'GET', undefined, other.secret, 401)
  await api(path, 'POST', { id: 'reserved' }, secret, 400)
  await api(id + '/keys', 'POST', { name: 'bad', scope: 'recipes', permissions: ['admin'] }, secret, 400)
  const { collections } = await api(id + '/describe', 'GET', undefined, secret)
  assert.equal(collections.recipes.fields.x, 'array|number')
  assert.equal(collections.recipes.count, 2)
  assert.deepEqual(await api(path + '?category=salad', 'GET', undefined, secret), [first])
  assert.equal((await api(path + '?_q=SALAD', 'GET', undefined, secret)).length, 1)
  assert.equal((await api(id + '/export', 'GET', undefined, secret)).recipes.length, 2)
})
test('Prevent stale writes, preserve versions and restore a deleted document', async () => {
  const { id, secret } = await api('new', 'POST')
  const doc = await api(id + '/notes', 'POST', { x: 3, y: true }, secret)
  const path = id + '/notes/' + doc.id
  const headers = { 'If-Match': '1' }
  assert.equal((await api(path, 'PATCH', { x: 4 }, secret, 200, headers)).y, true)
  await api(path, 'PUT', { x: 5 }, secret, 412, headers)
  await api(path, 'DELETE', undefined, secret)
  await api(path, 'GET', undefined, secret, 404)
  const versions = await api(path + '/versions', 'GET', undefined, secret)
  assert.equal(versions.length, 3)
  assert.equal(versions[0].deleted, true)
  const restored = await api(path + '/restore', 'POST', { version: 1 }, secret, 200)
  assert.equal(restored.x, 3)
  assert.equal(restored._version, 4)
})
test('Scoped SDK and streaming, cross-collection restrictions and revocation', async () => {
  const { id, secret } = await api('new', 'POST')
  for (const name of ['items', 'private']) await api(id + '/' + name, 'POST', { v: 1 }, secret)
  const key = await api(
    id + '/keys',
    'POST',
    { name: 'Alice', permissions: ['read', 'create'], scope: 'items' },
    secret,
  )
  const sdk = new Persio({ url, id, token: key.secret })
  assert.deepEqual(Object.keys((await sdk.describe()).collections), ['items'])
  await assert.rejects(sdk.private.findAll(), { status: 403 })
  await assert.rejects(sdk.items.delete('a'), { status: 403 })
  await api(id + '/keys', 'GET', undefined, key.secret, 403)
  const stream = await fetch(url + '/' + id + '/events', {
    headers: { authorization: 'Bearer ' + key.secret },
  })
  const reader = stream.body!.getReader()
  await reader.read()
  const item = await sdk.items.create({ v: 2 })
  assert.match(new TextDecoder().decode((await reader.read()).value), /change/)
  assert.equal((await sdk.items.get(item.id)).v, 2)
  await api(id + '/keys/' + key.id, 'DELETE', undefined, secret)
  assert.equal((await reader.read()).done, true)
  await assert.rejects(sdk.items.findAll(), { status: 401 })
})
test('One-time claim transfers ownership to a browser and invalidates prior keys', async () => {
  const { id, secret, claim_url } = await api('new', 'POST')
  const res = await fetch(url + '/console/session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{"skipDemo":true}',
  })
  const Cookie = res.headers.get('set-cookie')!.split(';')[0]
  const body = { token: new URL(claim_url).hash.slice(1) }
  await api('console/claim', 'POST', body, undefined, 200, { Cookie })
  await api('console/claim', 'POST', body, undefined, 404, { Cookie })
  await api(id + '/describe', 'GET', undefined, secret, 401)
  await api(id + '/describe', 'GET', undefined, undefined, 200, { Cookie })
  await api(id + '/describe', 'GET', undefined, undefined, 403, { Cookie, Origin: 'https://example.com' })
})
test('Real MCP client provisions and operates on the REST database', async () => {
  const client = new Client({ name: 'test', version: '1' })
  await client.connect(new StreamableHTTPClientTransport(new URL(url + '/mcp')))
  const call = async (name: string, args: any) => {
    const result = await client.callTool({ name, arguments: args })
    assert.ok(!result.isError, JSON.stringify(result.content))
    return JSON.parse((result.content as any)[0].text)
  }
  const { id, secret } = await call('create_database', { name: 'MCP test' })
  const params = { database: id, token: secret, collection: 'tasks' }
  const doc = await call('create_document', { ...params, data: { done: false } })
  assert.equal((await call('get_document', { ...params, id: doc.id })).done, false)
  assert.equal((await api(id + '/tasks', 'GET', undefined, secret))[0].id, doc.id)
  await client.close()
})
test('A write-only key cannot see a private field by patching a different one', async () => {
  const { id, secret } = await api('databases', 'POST')
  const doc = await api(id + '/jobs', 'POST', { summary: 'private', done: false }, secret)
  const { secret: key } = await api(
    id + '/keys',
    'POST',
    { name: 'Writer', scope: 'jobs', permissions: ['update'] },
    secret,
  )
  const path = id + '/jobs/' + doc.id
  const ack = await api(path, 'PATCH', { done: true }, key)
  assert.deepEqual(ack, { id: doc.id, _version: 2 })
  await api(path, 'GET', undefined, key, 403)
  await api(id + '/export', 'GET', undefined, key, 403)
  assert.equal((await api(path, 'GET', undefined, secret)).summary, 'private')
})
test('Concurrent patches with the same version yield a single winner and one audit event', async () => {
  const { id, secret } = await api('new', 'POST')
  const doc = await api(id + '/queue', 'POST', { value: 0 }, secret)
  const path = id + '/queue/' + doc.id
  const result = await Promise.all(
    [1, 2].map((value) =>
      fetch(url + '/' + path, {
        method: 'PATCH',
        headers: { Authorization: 'Bearer ' + secret, 'If-Match': '1', 'Content-Type': 'application/json' },
        body: JSON.stringify({ value }),
      }),
    ),
  )
  assert.deepEqual(result.map((r) => r.status).sort(), [200, 412])
  const logs = await api(id + '/activity', 'GET', undefined, secret)
  assert.equal(logs.filter((r: any) => r.action === 'update').length, 1)
  await api(path, 'PUT', { big: 'x'.repeat(65536) }, secret, 413)
  assert.equal((await api(path, 'GET', undefined, secret))._version, 2)
})
test('Browser demo and empty database are separate and only visible to the owning session', async () => {
  const res = await fetch(url + '/console/session', { method: 'POST' })
  const Cookie = res.headers.get('set-cookie')!.split(';')[0]
  const [example] = await res.json()
  const db = await api('console/databases', 'POST', { name: 'empty' }, undefined, 201, { Cookie })
  await api(db.id + '/describe', 'GET', undefined, undefined, 401)
  const info = await api(example.id + '/describe', 'GET', undefined, undefined, 200, { Cookie })
  assert.equal(info.collections.recipes.count, 24)
  const demo = await api(example.id + '/export', 'GET', undefined, undefined, 200, { Cookie })
  assert.ok(demo.recipes.some((r: any) => r.name === 'Caesar salad'))
  assert.ok(demo.meal_plans.some((r: any) => r.day === 'Monday' && r.meal === 'Lunch'))
  assert.deepEqual(
    (await api(db.id + '/describe', 'GET', undefined, undefined, 200, { Cookie })).collections,
    {},
  )
  await api(db.id + '/collections', 'POST', { name: 'todos' }, undefined, 201, { Cookie })
  await api(db.id + '/collections', 'POST', { name: 'todos' }, undefined, 409, { Cookie })
  await api(db.id + '/collections', 'POST', { name: 'describe' }, undefined, 400, { Cookie })
  const key = await api(
    db.id + '/keys',
    'POST',
    { name: 'app', scope: 'todos', permissions: ['read'] },
    undefined,
    201,
    { Cookie },
  )
  const list = await api(db.id + '/keys', 'GET', undefined, undefined, 200, { Cookie })
  assert.equal('digest' in list[0], false)
  assert.equal('secret' in list[0], false)
  assert.equal(list[0].prefix, key.secret.slice(0, 10))
})

test('MCP stdio uses a scoped token from the environment, without passing it to tools', async () => {
  const { id, secret } = await api('databases', 'POST')
  await api(id + '/jobs', 'POST', { summary: 'visible' }, secret)
  const { secret: key } = await api(
    id + '/keys',
    'POST',
    { name: 'Reader', scope: 'jobs', permissions: ['read'] },
    secret,
  )
  const { StdioClientTransport } = await import('@modelcontextprotocol/sdk/client/stdio.js')
  const client = new Client({ name: 'stdio-test', version: '1' })
  try {
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: ['--import', 'tsx', 'server/stdio.ts'],
        env: { PERSIO_URL: url, PERSIO_TOKEN: key },
      }),
    )
    const result = await client.callTool({
      name: 'list_documents',
      arguments: { database: id, collection: 'jobs' },
    })
    assert.ok(!result.isError)
    assert.match(JSON.stringify(result.content), /visible/)
    const rejected = await client.callTool({
      name: 'create_document',
      arguments: { database: id, collection: 'jobs', data: { x: true } },
    })
    assert.equal(rejected.isError, true)
  } finally {
    await client.close()
  }
})

test('Documented example provisions via MCP and reads back with JavaScript', async () => {
  const { execFile } = await import('node:child_process')
  const { promisify } = await import('node:util')
  const { stdout } = await promisify(execFile)(process.execPath, ['examples/agent.mjs'], {
    env: { ...process.env, PERSIO_URL: url },
    timeout: 10000,
  })
  assert.ok(stdout.includes('Caesar salad'))
  assert.ok(stdout.includes(url + '/claim#'))
  assert.doesNotMatch(stdout, /\b[sp]k_[\w-]{43}/)
})

test('Migrating the original cookie keeps the same databases without seeding again', async () => {
  const first = await fetch(url + '/console/session', { method: 'POST' })
  const dbs = await first.json()
  const Cookie = first.headers.get('set-cookie')!.split(';')[0].replace('persio_session=', 'yourdb_session=')
  const result = await fetch(url + '/console/session', { method: 'POST', headers: { Cookie } })
  assert.deepEqual(await result.json(), dbs)
  assert.ok(result.headers.getSetCookie().some((c) => c.startsWith('persio_session=')))
})

test('JSON export spans cursor batches, respects scopes, includes empty collections and skips tombstones', async () => {
  const { id, secret } = await api('new', 'POST')
  assert.deepEqual(await api(id + '/export', 'GET', undefined, secret), {})
  for (const name of ['empty', 'items', 'private']) await api(id + '/collections', 'POST', { name }, secret)
  await store.query(
    `INSERT INTO documents(database_id,collection,id,data,deleted)
    SELECT $1,'items','doc_' || n, jsonb_build_object('value', n, 'label', '🍵'), n=140
    FROM generate_series(1,140) AS n`,
    [id],
  )
  await api(id + '/private', 'POST', { visible: false }, secret)
  const exported = await api(id + '/export', 'GET', undefined, secret)
  assert.deepEqual(exported.empty, [])
  assert.equal(exported.private.length, 1)
  assert.equal(exported.items.length, 139)
  assert.equal(new Set(exported.items.map((item: any) => item.value)).size, 139)
  assert.ok(exported.items.every((item: any) => item.label === '🍵' && item.value < 140))
  const key = await api(
    id + '/keys',
    'POST',
    { name: 'Reader', permissions: ['read'], scope: 'items' },
    secret,
  )
  assert.deepEqual(await api(id + '/export', 'GET', undefined, key.secret), { items: exported.items })
})
