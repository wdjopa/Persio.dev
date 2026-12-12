import { readFileSync, writeFileSync, renameSync, lstatSync } from 'node:fs'
import { parseEnv } from 'node:util'
import { pathToFileURL } from 'node:url'
import Stripe from 'stripe'
import { billingEvents } from '../server/billing.ts'
import { currency, plans } from '../server/plans.ts'

function requireSetting(valid: unknown, message: string): asserts valid {
  if (!valid) throw new Error(message)
}

export async function provisionStripe(
  env: NodeJS.Dict<string>,
  live: boolean,
  connect = (key: string) => new Stripe(key, { maxNetworkRetries: 2, timeout: 15000 }),
) {
  const key = env.STRIPE_SECRET_KEY
  requireSetting(key && /^(sk|rk)_(live|test)_/.test(key), 'Set a Stripe secret key in .env.')
  requireSetting(
    key.includes('_live_') === live,
    'Test keys require the default mode. Live keys require --live.',
  )
  requireSetting(env.DOMAIN && /^[a-z\d.-]+\.[a-z]{2,}$/.test(env.DOMAIN), 'Set DOMAIN to a public hostname.')
  const origin = 'https://' + env.DOMAIN
  const url = origin + '/stripe/webhook'
  const stripe = connect(key)
  const metadata = { app: 'persio', origin }
  const products: { product: string; prices: string[] }[] = []
  const output: Record<string, string> = {}
  for (const plan of ['personal', 'developer'] as const) {
    const lookup_key = 'persio_' + plan + '_usd_monthly'
    const unit_amount = plans[plan].price * 100
    const [existing] = (await stripe.prices.list({ lookup_keys: [lookup_key] })).data
    const price =
      existing ??
      (await stripe.prices.create(
        {
          currency,
          unit_amount,
          lookup_key,
          recurring: { interval: 'month' },
          product_data: { name: 'Persio.dev ' + plans[plan].name, metadata: { app: 'persio', plan } },
          metadata: { app: 'persio', plan },
        },
        { idempotencyKey: lookup_key },
      ))
    requireSetting(
      price.active &&
        price.unit_amount === unit_amount &&
        price.currency === currency &&
        price.recurring?.interval === 'month' &&
        price.recurring.interval_count === 1 &&
        price.recurring.usage_type === 'licensed' &&
        price.metadata.app === 'persio' &&
        typeof price.product === 'string',
      'Unexpected existing price for ' + plan,
    )
    products.push({ product: price.product, prices: [price.id] })
    output['STRIPE_PRICE_' + plan.toUpperCase()] = price.id
  }
  const catalog = products.map((p) => p.prices[0]).join('-')
  for await (const portal of stripe.billingPortal.configurations.list({ active: true, limit: 100 })) {
    if (
      portal.metadata?.app === 'persio' &&
      portal.metadata.origin === origin &&
      portal.metadata.catalog === catalog
    ) {
      output.STRIPE_PORTAL_CONFIGURATION = portal.id
      break
    }
  }
  if (!output.STRIPE_PORTAL_CONFIGURATION) {
    const portal = await stripe.billingPortal.configurations.create(
      {
        name: 'Persio.dev subscriptions',
        default_return_url: origin + '/app?billing=return',
        metadata: { ...metadata, catalog },
        features: {
          invoice_history: { enabled: true },
          payment_method_update: { enabled: true },
          subscription_cancel: { enabled: true, mode: 'at_period_end' },
          subscription_update: {
            enabled: true,
            default_allowed_updates: ['price'],
            products,
            proration_behavior: 'create_prorations',
          },
        },
      },
      { idempotencyKey: 'persio-portal-' + origin + '-' + catalog },
    )
    output.STRIPE_PORTAL_CONFIGURATION = portal.id
  }
  for await (const endpoint of stripe.webhookEndpoints.list({ limit: 100 })) {
    if (endpoint.url !== url) continue
    requireSetting(
      endpoint.status === 'enabled' &&
        billingEvents.every(
          (name) => endpoint.enabled_events.includes(name) || endpoint.enabled_events.includes('*'),
        ),
      'Check enabled events on the existing Stripe webhook.',
    )
    requireSetting(
      env.STRIPE_WEBHOOK_SECRET,
      'Copy the existing webhook signing secret from Stripe into .env before retrying.',
    )
    output.STRIPE_WEBHOOK_SECRET = env.STRIPE_WEBHOOK_SECRET
    break
  }
  if (!output.STRIPE_WEBHOOK_SECRET) {
    const hook = await stripe.webhookEndpoints.create(
      { enabled_events: billingEvents, url, metadata },
      { idempotencyKey: 'persio-webhook-' + origin },
    )
    requireSetting(hook.secret, 'Retrieve the webhook signing secret in Stripe.')
    output.STRIPE_WEBHOOK_SECRET = hook.secret
  }
  return output
}

async function setup() {
  requireSetting(lstatSync('.env').isFile(), 'Use a local .env file.')
  const original = readFileSync('.env', 'utf8')
  const env = parseEnv(original)
  const live = process.argv.includes('--live')
  const settings = await provisionStripe(env, live)
  let updated = original.trimEnd() + '\n'
  for (const [name, value] of Object.entries(settings)) {
    const line = new RegExp('^\\s*(?:export[ \\t]+)?' + name + '[ \\t]*=.*$', 'gm')
    updated = updated.replace(line, '').trimEnd() + '\n' + name + '=' + value + '\n'
  }
  requireSetting(original === readFileSync('.env', 'utf8'), '.env changed during setup. Run again.')
  const temp = '.env.stripe-' + process.pid
  writeFileSync(temp, updated, { mode: 0o600, flag: 'wx' })
  renameSync(temp, '.env')
  console.log(
    'Stripe ' + (live ? 'live' : 'test') + ' settings saved in .env. Recreate the app container to apply.',
  )
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  setup().catch((error) => {
    if (error instanceof Stripe.errors.StripeError)
      console.error('Stripe setup failed', error.type, error.code, error.requestId)
    else console.error(error.code || error.message)
    process.exitCode = 1
  })
