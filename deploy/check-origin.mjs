// Read-only. No databases, sign-in messages, or subscriptions are created.
import assert from 'node:assert/strict'
const origin = process.argv[2]?.replace(/\/$/, '')
if (!origin || !origin.startsWith('https://') || new URL(origin).origin !== origin)
  throw new Error('Use node deploy/check-origin.mjs https://your-public-host')

async function get(path, accept = '*/*') {
  const res = await fetch(origin + path, {
    headers: { Accept: accept },
    redirect: 'error',
    signal: AbortSignal.timeout(12000),
  })
  assert.equal(res.status, 200, path + ' returned ' + res.status)
  return res
}
const health = await (await get('/healthz')).json()
assert.ok(health.hosted && health.status === 'ok' && health.service === 'Persio.dev')
const sitemap = await (await get('/sitemap.xml')).text()
for (const path of [
  '/',
  '/fr',
  '/docs',
  '/docs/mcp',
  '/pricing',
  '/terms',
  '/privacy',
  '/refunds',
  '/legal',
]) {
  const html = await (await get(path, 'text/html')).text()
  assert.ok(html.includes('rel="canonical" href="' + origin + path + '"'), 'Wrong canonical on ' + path)
  assert.ok(sitemap.includes('<loc>' + origin + path + '</loc>'), 'Missing URL for ' + path)
}
const spec = await (await get('/openapi.json')).json()
assert.equal(spec.servers[0].url, origin)
assert.ok((await (await get('/llms.txt')).text()).includes(origin + '/databases'))
assert.ok((await (await get('/docs', 'text/markdown')).text()).includes(origin + '/mcp'))
assert.ok((await (await get('/robots.txt')).text()).includes(origin + '/sitemap.xml'))
const consolePage = await get('/app')
assert.match(consolePage.headers.get('x-robots-tag') ?? '', /noindex/)
assert.match(consolePage.headers.get('cache-control') ?? '', /no-store/)
const mcp = await fetch(origin + '/mcp', {
  method: 'POST',
  redirect: 'error',
  signal: AbortSignal.timeout(12000),
  headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
  body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
})
assert.equal(mcp.status, 200)
const tools = (await mcp.json()).result.tools.map((tool) => tool.name)
assert.ok(tools.includes('create_database') && tools.includes('describe_database'))
console.log('Hosted health, canonical URLs, discovery files, MCP tools and private console headers passed.')
