import { plans } from './plans.ts'

export const starter = {
  name: 'Project notes',
  agent_key: true,
  first_document: { collection: 'tasks', data: { title: 'Ship the demo', done: false } },
}
export const quickstart = (origin: string) => `curl -X POST ${origin}/databases \\
  -H 'Content-Type: application/json' \\
  -d '${JSON.stringify(starter)}'`
export const pricing = Object.values(plans)
  .map(
    (p) =>
      `- ${p.name}: USD ${p.price}/month, ${p.databases} databases, ${p.storage} MiB storage, ${p.operations} API calls per month.`,
  )
  .join('\n')
export function guide(origin: string, hosted: boolean, preview = false, workspace = false) {
  return `# Persio.dev — JSON databases for AI agents

Persio.dev lets an AI agent create a persistent JSON database and save its first document in a single HTTP request. No account is needed to start. REST, the JavaScript SDK and MCP access the same documents. There is no vector search or SQL interface.

For professional use. Review the [Terms of Service](${origin}/terms) and [Privacy Policy](${origin}/privacy) before sending data. Never purchase a subscription on behalf of a user through an agent.

## Create and write

\`\`\`sh
${quickstart(origin)}
\`\`\`

POST /databases accepts an empty body or a JSON object. The first_document and agent_key options are optional.
The HTTP 201 response includes id, url, describe_url, mcp_url, secret, claim_url and optionally document and agent_token. Save the response in a private secret store. Never embed secret in client code. Send only claim_url to the intended human over a private channel.

## Read and update

Set DB_URL to the returned url and PERSIO_TOKEN to a scoped token or agent_token. Use the initial secret only for administration.

\`\`\`sh
curl "$DB_URL/describe" -H "Authorization: Bearer $PERSIO_TOKEN"
curl "$DB_URL/tasks?done=false" -H "Authorization: Bearer $PERSIO_TOKEN"
curl -X PATCH "$DB_URL/tasks/$DOCUMENT_ID" -H "Authorization: Bearer $PERSIO_TOKEN" -H 'Content-Type: application/json' -H 'If-Match: 1' -d '{"done":true}'
\`\`\`

Use an object's _version in If-Match. HTTP 412 means read the latest document and reconcile changes. PATCH is a shallow merge. Lists return at most 100 results by default. Page with limit (1–500) and offset. A document may contain up to 64 KiB of JSON. System fields id, _created_at, _updated_at and _version are read-only.

## MCP

Use Streamable HTTP at ${origin}/mcp. Start with create_database or set a Bearer token and call describe_database with database set to the returned id. Use list_documents, get_document, create_document, update_document and delete_document. Only administrators can call document_versions and restore_document.

## Hand off to the human

Open claim_url, ${preview ? 'have the human create a preview workspace or use their private workspace key' : workspace ? 'have the human create a workspace or sign in with their private workspace key' : hosted ? 'verify the owner email by one-time code' : 'use the same browser profile'}, review the name and document count, then confirm. The URL and documents stay the same. The initial admin key is revoked. The owner must explicitly retain the agent key to keep the agent connected. A claimed link cannot be reused.

## Limits

${preview ? 'Preview for test data only. Unclaimed databases have 5 MiB and 10,000 calls per month. Only the Free plan is enabled.' : hosted ? 'Unclaimed databases have 5 MiB and 10,000 calls per month. Hosted subscriptions apply per account.\n' + pricing : 'This local instance stores up to 50 MiB of active JSON per database. Paid plans are for hosted instances.'}

## Reference

- [OpenAPI](${origin}/openapi.json)
- [JavaScript SDK](${origin}/persio.js)
- [MCP guide](${origin}/docs/mcp)
- [Documentation](${origin}/docs)
- [Source code](https://github.com/wdjopa/Persio.dev)
`
}

export function openapi(origin: string) {
  const json = { type: 'object', additionalProperties: true }
  const string = { type: 'string' }
  const paths: Record<string, Record<string, unknown>> = {}
  function operation(
    method: string,
    path: string,
    operationId: string,
    summary: string,
    body?: object,
    response: object = json,
    code = 200,
  ) {
    const parameters: object[] = [...path.matchAll(/\{(\w+)\}/g)].map(([, name]) => ({
      name,
      in: 'path',
      required: true,
      schema: string,
    }))
    if (operationId === 'listDocuments')
      parameters.push(
        ...['limit', 'offset', '_q'].map((name) => ({
          name,
          in: 'query',
          schema: name === '_q' ? string : { type: 'integer' },
        })),
      )
    if (['patch', 'put', 'delete'].includes(method) || operationId === 'restoreDocument')
      parameters.push({ name: 'If-Match', in: 'header', schema: string })
    paths[path] ??= {}
    paths[path][method] = {
      operationId,
      summary,
      parameters,
      ...(operationId === 'createDatabase' ? { security: [] } : {}),
      ...(body
        ? {
            requestBody: {
              required: operationId !== 'createDatabase',
              content: { 'application/json': { schema: body } },
            },
          }
        : {}),
      responses: {
        [code]: { description: 'Success', content: { 'application/json': { schema: response } } },
        default: { description: 'Error with JSON error field' },
      },
    }
  }
  const db = '/{database}',
    c = db + '/{collection}',
    doc = c + '/{id}'
  const list = { type: 'array', items: json }
  operation(
    'post',
    '/databases',
    'createDatabase',
    'Provision without an account. Store secret and claim_url privately.',
    {
      type: 'object',
      properties: {
        name: string,
        description: string,
        agent_key: { type: 'boolean' },
        first_document: {
          type: 'object',
          required: ['collection', 'data'],
          properties: { collection: string, data: json },
        },
      },
      example: starter,
    },
    {
      type: 'object',
      properties: {
        id: string,
        url: string,
        secret: string,
        claim_url: string,
        agent_token: string,
        document: json,
      },
      required: ['id', 'url', 'secret', 'claim_url'],
    },
    201,
  )
  operation('get', db + '/describe', 'describeDatabase', 'Discover field types, counts and collections')
  operation('get', db + '/export', 'exportDatabase', 'Export all accessible active documents')
  operation(
    'get',
    c,
    'listDocuments',
    'List documents. Additional query parameters match top-level fields by equality.',
    undefined,
    list,
  )
  operation('post', c, 'createDocument', 'Insert JSON and create the collection if absent', json, json, 201)
  operation('get', doc, 'getDocument', 'Read one document')
  operation('patch', doc, 'updateDocument', 'Merge top-level fields', json)
  operation('put', doc, 'replaceDocument', 'Replace user fields', json)
  operation('delete', doc, 'deleteDocument', 'Soft delete a document')
  operation('get', doc + '/versions', 'documentVersions', 'List snapshots. Admin only.', undefined, list)
  operation('post', doc + '/restore', 'restoreDocument', 'Restore a snapshot. Admin only.', {
    type: 'object',
    required: ['version'],
    properties: { version: { type: 'integer', minimum: 1 } },
  })
  operation('get', db + '/keys', 'listKeys', 'List key metadata. Admin only.', undefined, list)
  operation(
    'post',
    db + '/keys',
    'createKey',
    'Issue a limited credential. Admin only.',
    {
      type: 'object',
      required: ['name', 'permissions'],
      properties: {
        name: string,
        scope: string,
        permissions: {
          type: 'array',
          items: { type: 'string', enum: ['read', 'create', 'update', 'delete'] },
        },
      },
    },
    json,
    201,
  )
  operation('delete', db + '/keys/{key}', 'revokeKey', 'Revoke a credential. Admin only.')
  return {
    openapi: '3.1.0',
    info: {
      termsOfService: origin + '/terms',
      contact: { name: 'Devoile', url: origin + '/legal', email: 'contact@devoile.net' },
      title: 'Persio.dev',
      version: '0.1.0',
      description: 'JSON document storage for AI agents.',
    },
    servers: [{ url: origin }],
    paths,
    components: { securitySchemes: { bearer: { type: 'http', scheme: 'bearer' } } },
    security: [{ bearer: [] }],
  }
}
