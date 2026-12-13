import { LanguageSwitch } from './LanguageSwitch'
import { home, t, monthlyPrice, documentCount, language } from './i18n'
import { useState, useEffect, type FormEvent } from 'react'
import { ArrowRight, Database, LogOut } from 'lucide-react'
import { api, Code, size, type Key } from './shared'

type Plan = { name: string; price: number; databases: number; storage: number; operations: number }
export type Account = {
  preview?: boolean
  email: string
  plan: string
  subscription_status: string | null
  cancel_at_period_end: boolean
  customer: boolean
  operations: number
  databases: number
  bytes: number
  billing: boolean
  plans: Record<string, Plan>
}
function PreviewAccess({ claim }: { claim: boolean }) {
  const [key, setKey] = useState('')
  const [existing, setExisting] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    try {
      if (!key && !existing) {
        setKey((await api<{ key: string }>('auth/preview/new', 'POST', {})).key)
      } else {
        await api('auth/preview/login', 'POST', { key: key || String(data.get('key')).trim() })
        window.location.reload()
      }
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <main className="accountPage">
      <form className="panel stack authCard" onSubmit={submit}>
        <div className="row spread">
          <a className="brand" href={home}>
            <img src="/mark.svg" alt="" />
            Persio.dev
          </a>
          <LanguageSwitch />
        </div>
        <h1>
          {key ? t('Save your workspace key') : claim ? t('Claim your database') : t('Preview workspace')}
        </h1>
        {key ? (
          <>
            <p>
              {t(
                'Save this key in your password manager. Anyone with the key can access your workspace. We cannot recover it.',
              )}
            </p>
            <Code text={key} />
            <label className="row">
              <input type="checkbox" required />
              {t('I saved my key')}
            </label>
          </>
        ) : existing ? (
          <label>
            {t('Workspace key')}
            <input
              name="key"
              type="password"
              autoComplete="current-password"
              placeholder="pv_…"
              required
              autoFocus
            />
          </label>
        ) : (
          <>
            <p>
              {t(
                'This preview is for test data. Create a free workspace with a private key or use your existing key.',
              )}
            </p>
            {claim && <p>{t('You can review the database and agent permissions before you confirm.')}</p>}
          </>
        )}
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <button className="btn primary" disabled={busy}>
          {busy ? t('Please wait…') : key || existing ? t('Open workspace') : t('Create preview workspace')}{' '}
          <ArrowRight />
        </button>
        {!key && (
          <button
            className="link"
            type="button"
            disabled={busy}
            onClick={() => {
              setError('')
              setExisting(!existing)
            }}
          >
            {existing ? t('Create preview workspace') : t('I already have a workspace key')}
          </button>
        )}
      </form>
    </main>
  )
}
export function SignIn({ claim, preview }: { claim: boolean; preview?: boolean }) {
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    try {
      if (sent) {
        await api('auth/verify', 'POST', { email, code: String(data.get('code')).trim() })
        window.location.reload()
      } else {
        await api('auth/code', 'POST', { email, language })
        setSent(true)
      }
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  if (preview) return <PreviewAccess claim={claim} />
  return (
    <main className="accountPage">
      <form className="panel stack authCard" onSubmit={submit}>
        <div className="row spread">
          <a className="brand" href={home}>
            <img src="/mark.svg" alt="" />
            Persio.dev
          </a>
          <LanguageSwitch />
        </div>
        <h1>
          {sent ? t('Check your email') : claim ? t('Claim your database') : t('Sign in to your workspace')}
        </h1>
        {sent ? (
          <>
            <p>
              {t('We sent a code to')} <strong>{email}</strong>
              {t('. It expires in 10 minutes.')}
            </p>
            <label>
              {t('8-digit code')}
              <input
                name="code"
                autoComplete="one-time-code"
                inputMode="numeric"
                pattern="[0-9]{8}"
                required
                autoFocus
              />
            </label>
          </>
        ) : (
          <>
            <p>
              {claim
                ? t('Sign in to review access before claiming your agent’s database.')
                : t('Use a one-time email code to sign in or create an account.')}
            </p>
            <label>
              {t('Email address')}
              <input
                type="email"
                autoComplete="email"
                placeholder={t('you@example.com')}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoFocus
              />
            </label>
          </>
        )}
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <button className="btn primary" disabled={busy}>
          {busy ? t('Please wait…') : sent ? t('Sign in') : t('Send me a code')}
          <ArrowRight />
        </button>
        {sent && (
          <button
            className="link"
            type="button"
            onClick={() => {
              setSent(false)
              setError('')
            }}
          >
            {t('Change email or resend code')}
          </button>
        )}
      </form>
    </main>
  )
}
export function Claim({
  token,
  submit,
  busy,
  email,
}: {
  token: string
  submit: (v: string[]) => void
  busy: boolean
  email?: string
}) {
  const [info, setInfo] = useState<{ name: string; documents: number; id: string; keys: Key[] }>()
  const [error, setError] = useState('')
  useEffect(() => {
    api<NonNullable<typeof info>>('console/preview', 'POST', { token })
      .then(setInfo)
      .catch((e) => setError(e.message))
  }, [token])
  if (!info) return <p>{error || t('Checking your claim link…')}</p>
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault()
        submit(new FormData(e.currentTarget).getAll('keep').map(String))
      }}
    >
      <div className="row">
        <Database />
        <div>
          <h3>{info.name}</h3>
          <p>
            {info.id} · {documentCount(info.documents)}
          </p>
        </div>
      </div>
      <p>
        {t('This database will be linked to')} <strong>{email || t('this browser')}</strong>
        {t('. Your data, history and URL will stay the same. The agent’s admin key will be revoked.')}
      </p>
      {!!info.keys.length && (
        <div className="stack">
          <h3>{t('Which keys should stay active?')}</h3>
          <p>{t('Only selected keys will stay active. Select your agent’s key to keep it connected.')}</p>
          {info.keys.map((k) => (
            <label className="row" key={k.id}>
              <input type="checkbox" name="keep" value={k.id} />
              <span>
                {k.name} · {k.scope || t('all collections')}
                <br />
                <small>{k.permissions.join(', ')}</small>
              </span>
            </label>
          ))}
        </div>
      )}
      <button className="btn primary" disabled={busy}>
        {t('Claim database')}
      </button>
    </form>
  )
}
export function AccountPanel({ account }: { account: Account }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const plan = account.plans[account.plan]
  const status = account.subscription_status
  const subscribed = status && !['canceled', 'incomplete_expired'].includes(status)
  async function redirect(path: string, selected?: string) {
    setBusy(true)
    setError('')
    try {
      const data = await api<{ url: string }>('console/' + path, 'POST', { plan: selected, language })
      if (path !== 'logout' && location.pathname === '/claim' && location.hash)
        sessionStorage.persioHandoff = String(Date.now() + 3600000) + '.' + location.hash.slice(1)
      location.assign(path === 'logout' ? home : data.url)
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }
  return (
    <div className="stack">
      <div className="row spread">
        <strong>{account.email}</strong>
        <button
          className="icon"
          aria-label={t('Sign out')}
          title={t('Sign out')}
          disabled={busy}
          onClick={() => redirect('logout')}
        >
          <LogOut />
        </button>
      </div>
      <div>
        <h3>Persio.dev {plan.name}</h3>
        <p>
          {account.databases} / {plan.databases} {t('databases ·')} {size(account.bytes).join(' ')} {t('of')}{' '}
          {plan.storage} {t('MiB')}
        </p>
        <p>
          {account.operations.toLocaleString(language)} / {plan.operations.toLocaleString(language)}{' '}
          {t('API calls this month')}
        </p>
        {account.cancel_at_period_end && (
          <p>{t('Your subscription will end at the end of the billing period.')}</p>
        )}
        {status === 'past_due' && (
          <p className="error">{t('Payment is overdue. Update your payment method.')}</p>
        )}
      </div>
      {account.billing &&
        !subscribed &&
        Object.entries(account.plans)
          .filter(([, p]) => p.price)
          .map(([k, p]) => (
            <div className="planRow" key={k}>
              <div>
                <strong>{p.name}</strong>
                <p>
                  {p.databases} {t('databases ·')} {p.storage / 1024} {t('GiB ·')}{' '}
                  {p.operations.toLocaleString(language)} {t('calls per month')}
                </p>
              </div>
              <button className="btn primary" disabled={busy} onClick={() => redirect('checkout', k)}>
                {monthlyPrice(p.price)} <ArrowRight />
              </button>
            </div>
          ))}
      {account.billing && account.customer && (
        <button className="btn" disabled={busy} onClick={() => redirect('portal')}>
          {t('Manage subscription and invoices')}
        </button>
      )}
      <p>
        {account.billing
          ? t('Subscriptions renew monthly. Manage payments and cancellation through Stripe.')
          : t('Paid subscriptions are disabled on this instance.')}
      </p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
