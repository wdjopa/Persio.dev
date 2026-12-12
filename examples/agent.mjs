// Exécuter avec node examples/agent.mjs sur la machine où tourne Persio.dev.
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { Persio } from '../public/persio.js'

const url = process.env.PERSIO_URL ?? 'http://127.0.0.1:4317'
const client = new Client({ name: 'agent-recettes', version: '1' })

async function call(name, args) {
  const result = await client.callTool({ name, arguments: args })
  if (result.isError) throw Error(result.content[0].text)
  return JSON.parse(result.content[0].text)
}

try {
  await client.connect(new StreamableHTTPClientTransport(new URL('/mcp', url)))
  const { id, secret, claim_url } = await call('create_database', { name: 'Carnet de recettes' })
  const { secret: token } = await fetch(url + '/' + id + '/keys', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + secret, 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Agent recettes', permissions: ['read', 'create'] }),
  }).then(async (response) => {
    if (!response.ok) throw Error('Création de la clé impossible')
    return response.json()
  })
  await call('create_document', {
    database: id,
    token,
    collection: 'recipes',
    data: { name: 'Salade César', portions: 4, category: 'salad' },
  })
  const db = new Persio({ url, id, token })
  console.log('Document écrit par MCP et relu avec le SDK', await db.recipes.findAll({ category: 'salad' }))
  console.log('Lien privé à usage unique pour récupérer la base dans la console', claim_url)
} finally {
  await client.close()
}
