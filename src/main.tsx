import { useState, useEffect, type FormEvent } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowUpRight,
  BookOpen,
  Check,
  ChevronRight,
  ChevronsUpDown,
  Database,
  Download,
  FolderClosed,
  HardDrive,
  Menu,
  Moon,
  PanelLeft,
  Plus,
  Search,
  Sun,
  X,
  ChevronLeft,
  Monitor,
  CircleHelp,
} from 'lucide-react'
import '@fontsource-variable/geist'
import '@fontsource-variable/geist-mono'
import './style.css'
import {
  api,
  type Base,
  type Details,
  type Log,
  type Overlay,
  type DocumentRow,
  type Section,
  type Key,
  sections,
  Code,
  Feed,
  Modal,
  date,
  CopyButton,
} from './shared'
import { AccountPanel, Claim, SignIn, type Account } from './Account'
import { Overview } from './Overview'
import { Connect, NewKey, Keys } from './Connect'
import { Editor, History, Explorer } from './Explorer'

const billing = new URLSearchParams(location.search).get('billing')
// Keep the fragment private during a Stripe redirect. Always ask the owner to confirm again.
if (billing && sessionStorage.persioHandoff) {
  const [expires, token] = sessionStorage.persioHandoff.split('.')
  if (Number(expires) > Date.now() && /^[\w-]{43}$/.test(token))
    window.history.replaceState(null, '', '/claim#' + token)
}
sessionStorage.removeItem('persioHandoff')
const claim = location.pathname === '/claim' ? location.hash.slice(1) : ''
async function session(skipDemo = false) {
  const response = await fetch('/console/session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ skipDemo }),
  })
  const data = await response.json()
  if (!response.ok) throw Object.assign(new Error(data.error), { status: response.status })
  return Object.assign(data as Base[], { hosted: response.headers.get('X-Persio-Mode') === 'hosted' })
}
const titles = {
  account: 'Compte et abonnement',
  database: 'Nouvelle base de données',
  collection: 'Nouvelle collection',
  connect: 'Connecter votre base',
  key: 'Nouvelle clé API',
  docs: 'Documentation',
  search: 'Recherche rapide',
  claim: 'Récupérer la base',
  editor: 'Document',
  history: 'Historique des versions',
  revoke: 'Révoquer la clé',
  delete: 'Supprimer le document',
  secret: 'Clé API créée',
}

function App() {
  const [bases, setBases] = useState<Base[]>([])
  const [id, setId] = useState('')
  const [db, setDb] = useState<Details>()
  const [page, setPage] = useState<Section>('overview')
  const [collection, setCollection] = useState('')
  const [logs, setLogs] = useState<Log[]>([])
  const [logPage, setLogPage] = useState(0)
  const [keys, setKeys] = useState<Key[]>([])
  const [modal, setModal] = useState<Overlay>(claim ? 'claim' : null)
  const [menu, setMenu] = useState(false)
  const [mobile, setMobile] = useState(false)
  const [collapsed, setCollapsed] = useState(false)
  const [dark, setDark] = useState(localStorage.theme === 'dark')
  const [online, setOnline] = useState(false)
  const [search, setSearch] = useState('')
  const [error, setError] = useState('')
  const [failure, setFailure] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [tick, refresh] = useState(0)
  const [secret, setSecret] = useState('')
  const [keyToRevoke, setKeyToRevoke] = useState<Key>()
  const [doc, setDoc] = useState<DocumentRow>()
  const [path, setPath] = useState('')
  const [ready, setReady] = useState(false)
  const [login, setLogin] = useState(false)
  const [account, setAccount] = useState<Account>()
  async function refreshAccount(sync = false) {
    if (sync) await api('console/sync', 'POST')
    setAccount(await api<Account>('console/account'))
  }
  useEffect(() => {
    if (modal === 'account' && account) void refreshAccount().catch((e) => setError(e.message))
  }, [modal])

  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    localStorage.theme = dark ? 'dark' : 'light'
  }, [dark])
  useEffect(() => {
    session(!!claim)
      .then(async (list) => {
        if (list.hosted) {
          if (billing === 'success' || billing === 'return') {
            try {
              await refreshAccount(true)
            } catch {
              await refreshAccount()
              setError('Synchronisation en attente. Rouvrez ce panneau dans quelques instants.')
            }
          } else await refreshAccount()
          if (billing && !claim) {
            setModal('account')
            window.history.replaceState(null, '', '/app')
          }
        }
        setBases(list)
        setId((list.find((b) => b.id === localStorage.lastDB) ?? list[0])?.id || '')
        setReady(true)
      })
      .catch((e) => (e.status === 401 ? setLogin(true) : setFailure(e.message)))
  }, [])
  useEffect(() => {
    if (!id) return
    const events = new EventSource('/' + id + '/events')
    let reconnecting = false
    events.onopen = () => {
      setOnline(true)
      if (reconnecting) refresh((t) => t + 1)
      reconnecting = true
    }
    events.onerror = () => setOnline(false)
    events.onmessage = () => refresh((t) => t + 1)
    const timer = setInterval(() => refresh((t) => t + 1), 60000)
    return () => {
      events.close()
      clearInterval(timer)
    }
  }, [id])
  useEffect(() => {
    if (!id) return
    let stale = false
    Promise.all([
      api<Details>(id + '/describe'),
      api<Log[]>(id + '/activity?limit=21&offset=' + logPage * 20),
      api<Key[]>(id + '/keys'),
    ])
      .then(([details, activity, access]) => {
        if (stale) return
        setDb(details)
        setLogs(activity)
        setKeys(access)
        setFailure('')
        document.title = details.name + ' · Persio.dev'
      })
      .catch((e) => {
        if (!stale) {
          if (e.status === 401 && account) setLogin(true)
          else setFailure(e.message)
        }
      })
    return () => {
      stale = true
    }
  }, [id, tick, logPage])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k' && !modal && db) {
        e.preventDefault()
        show('search')
      }
      if (e.key === 'Escape') {
        setMenu(false)
        setMobile(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [modal, db])
  useEffect(() => {
    if (!notice) return
    const t = setTimeout(() => setNotice(''), 2800)
    return () => clearTimeout(t)
  }, [notice])
  function show(next: Overlay) {
    setError('')
    setMenu(false)
    setMobile(false)
    setModal(next)
    setSearch('')
    if (next !== 'secret') setSecret('')
  }
  function go(next: Section, c = '') {
    show(null)
    setPage(next)
    setCollection(c)
    setLogPage(0)
    window.scrollTo(0, 0)
  }
  function switchBase(base: Base) {
    if (base.id !== id) {
      setDb(undefined)
      setOnline(false)
    }
    setId(base.id)
    localStorage.lastDB = base.id
    go('overview')
  }
  function openLog(log: Log) {
    if (!log.document_id) return go('explorer', log.collection)
    setPath(id + '/' + log.collection + '/' + log.document_id)
    show('history')
  }
  async function run(task: () => Promise<void>, message = '') {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await task()
      refresh((t) => t + 1)
      setNotice(message)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  function createBase(body: unknown, transfer = false) {
    void run(
      async () => {
        const base = await api<Base>('console/' + (transfer ? 'claim' : 'databases'), 'POST', body)
        setBases((list) => [...list, base])
        switchBase(base)
        if (claim) window.history.replaceState(null, '', '/app')
      },
      transfer ? 'Base récupérée' : 'Base créée',
    )
  }
  const names = db ? Object.keys(db.collections) : []
  const active = collection || names[0] || ''
  const matches = (s: string) => s.toLowerCase().includes(search.toLowerCase())
  const close = () => {
    if (busy) return
    if (modal === 'account' && location.pathname === '/claim' && claim) return show('claim')
    if (modal === 'claim') window.history.replaceState(null, '', '/app')
    show(null)
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const body = Object.fromEntries(new FormData(e.currentTarget))
    if (modal === 'database') return createBase(body)
    if (modal === 'collection')
      return run(async () => {
        await api(id + '/collections', 'POST', body)
        go('explorer', String(body.name))
      }, 'Collection créée')
    void run(async () => {
      await api(id + '/settings', 'PATCH', body)
      setBases(await session())
    }, 'Paramètres enregistrés')
  }
  const modalContent = modal && (
    <Modal
      key={modal}
      title={modal === 'editor' ? (doc ? 'Modifier le document' : 'Ajouter un document') : titles[modal]}
      close={close}
      wide={['editor', 'history', 'docs', 'connect'].includes(modal)}
    >
      {modal === 'account' && account && <AccountPanel account={account} />}
      {modal === 'claim' && (
        <Claim
          token={claim}
          submit={(keep) => createBase({ token: claim, keep }, true)}
          busy={busy || !ready}
          email={account?.email}
        />
      )}
      {(modal === 'database' || modal === 'collection') && (
        <form className="stack" onSubmit={submit}>
          <label>
            Nom de la {modal === 'database' ? 'base' : 'collection'}
            <input
              name="name"
              required
              maxLength={modal === 'database' ? 64 : 63}
              autoFocus
              placeholder={modal === 'database' ? 'Mon projet' : 'recipes'}
            />
          </label>
          {modal === 'database' ? (
            <>
              <label>
                Description (facultative)
                <textarea name="description" maxLength={512} />
              </label>
              <p>
                {account
                  ? 'Compte propriétaire · ' + account.email
                  : 'L’accès à la console est lié aux cookies de ce navigateur.'}
              </p>
            </>
          ) : (
            <p>
              Commencez par une lettre. Utilisez des lettres sans accent, des chiffres, des tirets ou des
              underscores.
            </p>
          )}
          <button className="btn primary" disabled={busy}>
            Créer la {modal === 'database' ? 'base' : 'collection'}
          </button>
        </form>
      )}
      {db && (
        <>
          {modal === 'search' && (
            <div className="stack">
              <input
                type="search"
                autoFocus
                placeholder="Base, collection ou page…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <div className="results">
                {bases
                  .filter((b) => matches(b.name))
                  .map((b) => (
                    <button key={b.id} onClick={() => switchBase(b)}>
                      <Database />
                      {b.name}
                    </button>
                  ))}
                {names.filter(matches).map((n) => (
                  <button key={n} onClick={() => go('explorer', n)}>
                    <FolderClosed />
                    {n}
                  </button>
                ))}
                {Object.entries(sections)
                  .filter(([, [title]]) => matches(title))
                  .map(([s, [title, Icon]]) => (
                    <button key={s} onClick={() => go(s as Section)}>
                      <Icon />
                      {title}
                    </button>
                  ))}
                <p className="nothing">Aucun résultat</p>
              </div>
            </div>
          )}
          {(modal === 'docs' || modal === 'connect') && (
            <Connect hosted={!!account} db={db} create={() => show('key')} docs={modal === 'docs'} />
          )}
          {modal === 'key' && (
            <NewKey
              db={db}
              busy={busy}
              submit={(v) =>
                run(async () => {
                  const result = await api<{ secret: string }>(id + '/keys', 'POST', v)
                  setSecret(result.secret)
                  show('secret')
                })
              }
            />
          )}
          {modal === 'secret' && (
            <div className="stack">
              <p>Copiez cette clé maintenant. Elle ne sera plus affichée à la fermeture de cette fenêtre.</p>
              <Code text={secret} />
              <button className="btn primary" onClick={() => go('keys')}>
                Terminer
              </button>
            </div>
          )}
          {modal === 'revoke' && (
            <div className="stack">
              <p>La clé « {keyToRevoke?.name} » perdra immédiatement tout accès à cette base.</p>
              <button
                className="btn destructive"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await api(id + '/keys/' + keyToRevoke!.id, 'DELETE')
                    show(null)
                  }, 'Clé révoquée')
                }
              >
                Révoquer
              </button>
            </div>
          )}
          {modal === 'editor' && (
            <Editor
              doc={doc}
              busy={busy}
              history={() => show('history')}
              remove={() => show('delete')}
              save={(body) =>
                run(async () => {
                  await api(path, doc ? 'PUT' : 'POST', body, doc?._version)
                  show(null)
                }, 'Document enregistré')
              }
            />
          )}
          {modal === 'delete' && (
            <div className="stack">
              <p>
                Le document {doc?.id} disparaîtra de cette collection. Vous pourrez le restaurer depuis
                l’activité.
              </p>
              <button
                className="btn destructive"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await api(path, 'DELETE', undefined, doc?._version)
                    show(null)
                  }, 'Document supprimé')
                }
              >
                Confirmer la suppression
              </button>
            </div>
          )}
          {modal === 'history' && (
            <History
              path={path}
              restore={(version, current) =>
                run(async () => {
                  await api(path + '/restore', 'POST', { version }, current)
                  show(null)
                }, 'Version restaurée')
              }
            />
          )}
        </>
      )}
      {modal === 'claim' && error && account && (
        <button className="link" onClick={() => show('account')}>
          Voir les offres
        </button>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </Modal>
  )
  if (login) return <SignIn claim={!!claim} />
  if (ready && !id && !failure)
    return (
      <main className="accountPage">
        <div className="panel stack authCard">
          <a className="brand" href="/">
            <img src="/mark.svg" alt="" />
            Persio.dev
          </a>
          <h1>Votre espace est prêt</h1>
          <p>Créez une base ou ouvrez le lien privé fourni par votre agent pour retrouver ses données.</p>
          <button className="btn primary" onClick={() => show('database')}>
            <Plus />
            Nouvelle base
          </button>
          <a className="btn" href="/docs">
            Guide pour les agents
          </a>
          {account && (
            <button className="link" onClick={() => show('account')}>
              Compte et abonnement
            </button>
          )}
          {modalContent}
        </div>
      </main>
    )
  if (!db)
    return (
      <div className="splash">
        <img src="/mark.svg" alt="Persio.dev" />
        {failure ||
          (!id && ready ? (
            <button className="btn primary" onClick={() => show('database')}>
              Créer une base
            </button>
          ) : (
            'Ouverture de la base…'
          ))}
        {modalContent}
      </div>
    )

  return (
    <div className={'shell ' + (collapsed ? 'collapsed ' : '') + (mobile ? 'mobileOpen' : '')}>
      {mobile && <button className="shade" aria-label="Fermer le menu" onClick={() => setMobile(false)} />}
      <aside>
        <div className="brand">
          <a className="row" href="/">
            <img src="/mark.svg" alt="" />
            Persio.dev
          </a>
          <button className="icon right mobile" onClick={() => setMobile(false)} aria-label="Fermer">
            <X />
          </button>
        </div>
        <div className="workspace">
          <button className="picker" aria-expanded={menu} onClick={() => setMenu(!menu)}>
            <span className="dbIcon">
              <Database />
            </span>
            <strong>{db.name}</strong>
            <ChevronsUpDown className="right" />
          </button>
          {menu && (
            <>
              <button className="dismiss" aria-label="Fermer la liste" onClick={() => setMenu(false)} />
              <div className="dropdown results">
                {bases.map((base) => (
                  <button key={base.id} onClick={() => switchBase(base)}>
                    <Database />
                    {base.name}
                    {id === base.id && <Check className="right" />}
                  </button>
                ))}
                <button onClick={() => show('database')}>
                  <Plus />
                  Nouvelle base
                </button>
              </div>
            </>
          )}
        </div>
        <nav>
          {Object.entries(sections).map(([s, [title, Icon]]) => (
            <button key={s} className={page === s ? 'active' : ''} onClick={() => go(s as Section)}>
              <Icon />
              {title}
            </button>
          ))}
        </nav>
        <div className="sideHead row spread">
          Collections
          <button className="icon" aria-label="Créer une collection" onClick={() => show('collection')}>
            <Plus />
          </button>
        </div>
        <div className="sideList">
          {names.map((n) => (
            <button
              key={n}
              className={page === 'explorer' && n === active ? 'active' : ''}
              onClick={() => go('explorer', n)}
            >
              <FolderClosed />
              <span>{n}</span>
              <small>{db.collections[n].count}</small>
            </button>
          ))}
          {!names.length && (
            <button onClick={() => show('collection')}>
              <Plus />
              Nouvelle collection
            </button>
          )}
        </div>
        <div className="sideBottom">
          <button className="btn" onClick={() => show('database')}>
            <Plus />
            Nouvelle base
          </button>
          {account ? (
            <button className="row local accountButton" onClick={() => show('account')}>
              <span className="monitor">
                <Monitor />
              </span>
              <span>
                Compte et abonnement<small>{account.plans[account.plan].name}</small>
              </span>
            </button>
          ) : (
            <div className="row local">
              <span className="monitor">
                <Monitor />
              </span>
              <div>
                <strong>Espace local</strong>
                <small>Ce navigateur</small>
              </div>
              <button className="icon right" aria-label="Aide" onClick={() => show('docs')}>
                <CircleHelp />
              </button>
            </div>
          )}
        </div>
      </aside>
      <main>
        <header>
          <button
            className="icon desktop"
            onClick={() => setCollapsed(!collapsed)}
            aria-label="Afficher ou masquer la navigation"
          >
            <PanelLeft />
          </button>
          <button className="icon mobile" aria-label="Menu" onClick={() => setMobile(true)}>
            <Menu />
          </button>
          <span className="divider" />
          <div className="crumbs row">
            <button onClick={() => go('overview')}>{db.name}</button>
            <ChevronRight />
            {sections[page][0]}
          </div>
          <div className="row headerTools">
            <button className="quick" onClick={() => show('search')} aria-label="Rechercher">
              <Search />
              <span>Rechercher</span>
              <kbd>⌘ K</kbd>
            </button>
            <button className="link" onClick={() => show('docs')} aria-label="Documentation">
              <BookOpen />
              <span>Documentation</span>
              <ArrowUpRight />
            </button>
            <span className="divider" />
            <button className="icon" aria-label="Changer le thème" onClick={() => setDark(!dark)}>
              {dark ? <Sun /> : <Moon />}
            </button>
          </div>
        </header>
        <div className="content">
          {failure && <p className="error">{failure}</p>}
          {page === 'overview' && (
            <Overview db={db} logs={logs} show={show} go={go} open={openLog} online={online} />
          )}
          {page === 'explorer' && (
            <Explorer
              key={active}
              db={db}
              name={active}
              select={setCollection}
              create={() => show('collection')}
              refresh={tick}
              edit={(d) => {
                setDoc(d)
                setPath(id + '/' + active + (d ? '/' + d.id : ''))
                show('editor')
              }}
            />
          )}
          {page === 'keys' && (
            <Keys
              keys={keys}
              create={() => show('key')}
              revoke={(k) => {
                setKeyToRevoke(k)
                show('revoke')
              }}
            />
          )}
          {page === 'activity' && (
            <>
              <div className="pageHead">
                <h1>Activité</h1>
                <div className="row">
                  <button
                    className="icon"
                    disabled={!logPage}
                    onClick={() => setLogPage(logPage - 1)}
                    aria-label="Page précédente"
                  >
                    <ChevronLeft />
                  </button>
                  {logPage + 1}
                  <button
                    className="icon"
                    disabled={logs.length < 21}
                    onClick={() => setLogPage(logPage + 1)}
                    aria-label="Page suivante"
                  >
                    <ChevronRight />
                  </button>
                </div>
              </div>
              <div className="panel">
                <Feed logs={logs.slice(0, 20)} open={openLog} full />
              </div>
            </>
          )}
          {page === 'settings' && (
            <>
              <div className="pageHead">
                <h1>Paramètres</h1>
              </div>
              <form onSubmit={submit} className="panel settings stack">
                <div className="row">
                  <HardDrive />
                  <code>{id}</code>
                  <CopyButton text={id} />
                </div>
                <label>
                  Nom de la base
                  <input name="name" required maxLength={64} defaultValue={db.name} />
                </label>
                <label>
                  Description
                  <textarea name="description" maxLength={512} defaultValue={db.description} />
                </label>
                <div className="row spread">
                  <small>Créée le {date(db.created_at)}</small>
                  <button className="btn primary" disabled={busy}>
                    Enregistrer
                  </button>
                </div>
                {error && <p className="error">{error}</p>}
                <hr />
                <h3>Accès et sauvegarde</h3>
                <p>
                  {account
                    ? 'Cette base est rattachée à ' + account.email + '.'
                    : 'Cette base est liée à ce navigateur par un cookie. Effacer les cookies supprime l’accès à la console.'}{' '}
                  Exportez vos documents pour en conserver une copie.
                </p>
                <a className="btn" href={'/' + id + '/export'} download>
                  <Download />
                  Exporter en JSON
                </a>
              </form>
            </>
          )}
        </div>
      </main>
      {modalContent}
      {notice && (
        <div className="toast row" role="status">
          <Check />
          {notice}
        </div>
      )}
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
