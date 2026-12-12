import { z } from 'zod'
import type { Storage } from './storage.ts'
import { collectionName, details, insert, issue, operations, owner, provision } from './model.ts'

const create = details.extend({
  first_document: z
    .object({ collection: collectionName, data: z.record(z.string(), z.unknown()) })
    .optional(),
  agent_key: z.boolean().default(false),
})

export async function provisionForAgent(store: Storage, origin: string, body: unknown) {
  const options = create.parse({ name: 'Persio.dev', ...(body as object) })
  return store.transaction(async (tx) => {
    const { id, secret, claim } = await provision(tx, options)
    const actor = { ...owner(id), actor: 'Agent' }
    const agent = options.agent_key
      ? await issue(tx, actor, { name: 'Agent initial', permissions: [...operations] })
      : undefined
    const first = options.first_document
    const document = first ? await insert(tx, actor, first.collection, first.data) : undefined
    return {
      id,
      url: origin + '/' + id,
      secret,
      agent_token: agent?.secret,
      claim_url: origin + '/claim#' + claim,
      document,
      describe_url: origin + '/' + id + '/describe',
      mcp_url: origin + '/mcp',
      docs: origin + '/docs',
    }
  })
}
