import { createHmac, randomInt, timingSafeEqual } from 'node:crypto'
import type { Request, Response, Express } from 'express'
import { rateLimit } from 'express-rate-limit'
import { z } from 'zod'
import nodemailer from 'nodemailer'
import { check, hash, random } from './model.ts'
import type { Storage } from './storage.ts'
import { example } from './demo.ts'
import type { Billing } from './billing.ts'
import { configureBilling } from './billing.ts'

const cookie = 'persio_session'
const legacyCookie = 'yourdb_session'
export type Hosted =
  | ({
      origin: string
      signingKey: string
      proxy?: boolean
      workspace?: boolean
    } & (
      | { preview: true; billing?: never }
      | { preview?: false; workspace: true; billing?: Billing }
      | {
          preview?: false
          workspace?: false
          send: (email: string, code: string, language: 'en' | 'fr') => Promise<void>
          billing?: Billing
        }
    ))
  | undefined

export function hostedConfig(env: NodeJS.ProcessEnv = process.env): Hosted {
  const { PUBLIC_URL, SESSION_SECRET, SMTP_URL, EMAIL_FROM } = env
  const preview = env.PERSIO_PREVIEW === '1'
  const workspace = env.PERSIO_AUTH === 'workspace'
  if (!preview && !workspace && !PUBLIC_URL && !SESSION_SECRET && !SMTP_URL && !env.STRIPE_SECRET_KEY)
    return undefined
  if (!PUBLIC_URL || new URL(PUBLIC_URL).origin !== PUBLIC_URL || !PUBLIC_URL.startsWith('https://'))
    throw new Error('PUBLIC_URL must be an HTTPS origin without a trailing slash.')
  if (workspace) {
    if (preview || SMTP_URL || EMAIL_FROM || !SESSION_SECRET || SESSION_SECRET.length < 32)
      throw new Error(
        'Workspace sign-in requires a dedicated session secret and no preview or SMTP settings.',
      )
    return {
      origin: PUBLIC_URL,
      signingKey: SESSION_SECRET,
      proxy: env.TRUST_PROXY === '1',
      workspace,
      billing: configureBilling(env),
    }
  }
  if (preview) {
    if (!SESSION_SECRET || SESSION_SECRET.length < 32)
      throw new Error('Preview mode requires a session secret of at least 32 characters.')
    if (SMTP_URL || EMAIL_FROM || Object.keys(env).some((key) => key.startsWith('STRIPE_') && env[key]))
      throw new Error('Preview mode cannot use email or Stripe credentials.')
    return { origin: PUBLIC_URL, signingKey: SESSION_SECRET, proxy: env.TRUST_PROXY === '1', preview }
  }
  if (!SESSION_SECRET || SESSION_SECRET.length < 32 || !SMTP_URL || !EMAIL_FROM)
    throw new Error('Hosted mode requires SESSION_SECRET (at least 32 characters), SMTP_URL and EMAIL_FROM.')
  const smtp = nodemailer.createTransport(SMTP_URL)
  return {
    origin: PUBLIC_URL,
    signingKey: SESSION_SECRET,
    proxy: env.TRUST_PROXY === '1',
    billing: configureBilling(env),
    async send(email, code, language = 'en') {
      await smtp.sendMail({
        from: EMAIL_FROM,
        to: email,
        subject: language === 'fr' ? 'Persio.dev · Code de connexion' : 'Persio.dev · Sign-in code',
        text:
          language === 'fr'
            ? `Votre code Persio.dev est ${code}. Il expire dans 10 minutes et ne fonctionne qu’une fois. Ne le partagez pas. Si vous n’avez pas demandé ce code, ignorez cet e-mail.`
            : `Your Persio.dev sign-in code is ${code}. It expires in 10 minutes and can be used once. Keep it private. If you did not request this code, you can ignore this email.`,
      })
    },
  }
}

function readCookie(req: Request, name: string) {
  const value = req.headers.cookie
    ?.split(';')
    .map((x) => x.trim())
    .find((x) => x.startsWith(name + '='))
    ?.slice(name.length + 1)
  if (value && /^[\w-]{43}$/.test(value)) return value
}
function sign(key: string, value: string) {
  return createHmac('sha256', key).update(value).digest('hex')
}
export async function browserOwner(store: Storage, req: Request, hosted: Hosted) {
  const session = readCookie(req, cookie)
  if (!session) return
  if (!hosted) return hash(session)
  const { rows } = await store.query(
    'SELECT account_id FROM console_sessions WHERE digest=$1 AND expires_at>now()',
    [sign(hosted.signingKey, session)],
  )
  const id = rows[0]?.account_id as string | undefined
  if (!id) return
  if (hosted.workspace) return /^(workspace_|preview_)/.test(id) ? id : undefined
  if (hosted.preview ? id.startsWith('preview_') : id.startsWith('usr_')) return id
}
export async function openSession(store: Storage, req: Request, res: Response, hosted: Hosted) {
  const existing = await browserOwner(store, req, hosted)
  if (existing) return existing
  check(!hosted, 401, 'Sign in to continue.')
  // The original console used a different cookie name. Keep the original database owner.
  const previous = readCookie(req, legacyCookie)
  const value = previous || random()
  if (previous) res.clearCookie(legacyCookie, { httpOnly: true, sameSite: 'strict' })
  else if (!req.body?.skipDemo) await store.transaction((tx) => example(tx, hash(value)))
  res.cookie(cookie, value, { httpOnly: true, sameSite: 'strict', maxAge: 365 * 86400000 })
  return hash(value)
}

export const limiter = (limit: number, minutes: number) =>
  rateLimit({
    limit,
    windowMs: minutes * 60000,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Too many requests. Try again later.' },
  })
export function accountRoutes(app: Express, store: Storage, hosted: NonNullable<Hosted>) {
  app.post('/console/logout', async (req, res) => {
    const value = readCookie(req, cookie)
    if (value)
      await store.query('DELETE FROM console_sessions WHERE digest=$1', [sign(hosted.signingKey, value)])
    res.clearCookie(cookie, { httpOnly: true, secure: true, sameSite: 'lax' })
    res.json({ ok: true })
  })
  if (hosted.preview || hosted.workspace) {
    // Existing key owners retain their account IDs, sessions, databases and claims on promotion.
    const path = hosted.workspace ? '/auth/workspace' : '/auth/preview'
    const prefix = hosted.workspace ? 'wk_' : 'pv_'
    app.post(path + '/new', limiter(10, 60), async (req, res) => {
      check(req.is('application/json'), 415, 'Use a JSON request.')
      const key = prefix + random()
      await store.query('INSERT INTO accounts(id,email) VALUES ($1,$2)', [
        (hosted.workspace ? 'workspace_' : 'preview_') + hash(key),
        random(9) + (hosted.workspace ? '@workspace.invalid' : '@preview.invalid'),
      ])
      res.status(201).json({ key })
    })
    app.post(path + '/login', limiter(20, 15), async (req, res) => {
      const key = req.body?.key
      check(
        typeof key === 'string' &&
          /^(pv|wk)_[a-zA-Z0-9_-]{43}$/.test(key) &&
          (hosted.workspace || key.startsWith('pv_')),
        401,
        'Invalid workspace key.',
      )
      const value = random()
      const { rows } = await store.query(
        `INSERT INTO console_sessions(digest,account_id,expires_at)
         SELECT $1,id,now()+interval '30 days' FROM accounts WHERE id=$2 RETURNING account_id`,
        [sign(hosted.signingKey, value), (key.startsWith('wk_') ? 'workspace_' : 'preview_') + hash(key)],
      )
      check(rows.length, 401, 'Invalid workspace key.')
      res.cookie(cookie, value, { httpOnly: true, secure: true, sameSite: 'lax', maxAge: 30 * 86400000 })
      res.json({ ok: true })
    })
    return
  }
  const emailField = z.string().trim().toLowerCase().max(254).email()
  app.post('/auth/code', limiter(6, 15), async (req, res) => {
    const email = emailField.parse(req.body?.email)
    check(!/@(workspace|preview)[.]invalid$/.test(email), 400, 'Enter a valid email address.')
    const code = String(randomInt(10000000, 100000000))
    const digest = sign(hosted.signingKey, email + ':' + code)
    const { rows } = await store.query(
      `INSERT INTO login_codes(email,digest) VALUES ($1,$2)
      ON CONFLICT(email) DO UPDATE SET digest=$2,attempts=0,issued_at=now()
      WHERE login_codes.issued_at < now()-interval '45 seconds' RETURNING email`,
      [email, digest],
    )
    check(rows.length, 429, 'Wait 45 seconds before requesting another code.')
    try {
      await hosted.send(email, code, req.body?.language === 'fr' ? 'fr' : 'en')
    } catch {
      await store.query('DELETE FROM login_codes WHERE email=$1 AND digest=$2', [email, digest])
      return res.status(503).json({ error: 'Unable to send the code. Please try again.' })
    }
    res.json({ sent: true })
  })
  app.post('/auth/verify', limiter(20, 15), async (req, res) => {
    const email = emailField.parse(req.body?.email)
    const code = z
      .string()
      .regex(/^\d{8}$/)
      .parse(req.body?.code)
    const value = random()
    const valid = await store.transaction(async (tx) => {
      const [row] = (
        await tx.query(
          `UPDATE login_codes SET attempts=attempts+1
        WHERE email=$1 AND attempts<5 AND issued_at>now()-interval '10 minutes' RETURNING digest`,
          [email],
        )
      ).rows
      if (
        !row ||
        !timingSafeEqual(Buffer.from(row.digest), Buffer.from(sign(hosted.signingKey, email + ':' + code)))
      )
        return false
      await tx.query('DELETE FROM login_codes WHERE email=$1', [email])
      const [account] = (
        await tx.query(
          `INSERT INTO accounts(id,email) VALUES ($1,$2)
        ON CONFLICT(email) DO UPDATE SET email=$2 RETURNING id`,
          ['usr_' + random(15), email],
        )
      ).rows
      await tx.query(
        "INSERT INTO console_sessions(digest,account_id,expires_at) VALUES ($1,$2,now()+interval '30 days')",
        [sign(hosted.signingKey, value), account.id],
      )
      return true
    })
    check(valid, 401, 'Incorrect or expired code.')
    res.cookie(cookie, value, { httpOnly: true, secure: true, sameSite: 'lax', maxAge: 30 * 86400000 })
    res.json({ ok: true })
  })
}
