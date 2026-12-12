import type { SQL } from './storage.ts'
import { check } from './model.ts'

export const plans = {
  free: { name: 'Free', price: 0, databases: 5, storage: 50, operations: 10_000 },
  personal: { name: 'Personal', price: 5, databases: 50, storage: 1024, operations: 100_000 },
  developer: { name: 'Developer', price: 19, databases: 500, storage: 5120, operations: 1_000_000 },
}
export const currency = 'usd'
export type Plan = keyof typeof plans
export const month = "date_trunc('month',now() AT TIME ZONE 'UTC')::date"
export async function accountUsage(tx: SQL, id: string) {
  const [user] = (
    await tx.query(
      `SELECT email,plan,subscription_status,cancel_at_period_end,customer_id IS NOT NULL AS customer,
    (SELECT count(*)::int FROM databases WHERE owner_hash=$1) AS databases,
    (SELECT COALESCE(sum(live_bytes),0)::float8 FROM databases WHERE owner_hash=$1) AS bytes,
    COALESCE((SELECT operations FROM api_usage WHERE owner=$1 AND month=${month}),0) AS operations
    FROM accounts WHERE id=$1`,
      [id],
    )
  ).rows
  check(user, 401, 'Session expired.')
  return user
}
export async function capacity(tx: SQL, id: string, alreadyLinked = false) {
  await tx.query('SELECT id FROM accounts WHERE id=$1 FOR UPDATE', [id])
  const user = await accountUsage(tx, id)
  const limits = plans[user.plan as Plan]
  check(
    user.databases < limits.databases + Number(alreadyLinked),
    409,
    'Database limit reached. Upgrade your plan to add more databases.',
  )
  check(user.bytes <= limits.storage * 1048576, 409, 'Insufficient storage to claim this database.')
}
export async function meter(tx: SQL, db: string, byKey: boolean, checkStorage: boolean) {
  if (!byKey && !checkStorage) return
  const [base] = (await tx.query('SELECT owner_hash FROM databases WHERE id=$1', [db])).rows
  const account = base.owner_hash
  const [row] = account
    ? (
        await tx.query('SELECT plan FROM accounts WHERE id=$1' + (checkStorage ? ' FOR UPDATE' : ''), [
          account,
        ])
      ).rows
    : []
  const limits = plans[(row?.plan ?? 'free') as Plan]
  if (byKey) {
    const { rows } = await tx.query(
      `INSERT INTO api_usage(owner,month,operations) VALUES ($1,${month},1)
      ON CONFLICT(owner,month) DO UPDATE SET operations=api_usage.operations+1
      WHERE api_usage.operations<$2 RETURNING operations`,
      [account ?? db, limits.operations],
    )
    check(rows.length, 429, 'Monthly API quota reached. Your data is still available in the console.')
  }
  if (checkStorage) {
    const [stats] = (
      await tx.query(
        account
          ? 'SELECT sum(live_bytes) AS size FROM databases WHERE owner_hash=$1'
          : 'SELECT live_bytes AS size FROM databases WHERE id=$1',
        [account ?? db],
      )
    ).rows
    check(Number(stats.size) <= (account ? limits.storage : 5) * 1048576, 413, 'Storage quota exceeded.')
  }
}
