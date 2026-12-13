import { LanguageSwitch } from './LanguageSwitch'
import { home, t, localizeError, displayActor } from './i18n'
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
  if (!response.ok)
    throw Object.assign(new Error(localizeError(data.error)), {
      status: response.status,
      auth: response.headers.get('X-Persio-Auth') || 'email',
    })
  return Object.assign(data as Base[], { hosted: response.headers.get('X-Persio-Mode') === 'hosted' })
}
const titles = {
  account: t('Account & billing'),
  database: t('New database'),
  collection: t('New collection'),
  connect: t('Connect your database'),
  key: t('New API key'),
  docs: 'Documentation',
  search: t('Quick search'),
  claim: t('Claim database'),
  editor: 'Document',
  history: t('Version history'),
  revoke: t('Revoke key'),
  delete: t('Delete document'),
  secret: t('API key created'),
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
  const [login, setLogin] = useState<Account['auth']>()
  const [account, setAccount] = useState<Account>()
  async function refreshAccount(sync = false) {
    if (sync) await api('console/sync', 'POST')
    const user = await api<Account>('console/account')
    if (user.auth === 'workspace' || user.auth === 'preview')
      user.email =
        (user.auth === 'workspace' ? t('Workspace') : t('Preview workspace')) +
        ' · ' +
        user.email.split('@')[0]
    setAccount(user)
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
              setError(t('Sync is pending. Reopen this panel in a moment.'))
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
      .catch((e) => (e.status === 401 ? setLogin(e.auth) : setFailure(e.message)))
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
        setLogs(
          details.demo
            ? activity.map((event) => ({ ...event, actor: displayActor(event, details.created_at) }))
            : activity,
        )
        setKeys(access)
        setFailure('')
        document.title = details.name + ' · Persio.dev'
      })
      .catch((e) => {
        if (!stale) {
          if (e.status === 401 && account) setLogin(account.auth ?? 'email')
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
      transfer ? t('Database claimed') : t('Database created'),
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
      }, t('Collection created'))
    void run(async () => {
      await api(id + '/settings', 'PATCH', body)
      setBases(await session())
    }, t('Settings saved'))
  }
  const modalContent = modal && (
    <Modal
      key={modal}
      title={modal === 'editor' ? (doc ? t('Edit document') : t('Add document')) : titles[modal]}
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
            {modal === 'database' ? t('Database name') : t('Collection name')}
            <input
              name="name"
              required
              maxLength={modal === 'database' ? 64 : 63}
              autoFocus
              placeholder={modal === 'database' ? t('My project') : 'recipes'}
            />
          </label>
          {modal === 'database' ? (
            <>
              <label>
                {t('Description (optional)')}
                <textarea name="description" maxLength={512} />
              </label>
              <p>
                {account
                  ? t('Owner · ') + account.email
                  : t('Console access depends on this browser’s cookies.')}
              </p>
            </>
          ) : (
            <p>{t('Start with a letter. Use English letters, numbers, hyphens or underscores.')}</p>
          )}
          <button className="btn primary" disabled={busy}>
            {modal === 'database' ? t('Create database') : t('Create collection')}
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
                placeholder={t('Database, collection or page…')}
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
                <p className="nothing">{t('No results')}</p>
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
              <p>{t('Copy this key now. You won’t be able to see it again after you close this window.')}</p>
              <Code text={secret} />
              <button className="btn primary" onClick={() => go('keys')}>
                {t('Done')}
              </button>
            </div>
          )}
          {modal === 'revoke' && (
            <div className="stack">
              <p>
                {t('The key “')}
                {keyToRevoke?.name}
                {t('” will immediately lose access to this database.')}
              </p>
              <button
                className="btn destructive"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await api(id + '/keys/' + keyToRevoke!.id, 'DELETE')
                    show(null)
                  }, t('Key revoked'))
                }
              >
                {t('Revoke')}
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
                }, t('Document saved'))
              }
            />
          )}
          {modal === 'delete' && (
            <div className="stack">
              <p>
                {t('Document')} {doc?.id}{' '}
                {t('will be removed from this collection. You can restore it from Activity.')}
              </p>
              <button
                className="btn destructive"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await api(path, 'DELETE', undefined, doc?._version)
                    show(null)
                  }, t('Document deleted'))
                }
              >
                {t('Confirm deletion')}
              </button>
            </div>
          )}
          {modal === 'history' && (
            <History
              demoCreatedAt={db.demo ? db.created_at : undefined}
              path={path}
              restore={(version, current) =>
                run(async () => {
                  await api(path + '/restore', 'POST', { version }, current)
                  show(null)
                }, t('Version restored'))
              }
            />
          )}
        </>
      )}
      {modal === 'claim' && error && account && (
        <button className="link" onClick={() => show('account')}>
          {t('View plans')}
        </button>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </Modal>
  )
  if (login) return <SignIn claim={!!claim} preview={login === 'preview'} workspace={login === 'workspace'} />
  if (ready && !id && !failure)
    return (
      <main className="accountPage">
        <div className="panel stack authCard">
          <div className="row spread">
            <a className="brand" href={home}>
              <img src="/mark.svg" alt="" />
              Persio.dev
            </a>
            <LanguageSwitch />
          </div>
          <h1>{t('Your workspace is ready')}</h1>
          <p>{t('Create a database or open the private claim link from your agent to access its data.')}</p>
          <button className="btn primary" onClick={() => show('database')}>
            <Plus />
            {t('New database')}
          </button>
          <a className="btn" href="/docs">
            {t('Agent quickstart')}
          </a>
          {account && (
            <button className="link" onClick={() => show('account')}>
              {t('Account & billing')}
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
              {t('Create a database')}
            </button>
          ) : (
            t('Opening database…')
          ))}
        {modalContent}
      </div>
    )

  return (
    <div className={'shell ' + (collapsed ? 'collapsed ' : '') + (mobile ? 'mobileOpen' : '')}>
      {mobile && <button className="shade" aria-label={t('Close menu')} onClick={() => setMobile(false)} />}
      <aside>
        <div className="brand">
          <a className="row" href={home}>
            <img src="/mark.svg" alt="" />
            Persio.dev
          </a>
          <button className="icon right mobile" onClick={() => setMobile(false)} aria-label={t('Close')}>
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
              <button className="dismiss" aria-label={t('Close list')} onClick={() => setMenu(false)} />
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
                  {t('New database')}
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
          <button className="icon" aria-label={t('Add a collection')} onClick={() => show('collection')}>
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
              {t('New collection')}
            </button>
          )}
        </div>
        <div className="sideBottom">
          <button className="btn" onClick={() => show('database')}>
            <Plus />
            {t('New database')}
          </button>
          {account ? (
            <button className="row local accountButton" onClick={() => show('account')}>
              <span className="monitor">
                <Monitor />
              </span>
              <span>
                {t('Account & billing')}
                <small>{account.plans[account.plan].name}</small>
              </span>
            </button>
          ) : (
            <div className="row local">
              <span className="monitor">
                <Monitor />
              </span>
              <div>
                <strong>{t('Local workspace')}</strong>
                <small>{t('This browser')}</small>
              </div>
              <button className="icon right" aria-label={t('Help')} onClick={() => show('docs')}>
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
            aria-label={t('Toggle navigation')}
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
            <LanguageSwitch />
            <button className="quick" onClick={() => show('search')} aria-label={t('Search')}>
              <Search />
              <span>{t('Search')}</span>
              <kbd>⌘ K</kbd>
            </button>
            <button className="link" onClick={() => show('docs')} aria-label="Documentation">
              <BookOpen />
              <span>Documentation</span>
              <ArrowUpRight />
            </button>
            <span className="divider" />
            <button className="icon" aria-label={t('Toggle theme')} onClick={() => setDark(!dark)}>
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
                <h1>{t('Activity')}</h1>
                <div className="row">
                  <button
                    className="icon"
                    disabled={!logPage}
                    onClick={() => setLogPage(logPage - 1)}
                    aria-label={t('Previous page')}
                  >
                    <ChevronLeft />
                  </button>
                  {logPage + 1}
                  <button
                    className="icon"
                    disabled={logs.length < 21}
                    onClick={() => setLogPage(logPage + 1)}
                    aria-label={t('Next page')}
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
                <h1>{t('Settings')}</h1>
              </div>
              <form onSubmit={submit} className="panel settings stack">
                <div className="row">
                  <HardDrive />
                  <code>{id}</code>
                  <CopyButton text={id} />
                </div>
                <label>
                  {t('Database name')}
                  <input name="name" required maxLength={64} defaultValue={db.name} />
                </label>
                <label>
                  Description
                  <textarea name="description" maxLength={512} defaultValue={db.description} />
                </label>
                <div className="row spread">
                  <small>
                    {t('Created on')} {date(db.created_at)}
                  </small>
                  <button className="btn primary" disabled={busy}>
                    {t('Save')}
                  </button>
                </div>
                {error && <p className="error">{error}</p>}
                <hr />
                <h3>{t('Access and backups')}</h3>
                <p>
                  {account
                    ? t('This database belongs to ') + account.email + '.'
                    : t(
                        'A cookie links this database to your browser. Clearing cookies removes your access to the console.',
                      )}{' '}
                  {t('Export your documents to keep a backup.')}
                </p>
                <a className="btn" href={'/' + id + '/export'} download>
                  <Download />
                  {t('Export JSON')}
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
