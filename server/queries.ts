import type { SQL } from './storage.ts'
import type { Principal } from './model.ts'
import { present } from './model.ts'

export async function describe(tx: SQL, user: Principal) {
  const [base] = (
    await tx.query('SELECT id,name,description,demo,created_at FROM databases WHERE id=$1', [user.id])
  ).rows
  const args = [user.id, user.scope]
  const { rows } = await tx.query(
    `
    SELECT c.name, count(d.id)::int AS count, COALESCE(sum(octet_length(d.data::text)),0)::float8 AS bytes,
      COALESCE(max(d.updated_at),c.created_at) AS updated_at
    FROM collections c LEFT JOIN documents d ON c.database_id=d.database_id AND c.name=d.collection AND NOT d.deleted
    WHERE c.database_id=$1 AND ($2::text IS NULL OR c.name=$2)
    GROUP BY c.name,c.created_at ORDER BY c.created_at,c.name`,
    args,
  )
  const types = await tx.query(
    `
    SELECT collection, entry.key, string_agg(DISTINCT jsonb_typeof(entry.value),'|' ORDER BY jsonb_typeof(entry.value)) AS type
    FROM documents CROSS JOIN LATERAL jsonb_each(data) entry
    WHERE database_id=$1 AND NOT deleted AND ($2::text IS NULL OR collection=$2)
    GROUP BY collection,entry.key ORDER BY entry.key`,
    args,
  )
  const collections = Object.fromEntries(
    rows.map(({ name, ...stats }) => [name, { ...stats, fields: Object.create(null) }]),
  )
  for (const field of types.rows) collections[field.collection].fields[field.key] = field.type
  const { rows: series } = await tx.query(
    `
    SELECT floor(extract(epoch FROM (now()-created_at))/3600)::int AS hour, count(*)::int AS writes
    FROM audit_logs WHERE database_id=$1 AND ($2::text IS NULL OR collection=$2)
    AND document_id IS NOT NULL AND created_at > now()-interval '24 hours' GROUP BY 1`,
    args,
  )
  const writes = Array(24).fill(0)
  for (const row of series) writes[23 - row.hour] = row.writes
  return { ...base, collections, writes }
}

// A transaction-scoped cursor keeps a consistent snapshot while the HTTP client
// receives bounded batches, including collections with no active documents.
export async function* exportJSON(tx: SQL, user: Principal) {
  await tx.query(
    `DECLARE persio_export NO SCROLL CURSOR FOR
     SELECT c.name, d.id, d.data, d.created_at, d.updated_at, d.version FROM collections c
     LEFT JOIN documents d ON c.database_id=d.database_id AND c.name=d.collection AND NOT d.deleted
     WHERE c.database_id=$1 AND ($2::text IS NULL OR c.name=$2)
     ORDER BY c.name,d.created_at,d.id`,
    [user.id, user.scope],
  )
  let collection: string | undefined
  let hasDocument = false
  yield '{'
  for (;;) {
    const { rows } = await tx.query('FETCH FORWARD 64 FROM persio_export')
    if (!rows.length) break
    const chunks: string[] = []
    for (const row of rows) {
      if (row.name !== collection) {
        if (collection !== undefined) chunks.push('],')
        collection = row.name
        chunks.push(JSON.stringify(collection), ':[')
        hasDocument = false
      }
      if (row.id) {
        if (hasDocument) chunks.push(',')
        chunks.push(JSON.stringify(present(row)))
        hasDocument = true
      }
    }
    yield chunks.join('')
  }
  yield collection === undefined ? '}' : ']}'
}
