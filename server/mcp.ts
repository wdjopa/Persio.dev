import type { Request, Response } from 'express'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { z } from 'zod'
import { collectionName, name } from './model.ts'

export function mcpServer(origin: string, credential?: string, create?: (body: unknown) => Promise<unknown>) {
  const server = new McpServer({ name: 'persio', version: '0.1.0' })
  const db = {
    database: z.string().regex(/^db_[\w-]+$/),
    token: z
      .string()
      .optional()
      .describe('Only for a newly provisioned database without a configured Bearer header. Keep private.'),
  }
  const collection = { ...db, collection: collectionName }
  const doc = { ...collection, id: z.string().regex(/^doc_[\w-]+$/) }
  const data = z.record(z.string(), z.unknown())
  const version = z
    .number()
    .int()
    .positive()
    .optional()
    .describe('Current _version for optimistic concurrency control.')
  type Target = { database: string; token?: string; collection?: string; id?: string; version?: number }
  async function run(method: string, target?: Target, suffix = '', body?: unknown) {
    const path = target
      ? [target.database, target.collection, target.id].filter(Boolean).join('/') + suffix
      : 'databases'
    const auth = target?.token ? 'Bearer ' + target.token : credential
    const response = await fetch(origin + '/' + path, {
      method,
      redirect: 'error',
      headers: {
        'Content-Type': 'application/json',
        ...(auth ? { Authorization: auth } : {}),
        ...(target?.version ? { 'If-Match': String(target.version) } : {}),
      },
      body: JSON.stringify(body),
    })
    return { content: [{ type: 'text' as const, text: await response.text() }], isError: !response.ok }
  }
  server.registerTool(
    'create_database',
    {
      description:
        'Provision an isolated JSON database. Keep secret private and give the single-use claim_url to its intended owner only.',
      inputSchema: {
        name: name.default('Persio.dev'),
        description: z.string().optional(),
        first_document: z
          .object({ collection: collectionName, data })
          .optional()
          .describe('Insert the first JSON object in this same request.'),
        agent_key: z
          .boolean()
          .optional()
          .describe('Request a separate CRUD key that the owner can explicitly keep when claiming.'),
      },
    },
    async (args) => {
      if (!create) return run('POST', undefined, '', args)
      return { content: [{ type: 'text' as const, text: JSON.stringify(await create(args)) }] }
    },
  )
  server.registerTool(
    'describe_database',
    { description: 'Discover accessible collections, inferred fields and counts.', inputSchema: db },
    (a) => run('GET', a, '/describe'),
  )
  server.registerTool(
    'list_documents',
    {
      description: 'Query a collection. Filters are top-level equality tests.',
      inputSchema: {
        ...collection,
        filters: z.record(z.string(), z.string()).optional(),
        limit: z.number().int().min(1).max(500).default(50),
        offset: z.number().int().nonnegative().default(0),
      },
    },
    (a) =>
      run(
        'GET',
        a,
        '?' + new URLSearchParams({ ...a.filters, limit: String(a.limit), offset: String(a.offset) }),
      ),
  )
  server.registerTool('get_document', { description: 'Get one document.', inputSchema: doc }, (a) =>
    run('GET', a),
  )
  server.registerTool(
    'create_document',
    { description: 'Insert JSON. Creates collection if needed.', inputSchema: { ...collection, data } },
    (a) => run('POST', a, '', a.data),
  )
  server.registerTool(
    'update_document',
    { description: 'Patch top-level JSON fields.', inputSchema: { ...doc, version, data } },
    (a) => run('PATCH', a, '', a.data),
  )
  server.registerTool(
    'delete_document',
    {
      description: 'Soft delete one document.',
      inputSchema: { ...doc, version },
      annotations: { destructiveHint: true },
    },
    (a) => run('DELETE', a),
  )
  server.registerTool(
    'document_versions',
    { description: 'List previous versions. Admin only.', inputSchema: doc },
    (a) => run('GET', a, '/versions'),
  )
  server.registerTool(
    'restore_document',
    {
      description: 'Restore a snapshot as a new version. Admin only.',
      inputSchema: { ...doc, version, snapshot: z.number().int().positive() },
    },
    (a) => run('POST', a, '/restore', { version: a.snapshot }),
  )
  return server
}

export async function handleMcp(req: Request, res: Response, create: (body: unknown) => Promise<unknown>) {
  // Never send the bearer token to a host derived from request headers.
  const server = mcpServer('http://127.0.0.1:' + req.socket.localPort, req.get('authorization'), create)
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  })
  res.once('close', () => void server.close())
  await server.connect(transport)
  await transport.handleRequest(req, res, req.body)
}
