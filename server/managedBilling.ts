import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto'
import { configureBilling } from './billing.ts'
import { provisionStripe } from './stripeSetup.ts'
import type { Storage } from './storage.ts'

// A freshly created endpoint returns its signing secret exactly once. Bind it to this origin and ID.
export function endpointVault(store: Storage, origin: string, signingKey: string) {
  const key = Buffer.from(hkdfSync('sha256', signingKey, origin, 'persio-webhook-v1', 32))
  return {
    async save(id: string, secret: string) {
      const iv = randomBytes(12)
      const cipher = createCipheriv('aes-256-gcm', key, iv)
      cipher.setAAD(Buffer.from(id))
      const ciphertext = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()])
      const sealed = Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString('base64')
      await store.query(
        `INSERT INTO stripe_endpoints(origin,endpoint_id,sealed_secret) VALUES ($1,$2,$3)
        ON CONFLICT(origin) DO UPDATE SET endpoint_id=$2,sealed_secret=$3`,
        [origin, id, sealed],
      )
    },
    async load(id: string) {
      const [row] = (
        await store.query('SELECT sealed_secret FROM stripe_endpoints WHERE origin=$1 AND endpoint_id=$2', [
          origin,
          id,
        ])
      ).rows
      if (!row) return
      const data = Buffer.from(row.sealed_secret, 'base64')
      const cipher = createDecipheriv('aes-256-gcm', key, data.subarray(0, 12))
      cipher.setAAD(Buffer.from(id))
      cipher.setAuthTag(data.subarray(12, 28))
      return Buffer.concat([cipher.update(data.subarray(28)), cipher.final()]).toString('utf8')
    },
  }
}

export async function managedBilling(
  store: Storage,
  origin: string,
  signingKey: string,
  env: NodeJS.ProcessEnv,
  connect?: Parameters<typeof provisionStripe>[2],
) {
  if (!/^(sk|rk)_live_/.test(env.STRIPE_SECRET_KEY || ''))
    throw new Error('Expected a live Stripe key for the production resource.')
  if (env.STRIPE_WEBHOOK_SECRET && !env.STRIPE_WEBHOOK_SECRET.startsWith('whsec_'))
    throw new Error('The supplied signing secret must start with whsec_.')
  const settings = await provisionStripe(
    { ...env, DOMAIN: new URL(origin).hostname },
    true,
    connect,
    endpointVault(store, origin, signingKey),
  )
  return configureBilling({ ...env, ...settings })
}
