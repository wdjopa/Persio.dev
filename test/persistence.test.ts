import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { connect } from '../server/storage.ts'
import { provision, insert, authenticate } from '../server/model.ts'
import { exportAll } from '../server/queries.ts'

test('Persistent database and API credentials survive a clean restart', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'persio-test-'))
  let db = await connect(undefined, directory)
  try {
    const { id, secret } = await db.transaction((tx) => provision(tx, { name: 'test', description: '' }))
    const owner = await authenticate(db, id, secret)
    const saved = await db.transaction((tx) => insert(tx, owner, 'tasks', { done: false }))
    await db.close()
    db = await connect(undefined, directory)
    const after = await authenticate(db, id, secret)
    const data = await exportAll(db, after)
    assert.deepEqual(data.tasks, [saved])
  } finally {
    await db.close()
    await rm(directory, { force: true, recursive: true })
  }
})
