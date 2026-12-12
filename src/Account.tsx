import { useState, useEffect, type FormEvent } from 'react'
import { ArrowRight, Database, LogOut } from 'lucide-react'
import { api, size, type Key } from './shared'

type Plan = { name: string; price: number; databases: number; storage: number; operations: number }
export type Account = {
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
export function SignIn({ claim }: { claim: boolean }) {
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
        await api('auth/code', 'POST', { email })
        setSent(true)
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
        <a className="brand" href="/">
          <img src="/mark.svg" alt="" />
          Persio.dev
        </a>
        <h1>{sent ? 'Vérifiez votre e-mail' : claim ? 'Retrouvez votre base' : 'Accédez à votre espace'}</h1>
        {sent ? (
          <>
            <p>
              Un code a été envoyé à <strong>{email}</strong>. Il reste valable 10 minutes.
            </p>
            <label>
              Code à 8 chiffres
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
                ? 'Connectez-vous pour vérifier les accès avant de rattacher les données de votre agent.'
                : 'Un code par e-mail suffit pour créer votre compte ou vous reconnecter.'}
            </p>
            <label>
              Adresse e-mail
              <input
                type="email"
                autoComplete="email"
                placeholder="vous@exemple.com"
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
          {busy ? 'Un instant…' : sent ? 'Se connecter' : 'Recevoir mon code'}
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
            Modifier l’adresse ou renvoyer le code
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
  if (!info) return <p>{error || 'Vérification du lien…'}</p>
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
            {info.id} · {info.documents} document(s)
          </p>
        </div>
      </div>
      <p>
        Cette base sera rattachée à <strong>{email || 'ce navigateur'}</strong>. Les données, l’historique et
        l’URL restent identiques. La clé administrateur de l’agent sera révoquée.
      </p>
      {!!info.keys.length && (
        <div className="stack">
          <h3>Quels accès souhaitez-vous conserver ?</h3>
          <p>
            Seules les clés cochées resteront actives. Conservez celle de votre agent pour lui permettre de
            continuer à travailler.
          </p>
          {info.keys.map((k) => (
            <label className="row" key={k.id}>
              <input type="checkbox" name="keep" value={k.id} />
              <span>
                {k.name} · {k.scope || 'toutes les collections'}
                <br />
                <small>{k.permissions.join(', ')}</small>
              </span>
            </label>
          ))}
        </div>
      )}
      <button className="btn primary" disabled={busy}>
        Rattacher la base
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
      const data = await api<{ url: string }>('console/' + path, 'POST', { plan: selected })
      if (path !== 'logout' && location.pathname === '/claim' && location.hash)
        sessionStorage.persioHandoff = String(Date.now() + 3600000) + '.' + location.hash.slice(1)
      location.assign(path === 'logout' ? '/' : data.url)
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
          aria-label="Se déconnecter"
          title="Se déconnecter"
          disabled={busy}
          onClick={() => redirect('logout')}
        >
          <LogOut />
        </button>
      </div>
      <div>
        <h3>Persio.dev {plan.name}</h3>
        <p>
          {account.databases} / {plan.databases} bases · {size(account.bytes).join(' ')} sur {plan.storage} Mo
        </p>
        <p>
          {account.operations.toLocaleString('fr')} / {plan.operations.toLocaleString('fr')} appels API ce
          mois
        </p>
        {account.cancel_at_period_end && <p>Résiliation prévue à la fin de la période.</p>}
        {status === 'past_due' && (
          <p className="error">Paiement en attente. Mettez votre moyen de paiement à jour.</p>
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
                  {p.databases} bases · {p.storage / 1024} Go · {p.operations.toLocaleString('fr')} appels par
                  mois
                </p>
              </div>
              <button className="btn primary" disabled={busy} onClick={() => redirect('checkout', k)}>
                {p.price} $ US / mois <ArrowRight />
              </button>
            </div>
          ))}
      {account.billing && account.customer && (
        <button className="btn" disabled={busy} onClick={() => redirect('portal')}>
          Gérer l’abonnement et les factures
        </button>
      )}
      <p>
        {account.billing
          ? 'Abonnement mensuel renouvelé automatiquement. Paiement et résiliation via Stripe.'
          : 'Les abonnements payants ne sont pas activés sur cette instance.'}
      </p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
