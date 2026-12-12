import { t } from './i18n'
import { useState } from 'react'
import { ArrowRight, KeyRound, Trash2 } from 'lucide-react'
import { Code, date, type Details, type Key } from './shared'

const permissions = { read: t('Read'), create: t('Create'), update: t('Update'), delete: t('Delete') }
export function Keys({
  keys,
  create,
  revoke,
}: {
  keys: Key[]
  create: () => void
  revoke: (key: Key) => void
}) {
  return (
    <>
      <div className="pageHead">
        <h1>{t('API keys')}</h1>
        <button className="btn primary" onClick={create}>
          <KeyRound />
          {t('New key')}
        </button>
      </div>
      <p>{t('Create a separate key for each agent or app. You can revoke each key independently.')}</p>
      <section className="panel">
        {!keys.length && (
          <div className="empty">
            <KeyRound />
            <h3>{t('No API keys')}</h3>
            <p>{t('Create your first key to connect an agent.')}</p>
          </div>
        )}
        {keys.map((key) => (
          <div key={key.id} className="keyRow">
            <div>
              <h3>{key.name}</h3>
              <p>
                <code>{key.prefix}…</code> · {date(key.created_at)}
              </p>
            </div>
            <div>
              <strong>{key.scope || t('All collections')}</strong>
              <p>{key.permissions.map((p) => permissions[p as keyof typeof permissions]).join(', ')}</p>
            </div>
            <button className="icon danger" aria-label={t('Revoke ') + key.name} onClick={() => revoke(key)}>
              <Trash2 />
            </button>
          </div>
        ))}
      </section>
    </>
  )
}
export function NewKey({ db, submit, busy }: { db: Details; submit: (v: unknown) => void; busy: boolean }) {
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault()
        const fd = new FormData(e.currentTarget)
        submit({
          name: fd.get('name'),
          scope: fd.get('scope') || null,
          permissions: fd.getAll('permissions'),
        })
      }}
    >
      <label>
        {t('Agent or app name')}
        <input name="name" required maxLength={64} placeholder={t('My assistant')} autoFocus />
      </label>
      <label>
        {t('Scope')}
        <select name="scope">
          <option value="">{t('All collections')}</option>
          {Object.keys(db.collections).map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      </label>
      <fieldset>
        <legend>Permissions</legend>
        {Object.entries(permissions).map(([v, label]) => (
          <label key={v}>
            <input type="checkbox" name="permissions" value={v} defaultChecked={v === 'read'} />
            {label}
          </label>
        ))}
      </fieldset>
      <button disabled={busy} className="btn primary">
        {t('Create key')}
      </button>
    </form>
  )
}
export function Connect({
  db,
  hosted,
  create,
  docs = false,
}: {
  hosted: boolean
  db: Details
  create: () => void
  docs?: boolean
}) {
  const [tab, setTab] = useState(docs ? 'REST' : 'MCP')
  const host = location.origin
  const path = host + '/' + db.id
  const collection = Object.keys(db.collections)[0] || 'recipes'
  const examples: Record<string, string> = {
    MCP: JSON.stringify(
      { mcpServers: { persio: { url: host + '/mcp', headers: { Authorization: 'Bearer <YOUR_API_KEY>' } } } },
      null,
      2,
    ),
    REST: `curl ${path}/describe \\\n  -H "Authorization: Bearer $PERSIO_TOKEN"\n\ncurl ${path}/${collection} \\\n  -H "Authorization: Bearer $PERSIO_TOKEN"`,
    JavaScript: `import { Persio } from "${host}/persio.js"\n\nconst db = new Persio({\n  id: "${db.id}",\n  token: userToken\n})\n\nconst rows = await db.collection("${collection}").findAll()`,
  }
  return (
    <div className="stack">
      <div className="row tabs">
        {Object.keys(examples).map((t) => (
          <button key={t} className={t === tab ? 'active' : ''} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
      </div>
      {tab === 'MCP' ? (
        <p>
          {t('Connect your MCP client over HTTP, then ask your agent to inspect database')}{' '}
          <code>{db.id}</code> {t('using')} <code>describe_database</code>.
        </p>
      ) : tab === 'REST' ? (
        <p>
          {t('Set')} <code>PERSIO_TOKEN</code> {t('to a key with read access before running these commands.')}
        </p>
      ) : (
        <p>{t('Use a scoped token. Load this module from an allowed origin or from the same server.')}</p>
      )}
      <Code text={examples[tab]} />
      <button className="btn" onClick={create}>
        <KeyRound />
        {t('Create API key')}
        <ArrowRight />
      </button>
      {docs && (
        <>
          <h3>{t('Create a database from an agent')}</h3>
          <Code text={'curl -X POST ' + host + '/databases'} />
          <p>
            {t(
              'The response includes an ID, a URL, an admin key and a one-time claim link. Open the link to choose which keys to keep. Confirming transfers the database to your workspace and revokes the admin key.',
            )}
          </p>
          <h3>{t('Work with documents')}</h3>
          <Code
            text={`POST   /${db.id}/recipes\nGET    /${db.id}/recipes?category=salad\nGET    /${db.id}/recipes/:id\nPATCH  /${db.id}/recipes/:id\nDELETE /${db.id}/recipes/:id`}
          />
          <p>
            {t('Send a JSON object with')} <code>Content-Type: application/json</code>
            {t('. The first insert creates the collection. To avoid conflicts, send the current')}{' '}
            <code>_version</code> {t('in')} <code>If-Match</code>.
          </p>
          {!hosted && (
            <p>
              {t('A cookie links this console to your browser. Export your data before clearing cookies.')}
            </p>
          )}
        </>
      )}
    </div>
  )
}
