// Run node examples/agent.mjs on the machine running Persio.dev.
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { Persio } from '../public/persio.js'

const url = process.env.PERSIO_URL ?? 'http://127.0.0.1:4317'
const client = new Client({ name: 'recipe-agent', version: '1' })

async function call(name, args) {
  const result = await client.callTool({ name, arguments: args })
  if (result.isError) throw Error(result.content[0].text)
  return JSON.parse(result.content[0].text)
}

try {
  await client.connect(new StreamableHTTPClientTransport(new URL('/mcp', url)))
  const { id, secret, claim_url } = await call('create_database', { name: 'Recipe book' })
  const { secret: token } = await fetch(url + '/' + id + '/keys', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + secret, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Recipe agent', permissions: ['read', 'create'] }),
  }).then(async (response) => {
    if (!response.ok) throw Error('Could not create an API key')
    return response.json()
  })
  await call('create_document', {
    database: id,
    token,
    collection: 'recipes',
    data: { name: 'Caesar salad', portions: 4, category: 'salad' },
  })
  const db = new Persio({ url, id, token })
  console.log(
    'Document written with MCP and read with the SDK',
    await db.recipes.findAll({ category: 'salad' }),
  )
  console.log('Private one-time link to claim the database in the console', claim_url)
} finally {
  await client.close()
}
