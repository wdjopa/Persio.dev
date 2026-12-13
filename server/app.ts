import express, { type Request, type Response, type ErrorRequestHandler } from 'express'
import { EventEmitter } from 'node:events'
import { pipeline } from 'node:stream/promises'
import { z } from 'zod'
import type { SQL, Storage } from './storage.ts'
import {
  allow,
  audit,
  authenticate,
  check,
  collectionName,
  details,
  Failure,
  hash,
  insert,
  issue,
  mutate,
  newKey,
  owner,
  present,
  provision,
  type Principal,
} from './model.ts'
import { describe, exportJSON } from './queries.ts'
import { browserOwner, openSession, accountRoutes, limiter, type Hosted } from './access.ts'
import { billingRoutes, stripeWebhook } from './billing.ts'
import { capacity, meter } from './plans.ts'
import { provisionForAgent } from './provision.ts'
import { publicSite } from './site.tsx'
import { handleMcp } from './mcp.ts'

const limit = z.coerce.number().int().min(1).max(500).default(100)
const offset = z.coerce.number().int().min(0).max(2147483647).default(0)
const maxStorage = 50 * 1024 * 1024
function auth(tx: SQL, req: Request, owner?: string) {
  const header = req.get('authorization')
  if (header) check(/^Bearer [\w-]+$/i.test(header), 401, 'Invalid API key.')
  return authenticate(tx, String(req.params.db), header?.slice(7), owner)
}

type Handler = (tx: SQL, user: Principal, request: Request, response: Response) => Promise<unknown>
export function createApp(store: Storage, hosted?: Hosted) {
  const baseURL = (req: Request) => hosted?.origin || req.protocol + '://' + req.get('host')
  const app = express()
  const bus = new EventEmitter()
  bus.setMaxListeners(0)
  app.disable('x-powered-by')
  app.enable('case sensitive routing')
  app.enable('strict routing')
  if (hosted?.proxy) app.set('trust proxy', 1)
  app.use((req, res, next) => {
    const host = req.hostname
    const origin = req.get('origin')
    const trusted =
      ['127.0.0.1', 'localhost', '[::1]'].includes(host) ||
      (hosted && new URL(hosted.origin).hostname === host)
    if (!trusted || !/^[a-zA-Z0-9.\[\]:-]+$/.test(req.get('host') ?? ''))
      return res.status(403).json({ error: 'Unknown host.' })
    if (origin && origin !== baseURL(req)) {
      // Only configured web apps with bearer credentials may call the data API cross-origin.
      const moduleRequest = req.path === '/persio.js' && req.method === 'GET'
      const dataRequest =
        req.path.startsWith('/db_') && (req.method === 'OPTIONS' || req.get('authorization'))
      if (!process.env.APP_ORIGINS?.split(',').includes(origin) || !(moduleRequest || dataRequest))
        return res.status(403).json({ error: 'Origin not allowed.' })
      res.set('Access-Control-Allow-Origin', origin).vary('Origin')
      res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization, If-Match')
      res.set('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE')
      if (req.method === 'OPTIONS') return res.sendStatus(204)
    }
    res
      .set('Referrer-Policy', 'no-referrer')
      .set('X-Content-Type-Options', 'nosniff')
      .set('X-Frame-Options', 'DENY')
    if (/^\/(console|claim|app|auth|stripe|new|databases|db_|mcp)/.test(req.path))
      res.set('Cache-Control', 'no-store').set('X-Robots-Tag', 'noindex, nofollow')
    next()
  })
  publicSite(app, hosted)
  if (hosted?.billing) stripeWebhook(app, store, hosted.billing)
  else if (hosted?.workspace)
    app.post('/stripe/webhook', (_req, res) => res.status(503).json({ error: 'Billing is not configured.' }))
  app.use(express.json({ limit: '256kb' }))
  if (hosted) {
    const provisionLimit = limiter(10, 60)
    app.use(['/databases', '/new', '/mcp'], (req, res, next) => {
      if (req.method !== 'POST' || (req.baseUrl === '/mcp' && req.body?.params?.name !== 'create_database'))
        return next()
      return provisionLimit(req, res, next)
    })
    app.use(['/console/checkout', '/console/sync', '/console/portal'], limiter(30, 5))
    accountRoutes(app, store, hosted)
    billingRoutes(
      app,
      store,
      hosted.origin,
      hosted.billing,
      (req) => browserOwner(store, req, hosted),
      hosted.workspace ? 'workspace' : hosted.preview ? 'preview' : 'email',
    )
  }

  app.get('/healthz', async (_req, res) => {
    await store.query('SELECT 1')
    res.json({ status: 'ok', service: 'Persio.dev', hosted: !!hosted })
  })
  app.post(['/databases', '/new'], async (req, res) => {
    res.status(201).json(await provisionForAgent(store, baseURL(req), req.body))
  })
  app.post('/console/session', async (req, res) => {
    if (hosted?.workspace) res.set('X-Persio-Auth', 'workspace')
    if (hosted?.preview) res.set('X-Persio-Auth', 'preview')
    const digest = await openSession(store, req, res, hosted)
    res.set('X-Persio-Mode', hosted ? 'hosted' : 'local')
    res.json(
      (
        await store.query('SELECT id,name,demo FROM databases WHERE owner_hash=$1 ORDER BY created_at', [
          digest,
        ])
      ).rows,
    )
  })
  app.post('/console/databases', async (req, res) => {
    const who = await browserOwner(store, req, hosted)
    check(who, 401, 'A valid session is required.')
    res.status(201).json(
      await store.transaction(async (tx) => {
        if (hosted) await capacity(tx, who)
        return provision(tx, details.parse(req.body), who)
      }),
    )
  })
  app.post('/console/preview', async (req, res) => {
    const token = z.string().length(43).parse(req.body?.token)
    const [db] = (
      await store.query(
        `SELECT b.id,b.name,
      (SELECT count(*)::int FROM documents WHERE database_id=b.id AND NOT deleted) AS documents
      FROM databases b WHERE b.claim_hash=$1 AND b.owner_hash IS NULL`,
        [hash(token)],
      )
    ).rows
    check(db, 404, 'This claim link is invalid or has already been used.')
    const keys = (
      await store.query(
        'SELECT id,name,permissions,scope FROM access_tokens WHERE database_id=$1 AND NOT admin',
        [db.id],
      )
    ).rows
    res.json({ ...db, keys })
  })
  app.post('/console/claim', async (req, res) => {
    const who = await browserOwner(store, req, hosted)
    check(who, 401, 'A valid session is required.')
    const token = z.string().min(32).parse(req.body?.token)
    const result = await store.transaction(async (tx) => {
      const [db] = (
        await tx.query(
          `UPDATE databases SET owner_hash=$1,claim_hash=NULL
        WHERE claim_hash=$2 AND owner_hash IS NULL RETURNING id,name,live_bytes`,
          [who, hash(token)],
        )
      ).rows
      check(db, 404, 'This claim link is invalid or has already been used.')
      if (hosted) await capacity(tx, who, true)
      const keep = z.array(z.string()).max(100).default([]).parse(req.body?.keep)
      await tx.query(
        'DELETE FROM access_tokens WHERE database_id=$1 AND (admin OR NOT(id=ANY($2::text[])))',
        [db.id, keep],
      )
      await audit(tx, owner(db.id), 'claim')
      return db
    })
    bus.emit(result.id, 'reset')
    res.json(result)
  })
  app.post('/mcp', (req, res) => handleMcp(req, res, (body) => provisionForAgent(store, baseURL(req), body)))
  app.all('/mcp', (_req, res) => res.set('Allow', 'POST').sendStatus(405))

  const api = express.Router({ mergeParams: true, caseSensitive: true })
  api.use(async (req, res, next) => {
    if (!req.get('authorization')) res.locals.owner = await browserOwner(store, req, hosted)
    next()
  })
  const handle =
    (run: Handler, status = 200) =>
    async (req: Request, res: Response) => {
      const write = !['GET', 'HEAD'].includes(req.method)
      const id = String(req.params.db)
      const result = await store.transaction(async (tx) => {
        if (write) await tx.query('SELECT id FROM databases WHERE id=$1 FOR UPDATE', [id])
        const user = await auth(tx, req, res.locals.owner)
        const value = await run(tx, user, req, res)
        const checkStorage = !!(write && req.params.collection && req.method !== 'DELETE')
        if (hosted) await meter(tx, id, !!user.keyId, checkStorage)
        else if (checkStorage) {
          const [stats] = (await tx.query('SELECT live_bytes FROM databases WHERE id=$1', [id])).rows
          check(Number(stats.live_bytes) <= maxStorage, 413, 'Storage quota exceeded.')
        }
        return value
      })
      if (write) bus.emit(id, 'change', req.params.collection, req.params.key)
      res.status(status).json(result)
    }
  api.get('/events', async (req, res) => {
    const user = await auth(store, req, res.locals.owner)
    allow(user, 'read')
    res.set({ 'Content-Type': 'text/event-stream', 'X-Accel-Buffering': 'no', 'Cache-Control': 'no-cache' })
    res.flushHeaders()
    res.write(': connected\n\n')
    function notify(kind: string, collection?: string, revoked?: string) {
      if (user.keyId && (kind === 'reset' || user.keyId === revoked)) return res.end()
      if (!user.scope || collection === user.scope) res.write('data: {"type":"change"}\n\n')
    }
    const timer = setInterval(() => res.write(': keepalive\n\n'), 20000)
    bus.on(user.id, notify)
    res.on('close', () => {
      clearInterval(timer)
      bus.off(user.id, notify)
    })
  })
  api.get(
    '/describe',
    handle(async (tx, user) => {
      allow(user, 'read')
      return describe(tx, user)
    }),
  )
  api.get('/export', async (req, res) => {
    // Commit metering before streaming so slow downloads can't lock monthly usage.
    if (hosted && req.get('authorization'))
      await store.transaction(async (tx) => {
        const user = await auth(tx, req)
        allow(user, 'read')
        await meter(tx, user.id, true, false)
      })
    await store.transaction(async (tx) => {
      const user = await auth(tx, req, res.locals.owner)
      allow(user, 'read')
      res.attachment(user.id + '.json')
      if (req.method === 'HEAD') return res.end()
      res.setTimeout(30000, () => res.destroy())
      await pipeline(exportJSON(tx, user), res)
    })
  })
  api.patch(
    '/settings',
    handle(async (tx, user, req) => {
      allow(user, 'admin')
      const info = details.parse(req.body)
      await tx.query('UPDATE databases SET name=$2,description=$3 WHERE id=$1', [
        user.id,
        info.name,
        info.description,
      ])
      await audit(tx, user, 'settings')
      return info
    }),
  )
  api.get(
    '/activity',
    handle(async (tx, user, req) => {
      allow(user, 'admin')
      return (
        await tx.query(
          `SELECT * FROM audit_logs WHERE database_id=$1
      ORDER BY created_at DESC,id DESC LIMIT $2 OFFSET $3`,
          [user.id, limit.parse(req.query.limit), offset.parse(req.query.offset)],
        )
      ).rows
    }),
  )
  api.get(
    '/keys',
    handle(async (tx, user) => {
      allow(user, 'admin')
      return (
        await tx.query(
          `SELECT id,name,prefix,scope,permissions,admin,created_at FROM access_tokens
      WHERE database_id=$1 ORDER BY created_at DESC`,
          [user.id],
        )
      ).rows
    }),
  )
  api.post(
    '/keys',
    handle(async (tx, user, req) => {
      allow(user, 'admin')
      check(req.body?.permissions?.length, 400, 'Select at least one permission.')
      return issue(tx, user, newKey.parse(req.body))
    }, 201),
  )
  api.delete(
    '/keys/:key',
    handle(async (tx, user, req) => {
      allow(user, 'admin')
      const { rows } = await tx.query(
        'DELETE FROM access_tokens WHERE id=$1 AND database_id=$2 AND NOT admin RETURNING id',
        [req.params.key, user.id],
      )
      check(rows.length, 404, 'API key not found.')
      await audit(tx, user, 'key.revoke')
      return { revoked: true }
    }),
  )
  api.post(
    '/collections',
    handle(async (tx, user, req) => {
      allow(user, 'admin')
      const name = collectionName.parse(req.body?.name)
      await tx.query('INSERT INTO collections(database_id,name) VALUES ($1,$2)', [user.id, name])
      await audit(tx, user, 'collection.create', name)
      return { name }
    }, 201),
  )
  api.param('collection', (_req, _res, next, value) => {
    const parsed = collectionName.safeParse(value)
    next(parsed.success ? undefined : parsed.error)
  })
  api.post(
    '/:collection',
    handle(async (tx, user, req) => {
      const c = String(req.params.collection)
      allow(user, 'create', c)
      return insert(tx, user, c, req.body)
    }, 201),
  )
  api.get(
    '/:collection',
    handle(async (tx, user, req, res) => {
      const c = String(req.params.collection)
      allow(user, 'read', c)
      const { limit: take, offset: skip, _q: search, ...filters } = req.query
      const args: unknown[] = [user.id, c, limit.parse(take), offset.parse(skip)]
      const conditions = ['database_id=$1', 'collection=$2', 'NOT deleted']
      for (const [k, v] of Object.entries(filters)) {
        args.push(k, z.string().parse(v))
        conditions.push(`(data ->> $${args.length - 1}::text) = $${args.length}`)
      }
      if (search) {
        args.push(z.string().parse(search))
        conditions.push(`strpos(lower(id || ' ' || data::text),lower($${args.length}))>0`)
      }
      const { rows } = await tx.query(
        `SELECT *,${args.length === 4 ? '(SELECT count(*) FROM documents WHERE database_id=$1 AND collection=$2 AND NOT deleted)' : 'count(*) OVER()'} AS total FROM documents WHERE ${conditions.join(' AND ')}
      ORDER BY updated_at DESC,id LIMIT $3 OFFSET $4`,
        args,
      )
      res.set('X-Total-Count', String(rows[0]?.total ?? 0))
      return rows.map(present)
    }),
  )
  api.get(
    '/:collection/:id',
    handle(async (tx, user, req, res) => {
      const c = String(req.params.collection)
      allow(user, 'read', c)
      const [doc] = (
        await tx.query(
          'SELECT * FROM documents WHERE database_id=$1 AND collection=$2 AND id=$3 AND NOT deleted',
          [user.id, c, req.params.id],
        )
      ).rows
      check(doc, 404, 'Document not found.')
      res.set('ETag', '"' + doc.version + '"')
      return present(doc)
    }),
  )
  for (const [method, action] of [
    ['patch', 'update'],
    ['put', 'replace'],
    ['delete', 'delete'],
    ['post', 'restore'],
  ] as const) {
    api[method](
      '/:collection/:id' + (action === 'restore' ? '/restore' : ''),
      handle(async (tx, user, req) => {
        const c = String(req.params.collection)
        allow(user, action === 'restore' ? 'admin' : action === 'replace' ? 'update' : action, c)
        const result = await mutate(tx, user, c, String(req.params.id), action, req.body, req.get('if-match'))
        // A write-only client must never see fields it didn't supply in its patch.
        if (!user.permissions.includes('read')) return { id: result.id, _version: result._version }
        return result
      }),
    )
  }
  api.get(
    '/:collection/:id/versions',
    handle(async (tx, user, req) => {
      allow(user, 'admin')
      return (
        await tx.query(
          `SELECT * FROM document_versions WHERE database_id=$1 AND collection=$2 AND document_id=$3
      ORDER BY version DESC LIMIT $4 OFFSET $5`,
          [
            user.id,
            req.params.collection,
            req.params.id,
            limit.parse(req.query.limit),
            offset.parse(req.query.offset),
          ],
        )
      ).rows
    }),
  )
  app.use('/:db', (req, res, next) => (/^db_[\w-]+$/.test(req.params.db) ? api(req, res, next) : next()))
  app.use(/^\/(db_|console\/|databases|new)/, (_req, res) =>
    res.status(404).json({ error: 'Route not found.' }),
  )
  const errors: ErrorRequestHandler = (err, _req, res, _next) => {
    if (res.destroyed || res.headersSent) return res.destroy()
    if (err instanceof z.ZodError) return res.status(400).json({ error: err.issues[0].message })
    if (err instanceof Failure) return res.status(err.status).json({ error: err.message })
    if (err.code === '23505') return res.status(409).json({ error: 'This name is already in use.' })
    if (err.code === '23503') return res.status(400).json({ error: 'Unknown collection.' })
    if (err.status === 413) return res.status(413).json({ error: 'Request body too large.' })
    if (err.status === 400 || err.code?.startsWith('22'))
      return res.status(400).json({ error: 'Invalid JSON or value.' })
    console.error('Request failed', err.name, err.code, err.requestId)
    res.status(500).json({ error: 'Internal server error.' })
  }
  app.use(errors)
  return app
}
