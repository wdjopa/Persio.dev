import express, { type Express, type Request } from 'express'
import Stripe from 'stripe'
import type { SQL, Storage } from './storage.ts'
import { check } from './model.ts'
import { accountUsage, currency, plans } from './plans.ts'

export const termsVersion = '2026-12-13'
type Paid = 'personal' | 'developer'
export const billingEvents: Stripe.WebhookEndpointCreateParams.EnabledEvent[] = [
  'checkout.session.completed',
  'customer.subscription.created',
  'customer.subscription.updated',
  'customer.subscription.deleted',
  'customer.subscription.paused',
  'customer.subscription.resumed',
  'invoice.paid',
  'invoice.payment_failed',
]
export type Billing = {
  stripe: Stripe
  portal?: string
  live?: boolean
  webhookSecret: string
  prices: Record<Paid, string>
}

export function configureBilling(env: NodeJS.ProcessEnv): Billing | undefined {
  const {
    STRIPE_SECRET_KEY: key,
    STRIPE_WEBHOOK_SECRET: webhookSecret,
    STRIPE_PRICE_PERSONAL: personal,
    STRIPE_PRICE_DEVELOPER: developer,
  } = env
  if (!key && !webhookSecret && !personal && !developer) return
  if (!key || !webhookSecret || !personal || !developer || personal === developer)
    throw new Error('Incomplete Stripe configuration.')
  return {
    stripe: new Stripe(key, { timeout: 10000, maxNetworkRetries: 1 }),
    portal: env.STRIPE_PORTAL_CONFIGURATION || undefined,
    live: key.includes('_live_'),
    webhookSecret,
    prices: { personal, developer },
  }
}

// Always read the current Stripe state. An older delivery must never undo a cancellation.
async function reconcile(tx: SQL, billing: Billing, customer: string) {
  const [user] = (await tx.query('SELECT id FROM accounts WHERE customer_id=$1 FOR UPDATE', [customer])).rows
  if (!user) return
  const { data } = await billing.stripe.subscriptions.list({ customer, limit: 100, status: 'all' })
  const paid = Object.keys(billing.prices) as Paid[]
  const eligible = data.find(
    (s) =>
      ['active', 'trialing'].includes(s.status) &&
      paid.some((p) => billing.prices[p] === s.items.data[0]?.price.id),
  )
  const sub = eligible ?? data[0]
  const plan = eligible ? paid.find((p) => billing.prices[p] === eligible.items.data[0].price.id) : 'free'
  await tx.query(
    `UPDATE accounts SET plan=$2,subscription_id=$3,subscription_status=$4,cancel_at_period_end=$5
    WHERE id=$1`,
    [user.id, plan, sub?.id ?? null, sub?.status ?? null, sub?.cancel_at_period_end ?? false],
  )
}

export function stripeWebhook(app: Express, store: Storage, billing: Billing) {
  app.post('/stripe/webhook', express.raw({ type: 'application/json', limit: '1mb' }), async (req, res) => {
    let event: Stripe.Event
    try {
      event = billing.stripe.webhooks.constructEvent(
        req.body,
        req.get('stripe-signature') || '',
        billing.webhookSecret,
      )
    } catch {
      return res.status(400).json({ error: 'Invalid Stripe signature.' })
    }
    if (event.livemode !== undefined && billing.live !== undefined && event.livemode !== billing.live)
      return res.status(400).json({ error: 'Incorrect Stripe mode.' })
    if (billingEvents.some((type) => type === event.type)) {
      const object = event.data.object as { customer?: string }
      if (typeof object.customer === 'string') {
        const customer = object.customer
        await store.transaction(async (tx) => {
          const { rows } = await tx.query(
            'INSERT INTO billing_events(event_id) VALUES ($1) ON CONFLICT DO NOTHING RETURNING event_id',
            [event.id],
          )
          if (rows.length) await reconcile(tx, billing, customer)
        })
      }
    }
    res.json({ received: true })
  })
}

export function billingRoutes(
  app: Express,
  store: Storage,
  origin: string,
  billing: Billing | undefined,
  identity: (req: Request) => Promise<string | undefined>,
  auth: 'workspace' | 'email' | 'preview' = 'email',
) {
  app.get('/console/account', async (req, res) => {
    const who = await identity(req)
    check(who, 401, 'A valid session is required.')
    res.json({ ...(await accountUsage(store, who)), billing: !!billing, plans, currency, auth, termsVersion })
  })
  if (!billing) return
  const { stripe, prices } = billing
  app.post('/console/checkout', async (req, res) => {
    const who = await identity(req)
    check(who, 401, 'A valid session is required.')
    const plan = req.body?.plan
    check(plan === 'personal' || plan === 'developer', 400, 'Unknown plan.')
    check(
      req.body?.business === true && req.body?.termsVersion === termsVersion,
      400,
      'Accept the current business terms before checkout.',
    )
    const sku = plan as Paid
    const url = await store.transaction(async (tx) => {
      const [account] = (await tx.query('SELECT * FROM accounts WHERE id=$1 FOR UPDATE', [who])).rows
      check(
        !account.subscription_id || ['canceled', 'incomplete_expired'].includes(account.subscription_status),
        409,
        'Use the billing portal to manage your subscription.',
      )
      if (account.checkout_id) {
        const previous = await stripe.checkout.sessions.retrieve(account.checkout_id)
        if (previous.status === 'open' && previous.url) {
          if (previous.metadata?.plan === sku && previous.metadata.terms_version === termsVersion)
            return previous.url
          await stripe.checkout.sessions.expire(previous.id)
        }
        check(
          previous.status !== 'complete' ||
            (previous.subscription && previous.subscription === account.subscription_id),
          409,
          'Payment synchronization is in progress.',
        )
      }
      const price = await stripe.prices.retrieve(prices[sku])
      check(
        price.active &&
          price.currency === currency &&
          price.unit_amount === plans[sku].price * 100 &&
          price.recurring?.interval === 'month' &&
          price.recurring.interval_count === 1,
        503,
        'The Stripe price does not match the displayed plan.',
      )
      const customer =
        account.customer_id ??
        (
          await stripe.customers.create(
            { ...(auth === 'email' ? { email: account.email } : {}), metadata: { account: who } },
            { idempotencyKey: 'customer-' + who },
          )
        ).id
      const checkout = await stripe.checkout.sessions.create(
        {
          mode: 'subscription',
          locale: req.body?.language === 'fr' ? 'fr' : 'en',
          customer,
          client_reference_id: who,
          metadata: { plan: sku, terms_version: termsVersion, business: 'true' },
          billing_address_collection: 'required',
          customer_update: { name: 'auto', address: 'auto' },
          custom_text: {
            submit: {
              message:
                'Business subscription. Renews monthly until canceled. [Terms](' +
                origin +
                '/terms) · [Privacy](' +
                origin +
                '/privacy) · [Refunds](' +
                origin +
                '/refunds)',
            },
          },
          subscription_data: { metadata: { account: who } },
          line_items: [{ price: prices[sku], quantity: 1 }],
          success_url: origin + '/app?billing=success',
          cancel_url: origin + '/app?billing=cancel',
        },
        { idempotencyKey: ['checkout', termsVersion, who, sku, account.checkout_id ?? 'initial'].join('-') },
      )
      check(checkout.url, 502, 'Checkout session unavailable.')
      await tx.query('UPDATE accounts SET customer_id=$2,checkout_id=$3 WHERE id=$1', [
        who,
        customer,
        checkout.id,
      ])
      await tx.query(
        'INSERT INTO checkout_acceptances(checkout_id,account_id,terms_version,plan) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING',
        [checkout.id, who, termsVersion, sku],
      )
      return checkout.url
    })
    res.json({ url })
  })
  app.post('/console/portal', async (req, res) => {
    const who = await identity(req)
    check(who, 401, 'A valid session is required.')
    const [account] = (await store.query('SELECT customer_id FROM accounts WHERE id=$1', [who])).rows
    check(account?.customer_id, 409, 'Stripe customer not found.')
    const { url } = await stripe.billingPortal.sessions.create({
      customer: account.customer_id,
      configuration: billing.portal,
      locale: req.body?.language === 'fr' ? 'fr' : 'en',
      return_url: origin + '/app?billing=return',
    })
    res.json({ url })
  })
  app.post('/console/sync', async (req, res) => {
    const who = await identity(req)
    check(who, 401, 'A valid session is required.')
    const [account] = (await store.query('SELECT customer_id FROM accounts WHERE id=$1', [who])).rows
    if (account?.customer_id) await store.transaction((tx) => reconcile(tx, billing, account.customer_id))
    res.json({ ok: true })
  })
}
