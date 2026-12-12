import { useState } from 'react'
import { ArrowRight, KeyRound, Trash2 } from 'lucide-react'
import { Code, date, type Details, type Key } from './shared'

const permissions = { read: 'Lecture', create: 'Ajout', update: 'Modification', delete: 'Suppression' }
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
        <h1>Clés API</h1>
        <button className="btn primary" onClick={create}>
          <KeyRound />
          Créer une clé
        </button>
      </div>
      <p>Créez une clé par agent ou application. Chaque clé peut être révoquée individuellement.</p>
      <section className="panel">
        {!keys.length && (
          <div className="empty">
            <KeyRound />
            <h3>Aucune clé API</h3>
            <p>Créez une première clé pour connecter un agent.</p>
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
              <strong>{key.scope || 'Toutes les collections'}</strong>
              <p>{key.permissions.map((p) => permissions[p as keyof typeof permissions]).join(', ')}</p>
            </div>
            <button className="icon danger" aria-label={'Révoquer ' + key.name} onClick={() => revoke(key)}>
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
        Nom de l’agent ou de l’application
        <input name="name" required maxLength={64} placeholder="Mon assistant" autoFocus />
      </label>
      <label>
        Accès
        <select name="scope">
          <option value="">Toutes les collections</option>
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
        Créer la clé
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
      { mcpServers: { persio: { url: host + '/mcp', headers: { Authorization: 'Bearer <VOTRE_CLÉ>' } } } },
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
          Configurez votre client MCP en HTTP, puis demandez à votre agent de décrire la base{' '}
          <code>{db.id}</code> avec <code>describe_database</code>.
        </p>
      ) : tab === 'REST' ? (
        <p>
          Définissez la variable <code>PERSIO_TOKEN</code> avec une clé de lecture avant de lancer ces
          commandes.
        </p>
      ) : (
        <p>
          Utilisez un jeton limité. Chargez ce module depuis une origine autorisée ou depuis le même serveur.
        </p>
      )}
      <Code text={examples[tab]} />
      <button className="btn" onClick={create}>
        <KeyRound />
        Créer une clé API
        <ArrowRight />
      </button>
      {docs && (
        <>
          <h3>Créer une base depuis un agent</h3>
          <Code text={'curl -X POST ' + host + '/databases'} />
          <p>
            La réponse fournit un identifiant, une URL, une clé administrateur et un lien de récupération à
            usage unique. Ouvrir puis confirmer ce lien rattache la base à votre espace et révoque la clé
            administrateur. Vous choisissez les autres accès à conserver.
          </p>
          <h3>Manipuler les documents</h3>
          <Code
            text={`POST   /${db.id}/recipes\nGET    /${db.id}/recipes?category=salad\nGET    /${db.id}/recipes/:id\nPATCH  /${db.id}/recipes/:id\nDELETE /${db.id}/recipes/:id`}
          />
          <p>
            Envoyez un objet JSON avec <code>Content-Type: application/json</code>. La première insertion crée
            automatiquement la collection. Pour éviter les conflits, envoyez la valeur de{' '}
            <code>_version</code> dans <code>If-Match</code>.
          </p>
          {!hosted && (
            <p>
              La console est liée à ce navigateur par un cookie. Exportez vos données avant d’effacer les
              cookies.
            </p>
          )}
        </>
      )}
    </div>
  )
}
