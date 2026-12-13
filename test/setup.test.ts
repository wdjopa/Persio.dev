import test from 'node:test'
import assert from 'node:assert/strict'
import type Stripe from 'stripe'
import { provisionStripe } from '../deploy/stripe.ts'
import { billingEvents } from '../server/billing.ts'

test('Stripe bootstrap separates modes and reuses the catalog, portal and webhook', async () => {
  const env = { DOMAIN: 'persio.example', STRIPE_SECRET_KEY: 'rk_test_example' }
  let connections = 0
  const prices: any[] = [],
    portals: any[] = [],
    endpoints: any[] = []
  const connect = () => {
    connections++
    return {
      prices: {
        list: async ({ lookup_keys }: any) => ({
          data: prices.filter((p) => lookup_keys.includes(p.lookup_key)),
        }),
        create: async (data: any) => {
          const price = {
            ...data,
            id: 'price_' + prices.length,
            active: true,
            product: 'product_' + prices.length,
            recurring: { ...data.recurring, interval_count: 1, usage_type: 'licensed' },
          }
          prices.push(price)
          return price
        },
      },
      billingPortal: {
        configurations: {
          list: () => portals,
          create: async (params: any) => {
            const portal = { ...params, id: 'bpc_example' }
            portals.push(portal)
            return portal
          },
        },
      },
      webhookEndpoints: {
        list: () => endpoints,
        create: async (params: any) => {
          endpoints.push({ ...params, id: 'we_example', status: 'enabled' })
          return { id: 'we_example', secret: 'whsec_example' }
        },
      },
    } as unknown as Stripe
  }
  await assert.rejects(
    provisionStripe({ ...env, STRIPE_SECRET_KEY: 'rk_live_example' }, false, connect),
    /--live/,
  )
  await assert.rejects(provisionStripe(env, true, connect), /--live/)
  await assert.rejects(provisionStripe({ ...env, DOMAIN: 'localhost' }, false, connect), /hostname/)
  assert.equal(connections, 0)
  const secrets = new Map<string, string>()
  const vault = {
    load: async (id: string) => secrets.get(id),
    save: async (id: string, value: string) => {
      secrets.set(id, value)
    },
  }
  const settings = await provisionStripe(env, false, connect, vault)
  assert.equal(secrets.get('we_example'), 'whsec_example')
  assert.deepEqual(await provisionStripe(env, false, connect, vault), settings)
  assert.equal(portals[0].business_profile.privacy_policy_url, 'https://persio.example/privacy')
  assert.equal(portals[0].features.subscription_cancel.mode, 'at_period_end')
  assert.deepEqual(settings, await provisionStripe({ ...env, ...settings }, false, connect))
  assert.deepEqual(
    prices.map((p) => p.unit_amount),
    [500, 1900],
  )
  assert.equal(portals.length, 1)
  assert.equal(portals[0].features.subscription_update.products.length, 2)
  assert.equal(endpoints.length, 1)
  assert.equal(endpoints[0].url, 'https://persio.example/stripe/webhook')
  assert.deepEqual(endpoints[0].enabled_events, billingEvents)
  await assert.rejects(provisionStripe(env, false, connect), /signing secret/)
  prices[1].unit_amount = 2000
  await assert.rejects(provisionStripe({ ...env, ...settings }, false, connect), /price/)
})
