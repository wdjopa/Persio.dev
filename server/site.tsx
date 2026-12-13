import { renderToStaticMarkup } from 'react-dom/server'
import type { Express } from 'express'
import { resolve } from 'node:path'
import { Artwork } from '../src/Artwork.tsx'
import { guide, openapi, quickstart, pricing, starter } from './discovery.ts'
import { Legal, legalPages, type LegalPath } from './legal.tsx'
import { plans } from './plans.ts'
import type { Hosted } from './access.ts'

const repo = 'https://github.com/wdjopa/Persio.dev'
const pages = {
  ...legalPages,
  '/': [
    'Persio.dev — Persistent JSON databases for AI agents',
    'Create a JSON database and save your first document in one request. Connect agents over MCP, REST or JavaScript and hand off the same database to a human.',
  ],
  '/fr': [
    'Persio.dev — Base de données JSON pour agents IA',
    'Créez une base JSON et enregistrez un premier document en une seule requête. Connectez vos agents par MCP, REST ou JavaScript et récupérez leurs données.',
  ],
  '/docs': [
    'Persio.dev quickstart — JSON database API for agents',
    'Create your database, read its schema, filter documents, handle concurrent edits and transfer ownership. Copy working REST and JavaScript examples.',
  ],
  '/docs/mcp': [
    'Connect an AI agent to a JSON database with MCP',
    'Configure Persio.dev over Streamable HTTP or stdio. Discover collections, read and write JSON documents and hand the database to its owner.',
  ],
  '/pricing': [
    'Persio.dev pricing — Free, Personal and Developer plans',
    'Compare monthly API usage, storage and database limits for Persio.dev. Start for free and keep your database URL when upgrading.',
  ],
}
type Path = keyof typeof pages
const paths = Object.keys(pages) as Path[]
const schema = (url: string, type: string, title: string, description: string) =>
  JSON.stringify({
    '@context': 'https://schema.org',
    '@type': type,
    name: type === 'SoftwareApplication' ? 'Persio.dev' : title,
    url,
    description,
    ...(type === 'SoftwareApplication'
      ? {
          applicationCategory: 'DeveloperApplication',
          operatingSystem: 'Cross-platform',
          offers: { '@type': 'Offer', price: 0, priceCurrency: 'USD' },
          sameAs: repo,
        }
      : {}),
  }).replaceAll('<', '\\u003c')

function Snippet({ text, label = 'Shell' }: { text: string; label?: string }) {
  return (
    <div className="snippet">
      <div>
        <span>{label}</span>
        <button type="button" className="copyCode" aria-label="Copy code">
          Copy
        </button>
      </div>
      <pre>
        <code>{text}</code>
      </pre>
    </div>
  )
}
function Home({ fr, origin }: { fr: boolean; origin: string }) {
  return (
    <>
      <section className="hero">
        <div className="heroCopy">
          <span className="tag">
            <i /> REST &nbsp; / &nbsp; MCP &nbsp; / &nbsp; JavaScript
          </span>
          <h1>
            {fr ? 'La base JSON des ' : 'A JSON database for '}
            <em>{fr ? 'agents IA.' : 'AI agents.'}</em>
          </h1>
          <p>
            {fr
              ? 'Créez une base et enregistrez le premier document en un seul appel. Votre agent commence sans compte. Vous récupérez les données quand vous voulez.'
              : 'Create a database and write the first document in one request. Your agent can start without an account. Claim the same data when you’re ready.'}
          </p>
          <div className="buttons">
            <a className="cta" href="/docs">
              {fr ? 'Guide de démarrage' : 'Start building'} <span>→</span>
            </a>
            <a href="/docs/mcp">
              {fr ? 'Connecter un agent' : 'Connect via MCP'} <span>↗</span>
            </a>
          </div>
        </div>
        <div className="visual">
          <Artwork />
          <div className="cmd">
            <code>curl -X POST {origin}/databases</code>
            <button
              type="button"
              className="copyCode"
              aria-label={fr ? 'Copier la commande' : 'Copy command'}
            >
              {fr ? 'Copier' : 'Copy'}
            </button>
          </div>
        </div>
      </section>
      <section className="integration">
        <div>
          <small>01 &nbsp; / &nbsp; {fr ? 'Provisionnement' : 'Provision'}</small>
          <h2>{fr ? 'Du JSON dès le premier appel.' : 'Save JSON on the first call.'}</h2>
          <p>
            {fr
              ? 'Ajoutez un objet à votre requête. Persio.dev crée automatiquement la collection et renvoie le document, les clés et un lien de récupération privé.'
              : 'Send a first_document with your request. Persio.dev creates the collection and returns your saved document, credentials and a private claim link.'}
          </p>
          <a className="textlink" href="/openapi.json">
            OpenAPI 3.1 ↗
          </a>
        </div>
        <Snippet label="POST /databases" text={quickstart(origin)} />
      </section>
      <section className="integration">
        <div>
          <small>02 &nbsp; / &nbsp; {fr ? 'Découverte' : 'Discovery'}</small>
          <h2>{fr ? 'Donnez le contexte à l’agent.' : 'Let agents inspect the schema.'}</h2>
          <p>
            {fr
              ? 'Un appel à /describe renvoie les noms des collections, les champs observés et leurs types. Les données restent en dehors du contexte du modèle.'
              : 'One call to /describe returns collection names, counts and inferred field types. The model can plan its next query without reading every document.'}
          </p>
          <a className="textlink" href="/llms.txt">
            {fr ? 'Guide pour les agents' : 'Agent instructions'} ↗
          </a>
        </div>
        <Snippet
          label="GET /{database}/describe · excerpt"
          text={JSON.stringify(
            { collections: { tasks: { count: 1, fields: { title: 'string', done: 'boolean' } } } },
            null,
            2,
          )}
        />
      </section>
      <section className="questions">
        <h2>{fr ? 'Questions fréquentes' : 'Before you build'}</h2>
        <details open>
          <summary>
            {fr
              ? 'Comment récupérer la base de mon agent ?'
              : 'How do I take ownership of an agent’s database?'}
          </summary>
          <p>
            {fr
              ? 'Ouvrez le lien privé claim_url transmis par votre agent. Vérifiez le nom et les accès à conserver avant de confirmer. L’URL de la base ne change pas.'
              : 'Open the private claim_url returned to the agent. Review the database and choose which app keys to keep. Confirm once to revoke the original admin key. Your documents, history and API URL stay in place.'}
          </p>
        </details>
        <details>
          <summary>
            {fr ? 'Puis-je connecter une application HTML ?' : 'Can I use Persio.dev from an HTML app?'}
          </summary>
          <p>
            {fr
              ? 'Oui. Utilisez le module JavaScript et une clé limitée à la collection et aux opérations nécessaires. Ne placez jamais la clé administrateur dans votre HTML.'
              : 'Yes. Load the JavaScript module and use a token scoped to the collection and operations your app needs. Keep the admin secret out of the browser.'}
          </p>
        </details>
        <details>
          <summary>{fr ? 'Puis-je héberger mes données ?' : 'Can I self-host Persio.dev?'}</summary>
          <p>
            {fr
              ? 'Le dépôt contient le serveur, la console et les fichiers Docker pour PostgreSQL et Caddy.'
              : 'The repository includes the server, console and Docker configuration for PostgreSQL and Caddy.'}{' '}
            <a href={repo}>GitHub ↗</a>
          </p>
        </details>
      </section>
    </>
  )
}
function Docs({ origin, mcp, hosted }: { origin: string; mcp: boolean; hosted: Hosted }) {
  return (
    <article>
      <small>Persio.dev / {mcp ? 'MCP' : 'Quickstart'}</small>
      <h1>{mcp ? 'Connect an agent with MCP' : 'Create your first JSON database'}</h1>
      <p>
        {mcp
          ? 'Persio.dev provides a Streamable HTTP MCP endpoint. Point a compatible client at the URL below to provision storage. To use an existing database, supply an Authorization header with a scoped Bearer key.'
          : 'Create and write in one request. The JSON body is optional. This example creates a tasks collection and the first task, then issues an extra key that the human can choose to retain.'}
      </p>
      {mcp ? (
        <>
          <Snippet
            label="MCP client · new database"
            text={JSON.stringify({ mcpServers: { persio: { url: origin + '/mcp' } } }, null, 2)}
          />
          <h2>Provision and write</h2>
          <Snippet label="create_database" text={JSON.stringify(starter, null, 2)} />
          <p>
            Store the secret and claim link privately. Use agent_token for CRUD. With a Bearer header
            configured, omit token from tool arguments. Use a private client that protects tool results.
          </p>
          <h2>Discover the data</h2>
          <Snippet label="describe_database" text={JSON.stringify({ database: 'db_REPLACE_ME' }, null, 2)} />
          <p>
            Use list_documents with database, collection and optional filters. Read one document with
            get_document. Use create_document and update_document with a data object. Use delete_document with
            the document id. Administrators can use document_versions and restore_document.
          </p>
          <h2>Use a local stdio client</h2>
          <p>
            From a checkout with dependencies installed, set PERSIO_URL and PERSIO_TOKEN in your client
            environment. Launch the bridge with the following command.
          </p>
          <Snippet text="npm --silent --prefix /absolute/path/to/Persio.dev run mcp" />
        </>
      ) : (
        <>
          <Snippet text={quickstart(origin)} />
          <h2>Read your document</h2>
          <p>
            Save url as DB_URL and agent_token as PERSIO_TOKEN in your secret store. Keep secret for
            administration. Store the one-time claim_url separately. Never publish this response or paste the
            admin key into a web app.
          </p>
          <Snippet
            text={
              'curl "$DB_URL/describe" -H "Authorization: Bearer $PERSIO_TOKEN"\ncurl "$DB_URL/tasks?done=false" -H "Authorization: Bearer $PERSIO_TOKEN"'
            }
          />
          <h2>Update without losing another agent’s edit</h2>
          <p>
            Use the document id and _version from the read. PATCH merges top-level fields. On HTTP 412, fetch
            the document again and reconcile the change.
          </p>
          <Snippet
            text={
              'curl -X PATCH "$DB_URL/tasks/$DOCUMENT_ID" -H "Authorization: Bearer $PERSIO_TOKEN" -H "If-Match: 1" -H "Content-Type: application/json" -d \'{"done":true}\''
            }
          />
          <h2>Connect a JavaScript app</h2>
          <p>
            Restrict a new key to the tasks collection in the console. Use an allowed web origin and provide
            the scoped token at runtime.
          </p>
          <Snippet
            label="ES module"
            text={`import { Persio } from "${origin}/persio.js"\nconst db = new Persio({ id: databaseId, token: userToken })\nconst tasks = await db.tasks.findAll({ done: false })`}
          />
        </>
      )}
      <h2>Hand off the database</h2>
      <p>
        Share only the private claim_url with the intended owner.{' '}
        {hosted?.preview
          ? 'Create a preview workspace or use your private workspace key. Use test data only. '
          : hosted?.workspace
            ? 'Create a workspace or sign in with your private workspace key. '
            : hosted
              ? 'Sign in by email. '
              : 'Open the link in your usual browser. '}
        Review the document count and the permissions of each key. Select only the keys you want to keep.
        Confirm once. The initial administrator key is always revoked.
      </p>
      <p>
        <a href="/openapi.json">OpenAPI reference</a> ·{' '}
        <a href={mcp ? '/docs' : '/docs/mcp'}>{mcp ? 'REST quickstart' : 'MCP guide'}</a> ·{' '}
        <a href="/docs.md">Markdown</a>
      </p>
    </article>
  )
}
function Site({ path, origin, hosted }: { path: Path; origin: string; hosted: Hosted }) {
  const [title, desc] = pages[path]
  const legal = Object.hasOwn(legalPages, path)
  const fr = path === '/fr',
    home = fr || path === '/'
  const url = origin + path
  return (
    <html lang={fr ? 'fr' : 'en'}>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{title}</title>
        <meta name="description" content={desc} />
        <link rel="canonical" href={url} />
        {home && (
          <>
            <link rel="alternate" hrefLang="en" href={origin + '/'} />
            <link rel="alternate" hrefLang="fr" href={origin + '/fr'} />
            <link rel="alternate" hrefLang="x-default" href={origin + '/'} />
          </>
        )}
        <meta property="og:title" content={title} />
        <meta property="og:description" content={desc} />
        <meta property="og:url" content={url} />
        <meta property="og:type" content="website" />
        <meta property="og:site_name" content="Persio.dev" />
        <link rel="icon" href="/mark.svg" />
        <link rel="preload" href="/geist.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        <link rel="stylesheet" href="/site.css" />
        {!legal && (
          <link
            rel="alternate"
            type="text/markdown"
            href={path === '/pricing' ? '/pricing.md' : '/docs.md'}
          />
        )}
        <link rel="service-desc" type="application/vnd.oai.openapi+json" href="/openapi.json" />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: schema(
              url,
              home ? 'SoftwareApplication' : legal || path === '/pricing' ? 'WebPage' : 'TechArticle',
              title,
              desc,
            ),
          }}
        />
        <script src="/copy.js" defer />
      </head>
      <body>
        <header>
          <nav>
            <a className="brand" href={fr ? '/fr' : '/'}>
              <img alt="" src="/mark.svg" width="32" height="34" />
              Persio.dev
            </a>
            <a href="/docs">Docs</a>
            <a href="/docs/mcp">MCP</a>
            <a href="/pricing">{fr ? 'Tarifs' : 'Pricing'}</a>
            <a className="git" href={repo}>
              GitHub ↗
            </a>
            <a className="cta" href={fr ? '/app?lang=fr' : '/app'}>
              Console <span>↗</span>
            </a>
          </nav>
        </header>
        <main>
          {legal ? (
            <Legal path={path as LegalPath} />
          ) : home ? (
            <Home origin={origin} fr={fr} />
          ) : path === '/pricing' ? (
            <section className="pricing">
              <small>Persio.dev / Pricing</small>
              <h1>Start with one request.</h1>
              <p>
                For business use only. Prices include any taxes charged by Devoile. No delivery fees. Hosted
                plans share storage and monthly API calls across your databases. All plans include REST, MCP,
                the SDK and history.
              </p>
              <div className="plans">
                {Object.entries(plans).map(([id, p]) => (
                  <div key={id}>
                    <h2>{p.name}</h2>
                    <strong>${p.price}</strong> USD / month
                    <p>
                      {p.databases} databases
                      <br />
                      {p.storage >= 1024 ? p.storage / 1024 + ' GiB' : p.storage + ' MiB'} of active JSON
                      <br />
                      {p.operations.toLocaleString('en-US')} API calls / month
                    </p>
                    <a className="cta" href={p.price && hosted?.billing ? '/app?billing=plans' : '/app'}>
                      {p.price && hosted?.billing ? 'View subscriptions' : 'Open console'} →
                    </a>
                  </div>
                ))}
              </div>
              <p>
                {hosted
                  ? 'Before claiming, an agent database includes 5 MiB and 10,000 calls per month.'
                  : 'This is a local installation. It includes 50 MiB per database.'}{' '}
                {hosted?.billing
                  ? 'Plans renew monthly. Manage invoices or cancel at the end of the billing period through Stripe.'
                  : 'Only Free is available right now.'}
              </p>
              <p className="legalLinks">
                <a href="/terms">Terms of Service</a>
                <a href="/refunds">Cancellation and refunds</a>
                <a href="/privacy">Privacy Policy</a>
              </p>
            </section>
          ) : (
            <Docs origin={origin} mcp={path === '/docs/mcp'} hosted={hosted} />
          )}
        </main>
        <footer>
          <a className="brand" href="/">
            <img src="/mark.svg" width="24" height="24" alt="" />
            Persio.dev
          </a>
          <a href="/terms">Terms</a>
          <a href="/privacy">Privacy</a>
          <a href="/refunds">Refunds</a>
          <a href="/legal">Legal notice</a>
          <a href="/llms.txt">llms.txt</a>
          <a href="/openapi.json">OpenAPI</a>
          <a href={repo}>GitHub</a>
          <a href={fr ? '/' : '/fr'}>{fr ? 'English' : 'Français'}</a>
        </footer>
      </body>
    </html>
  )
}

export function publicSite(app: Express, hosted: Hosted) {
  const cache = new Map<string, string>()
  app.get('/geist.woff2', (_req, res) =>
    res.sendFile(resolve('node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2'), {
      maxAge: '7d',
    }),
  )
  app.get(
    [
      ...paths,
      '/robots.txt',
      '/sitemap.xml',
      '/openapi.json',
      '/llms.txt',
      '/llms-full.txt',
      '/docs.md',
      '/skill.md',
      '/pricing.md',
      '/.well-known/api-catalog',
    ],
    (req, res) => {
      const origin = hosted?.origin ?? 'http://' + req.get('host')
      const path = req.path as Path
      res.set('Cache-Control', 'public, max-age=120, stale-while-revalidate=3600')
      res.set(
        'Link',
        '</openapi.json>; rel="service-desc", </docs>; rel="service-doc", </llms.txt>; rel="alternate"; type="text/plain"',
      )
      switch (req.path) {
        case '/robots.txt':
          return res
            .type('text/plain')
            .send(
              'User-agent: *\nAllow: /\nDisallow: /console/\nDisallow: /auth/\nDisallow: /db_\nDisallow: /stripe/\nSitemap: ' +
                origin +
                '/sitemap.xml\n',
            )
        case '/sitemap.xml':
          return res
            .type('application/xml')
            .send(
              '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
                paths.map((p) => '<url><loc>' + origin + p + '</loc></url>').join('') +
                '</urlset>',
            )
        case '/openapi.json':
          return res.json(openapi(origin))
        case '/.well-known/api-catalog':
          return res.type('application/linkset+json').send(
            JSON.stringify({
              linkset: [
                {
                  anchor: origin + '/',
                  'service-desc': [
                    { href: origin + '/openapi.json', type: 'application/vnd.oai.openapi+json' },
                  ],
                  'service-doc': [{ href: origin + '/docs', type: 'text/html' }],
                },
              ],
            }),
          )
        case '/pricing.md':
          return res.type('text/markdown').send('# Persio.dev hosted plans\n\n' + pricing + '\n')
        case '/llms.txt':
          return res
            .type('text/plain')
            .send(
              `# Persio.dev\n\n> Persistent JSON databases for agents and their apps. POST ${origin}/databases to start without an account. Store credentials privately.\n\n## Start\n- [Agent quickstart](${origin}/docs.md)\n- [MCP guide](${origin}/docs/mcp)\n- [OpenAPI](${origin}/openapi.json)\n- [Pricing](${origin}/pricing.md)\n- [Business terms](${origin}/terms)\n- [Privacy](${origin}/privacy)\n- [Source](${repo})\n`,
            )
        case '/skill.md':
          return res
            .type('text/markdown')
            .send(
              '---\nname: persio\ndescription: Create and manage Persio.dev JSON databases for an agent or web application.\n---\n\n' +
                guide(origin, !!hosted, hosted?.preview, hosted?.workspace),
            )
        case '/llms-full.txt':
        case '/docs.md':
          return res.type('text/markdown').send(guide(origin, !!hosted, hosted?.preview, hosted?.workspace))
      }
      res.vary('Accept')
      if (!Object.hasOwn(legalPages, path) && req.accepts(['html', 'text/markdown']) === 'text/markdown')
        return res
          .type('text/markdown')
          .send(path === '/pricing' ? pricing : guide(origin, !!hosted, hosted?.preview, hosted?.workspace))
      let html = cache.get(path)
      if (!html) {
        html = '<!doctype html>' + renderToStaticMarkup(<Site path={path} origin={origin} hosted={hosted} />)
        if (hosted) cache.set(path, html)
      }
      res.type('html').send(html)
    },
  )
}
