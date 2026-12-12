import { createHash, randomBytes } from 'node:crypto'
import { z } from 'zod'
import type { SQL } from './storage.ts'

export class Failure extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}
export function check(ok: unknown, code: number, reason: string): asserts ok {
  if (!ok) throw new Failure(code, reason)
}
export const random = (bytes = 32) => randomBytes(bytes).toString('base64url')
export const hash = (value: string) => createHash('sha256').update(value).digest('hex')
export const name = z.string().trim().min(1).max(64)
export const details = z.object({ name, description: z.string().trim().max(512).default('') })
export const operations = ['read', 'create', 'update', 'delete'] as const
export type Operation = (typeof operations)[number]
export const collectionName = z
  .string()
  .regex(
    /^[A-Za-z][A-Za-z0-9_-]{0,62}$/,
    'Le nom doit commencer par une lettre et contenir uniquement des lettres, chiffres, tirets ou underscores.',
  )
  .refine(
    (s) =>
      ![
        'keys',
        'events',
        'describe',
        'activity',
        'settings',
        'collections',
        'export',
        'constructor',
        'prototype',
      ].includes(s),
    'Nom réservé.',
  )
export const newKey = z.object({
  name,
  scope: collectionName.nullish(),
  permissions: z.array(z.enum(operations)).min(1).max(4),
})
export type Principal = {
  id: string
  actor: string
  keyId?: string
  admin: boolean
  scope: string | null
  permissions: Operation[]
}
export function owner(id: string): Principal {
  return { id, actor: 'Console', admin: true, scope: null, permissions: [...operations] }
}
export async function authenticate(
  tx: SQL,
  id: string,
  secret?: string,
  browser?: string,
): Promise<Principal> {
  if (secret) {
    const [key] = (
      await tx.query('SELECT * FROM access_tokens WHERE database_id=$1 AND digest=$2', [id, hash(secret)])
    ).rows
    if (key)
      return {
        id,
        actor: key.name,
        keyId: key.id,
        admin: key.admin,
        scope: key.scope,
        permissions: key.permissions,
      }
  } else if (
    browser &&
    (await tx.query('SELECT id FROM databases WHERE id=$1 AND owner_hash=$2', [id, browser])).rows.length
  ) {
    return owner(id)
  }
  throw new Failure(401, 'Accès refusé. Vérifiez la base et la clé API.')
}
export function allow(user: Principal, op: Operation | 'admin', collection?: string) {
  check(
    user.admin ||
      (op !== 'admin' &&
        user.permissions.includes(op) &&
        (!collection || !user.scope || collection === user.scope)),
    403,
    'Permission insuffisante.',
  )
}
export async function audit(
  tx: SQL,
  user: Principal,
  action: string,
  collection?: string,
  doc?: { id: string; version: number },
  at?: Date,
) {
  await tx.query(
    `INSERT INTO audit_logs(database_id,actor,actor_id,action,collection,document_id,version,created_at)
    VALUES ($1,$2,$3,$4,$5,$6,$7,COALESCE($8,now()))`,
    [
      user.id,
      user.actor,
      user.keyId ?? null,
      action,
      collection ?? null,
      doc?.id ?? null,
      doc?.version ?? null,
      at ?? null,
    ],
  )
}
export async function issue(tx: SQL, user: Principal, options: z.infer<typeof newKey>, admin = false) {
  const secret = (admin ? 'sk_' : 'pk_') + random()
  const key = 'key_' + random(10)
  const { name, scope, permissions } = options
  await tx.query(
    `INSERT INTO access_tokens(id,database_id,name,prefix,digest,scope,permissions,admin)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [key, user.id, name, secret.slice(0, 10), hash(secret), scope ?? null, [...new Set(permissions)], admin],
  )
  await audit(tx, user, 'key.create')
  return { id: key, secret }
}
export async function provision(tx: SQL, options: z.infer<typeof details>, browser?: string, demo = false) {
  const id = 'db_' + random(9)
  const claim = browser ? null : random()
  await tx.query(
    'INSERT INTO databases(id,name,description,owner_hash,claim_hash,demo) VALUES ($1,$2,$3,$4,$5,$6)',
    [id, options.name, options.description, browser ?? null, claim && hash(claim), demo],
  )
  const user = owner(id)
  if (claim) user.actor = 'Agent'
  if (!demo) await audit(tx, user, 'database.create')
  if (!claim) return { id, name: options.name }
  const { secret } = await issue(tx, user, { name: 'Agent', permissions: [...operations] }, true)
  return { id, name: options.name, secret, claim }
}

export function documentBody(data: unknown) {
  check(data && typeof data === 'object' && !Array.isArray(data), 400, 'Un objet JSON est attendu.')
  for (const key of Object.keys(data)) {
    check(
      !['id', '_version', '_created_at', '_updated_at', '__proto__', 'constructor', 'prototype'].includes(
        key,
      ),
      400,
      `Champ réservé « ${key} ».`,
    )
  }
  const json = JSON.stringify(data)
  check(Buffer.byteLength(json) <= 64 * 1024, 413, 'Document supérieur à 64 Kio.')
  return json
}
export function present(row: any) {
  return {
    id: row.id,
    ...row.data,
    _version: row.version,
    _created_at: row.created_at,
    _updated_at: row.updated_at,
  }
}
export async function record(tx: SQL, user: Principal, action: string, doc: any) {
  await tx.query(
    `INSERT INTO document_versions(database_id,collection,document_id,version,data,deleted,actor,created_at)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [
      user.id,
      doc.collection,
      doc.id,
      doc.version,
      JSON.stringify(doc.data),
      doc.deleted,
      user.actor,
      doc.updated_at,
    ],
  )
  await audit(tx, user, action, doc.collection, doc, doc.updated_at)
}
export async function insert(tx: SQL, user: Principal, collection: string, body: unknown, at?: Date) {
  const json = documentBody(body)
  await tx.query('INSERT INTO collections(database_id,name) VALUES ($1,$2) ON CONFLICT DO NOTHING', [
    user.id,
    collection,
  ])
  const [doc] = (
    await tx.query(
      `INSERT INTO documents(database_id,collection,id,data,created_at,updated_at)
    VALUES ($1,$2,$3,$4,COALESCE($5,now()),COALESCE($5,now())) RETURNING *`,
      [user.id, collection, 'doc_' + random(10), json, at ?? null],
    )
  ).rows
  await record(tx, user, 'create', doc)
  return present(doc)
}
export async function mutate(
  tx: SQL,
  user: Principal,
  collection: string,
  id: string,
  action: 'delete' | 'update' | 'replace' | 'restore',
  body: any,
  match?: string,
  at?: Date,
) {
  const args = [user.id, collection, id]
  const [old] = (
    await tx.query(
      `SELECT * FROM documents WHERE database_id=$1 AND collection=$2 AND id=$3 FOR UPDATE`,
      args,
    )
  ).rows
  check(old && (!old.deleted || action === 'restore'), 404, 'Document introuvable.')
  if (match)
    check(
      match === String(old.version) || match === `"${old.version}"`,
      412,
      'Ce document a changé. Rechargez sa dernière version.',
    )
  let data = old.data
  if (action === 'restore') {
    const version = z.number().int().positive().parse(body?.version)
    const [snapshot] = (
      await tx.query(
        `SELECT data FROM document_versions WHERE database_id=$1 AND collection=$2
      AND document_id=$3 AND version=$4 AND NOT deleted`,
        [...args, version],
      )
    ).rows
    check(snapshot, 404, 'Version introuvable.')
    data = snapshot.data
  } else if (action === 'update' || action === 'replace') {
    documentBody(body)
    data = action === 'update' ? { ...old.data, ...body } : body
  }
  const [doc] = (
    await tx.query(
      `UPDATE documents SET data=$4,version=version+1,deleted=$5,updated_at=COALESCE($6,now())
    WHERE database_id=$1 AND collection=$2 AND id=$3 RETURNING *`,
      [...args, documentBody(data), action === 'delete', at ?? null],
    )
  ).rows
  await record(tx, user, action === 'replace' ? 'update' : action, doc)
  return action === 'delete' ? { id, deleted: true, _version: doc.version } : present(doc)
}
