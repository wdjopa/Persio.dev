import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import pg from 'pg'

export interface SQL {
  query(sql: string, args?: any[]): Promise<{ rows: any[] }>
}
export interface Storage extends SQL {
  transaction<T>(work: (tx: SQL) => Promise<T>): Promise<T>
  close(): Promise<void>
}

export async function connect(url?: string, directory = 'memory://'): Promise<Storage> {
  const schema = await readFile(new URL('./schema.sql', import.meta.url), 'utf8')
  if (!url) {
    const db = new PGlite(directory)
    await db.exec(schema)
    return db
  }
  const pool = new pg.Pool({ connectionString: url })
  await pool.query(schema)
  return {
    query: (sql, args) => pool.query(sql, args),
    async transaction(work) {
      const client = await pool.connect()
      try {
        await client.query('BEGIN')
        const result = await work(client)
        await client.query('COMMIT')
        return result
      } catch (error) {
        await client.query('ROLLBACK')
        throw error
      } finally {
        client.release()
      }
    },
    close: () => pool.end(),
  }
}
