import { useState, useEffect, type FormEvent } from 'react'
import { Braces, ChevronLeft, ChevronRight, Clock3, FilePlus2, Plus, Search, Trash2 } from 'lucide-react'
import { api, Code, CopyButton, date, elapsed, fields, type Details, type DocumentRow } from './shared'

export function Explorer({
  db,
  name,
  select,
  create,
  edit,
  refresh,
}: {
  db: Details
  name: string
  select: (name: string) => void
  create: () => void
  edit: (doc?: DocumentRow) => void
  refresh: number
}) {
  const [query, setQuery] = useState('')
  const [schema, setSchema] = useState(false)
  const [page, setPage] = useState(0)
  const [rows, setRows] = useState<DocumentRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const stats = db.collections[name]
  const count = 15
  useEffect(() => {
    if (!name) return
    let ignore = false
    const timer = setTimeout(
      () =>
        api<DocumentRow[]>(
          db.id +
            '/' +
            name +
            '?' +
            new URLSearchParams({ _q: query, limit: String(count + 1), offset: String(count * page) }),
        )
          .then((data) => {
            if (!ignore) {
              setRows(data)
              setError('')
              setLoading(false)
            }
          })
          .catch((e) => {
            if (!ignore) {
              setError(e.message)
              setLoading(false)
            }
          }),
      query ? 180 : 0,
    )
    return () => {
      ignore = true
      clearTimeout(timer)
    }
  }, [db.id, name, query, page, refresh])
  const priority = ['name', 'title', 'item', 'recipe', 'label', 'email']
  const keys = Object.keys(stats?.fields || {})
    .sort((a, b) => Number(priority.includes(b)) - Number(priority.includes(a)))
    .slice(0, 4)
  return (
    <>
      <div className="pageHead">
        <h1>Explorateur</h1>
        <button className="btn" onClick={create}>
          <Plus />
          Nouvelle collection
        </button>
      </div>
      {!stats ? (
        <p className="empty panel">Créez une collection pour commencer.</p>
      ) : (
        <>
          <div className="toolbar row">
            <select value={name} onChange={(e) => select(e.target.value)} aria-label="Collection">
              {Object.keys(db.collections).map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
            <div className="inputSearch">
              <Search />
              <input
                placeholder="Rechercher un document…"
                type="search"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value)
                  setPage(0)
                }}
              />
            </div>
            <button className={'btn ' + (schema ? 'selected' : '')} onClick={() => setSchema(!schema)}>
              <Braces />
              Schéma
            </button>
            <button className="btn primary" onClick={() => edit()}>
              <FilePlus2 />
              Ajouter
            </button>
          </div>
          {schema && (
            <div className="schema panel">
              <h3>Champs déduits des {stats.count} documents</h3>
              <Code text={JSON.stringify(stats.fields, null, 2)} />
            </div>
          )}
          <div className="panel scroller">
            <table>
              <thead>
                <tr>
                  <th>Document</th>
                  {keys.map((k) => (
                    <th key={k}>{k}</th>
                  ))}
                  <th>Modification</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, count).map((doc) => (
                  <tr key={doc.id} onClick={() => edit(doc)}>
                    <td>
                      <button className="docLink">{doc.id.slice(0, 12)}…</button>
                    </td>
                    {keys.map((k) => (
                      <td key={k}>
                        {doc[k] === undefined
                          ? '—'
                          : typeof doc[k] === 'string'
                            ? String(doc[k])
                            : JSON.stringify(doc[k])}
                      </td>
                    ))}
                    <td>{elapsed(doc._updated_at)}</td>
                    <td>
                      <ChevronRight className="arrow" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!rows.length && (
              <p className="empty">
                {error ||
                  (loading ? 'Chargement…' : query ? 'Aucun résultat.' : 'Aucun document sur cette page.')}
              </p>
            )}
          </div>
          <div className="pager row">
            <span>{stats.count} documents au total</span>
            <button
              className="icon"
              aria-label="Page précédente"
              disabled={!page}
              onClick={() => setPage(page - 1)}
            >
              <ChevronLeft />
            </button>
            {page + 1}
            <button
              className="icon"
              aria-label="Page suivante"
              disabled={rows.length <= count}
              onClick={() => setPage(page + 1)}
            >
              <ChevronRight />
            </button>
          </div>
        </>
      )}
    </>
  )
}
type Version = { version: number; actor: string; data: object; created_at: string; deleted: boolean }
export function History({ path, restore }: { path: string; restore: (n: number, version: number) => void }) {
  const [versions, setVersions] = useState<Version[]>([])
  const [error, setError] = useState('')
  const load = (skip: number) =>
    api<Version[]>(path + '/versions?offset=' + skip)
      .then((data) => {
        setVersions((prior) => (skip ? [...prior, ...data] : data))
      })
      .catch((e) => setError(e.message))
  useEffect(() => {
    void load(0)
  }, [path])
  return (
    <div className="stack">
      <div className="row">
        <code>{path.split('/').slice(1).join('/')}</code>
        <CopyButton text={path} />
      </div>
      {error && <p className="error">{error}</p>}
      {versions.map((v, i) => (
        <div key={v.version}>
          <div className="row spread">
            <strong>
              Version {v.version} {v.deleted ? '· Suppression' : i === 0 ? '· Actuelle' : ''}
            </strong>
            {!!i && !v.deleted && (
              <button className="btn compact" onClick={() => restore(v.version, versions[0].version)}>
                Restaurer
              </button>
            )}
          </div>
          <p>
            {v.actor} · {date(v.created_at)}
          </p>
          {!v.deleted && <Code text={JSON.stringify(v.data, null, 2)} />}
        </div>
      ))}
      {versions.at(-1)?.version! > 1 && (
        <button className="btn" onClick={() => load(versions.length)}>
          Versions précédentes
        </button>
      )}
    </div>
  )
}
export function Editor({
  doc,
  save,
  remove,
  history,
  busy,
}: {
  doc?: DocumentRow
  save: (body: unknown) => void
  remove: () => void
  history: () => void
  busy: boolean
}) {
  const [text, setText] = useState(doc ? JSON.stringify(fields(doc), null, 2) : '{\n  \n}')
  const [error, setError] = useState('')
  const submit = (e: FormEvent) => {
    e.preventDefault()
    try {
      const value = JSON.parse(text)
      setError('')
      save(value)
    } catch {
      setError('JSON invalide. Vérifiez les guillemets, les virgules et les accolades.')
    }
  }
  return (
    <form className="stack" onSubmit={submit}>
      {doc && (
        <div className="row spread">
          <div className="row">
            <code>{doc.id}</code>
            <CopyButton text={doc.id} />
          </div>
          <small>v{doc._version}</small>
        </div>
      )}
      <label>
        Contenu JSON
        <textarea
          className="json"
          value={text}
          autoFocus
          onChange={(e) => setText(e.target.value)}
          spellCheck={false}
        />
      </label>
      {error && <p className="error">{error}</p>}
      <div className="row actions">
        {doc && (
          <>
            <button type="button" className="icon danger" onClick={remove} aria-label="Supprimer">
              <Trash2 />
            </button>
            <button type="button" className="btn" onClick={history}>
              <Clock3 />
              Historique
            </button>
          </>
        )}
        <button className="btn primary right" disabled={busy}>
          {doc ? 'Enregistrer' : 'Créer le document'}
        </button>
      </div>
    </form>
  )
}
