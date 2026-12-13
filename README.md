# Persio.dev

**Create a persistent JSON database and save your first document in one request.** An AI agent can start without an account, read the inferred schema and hand the database to a human. The human chooses which agent keys stay active. REST, MCP and the JavaScript SDK share the same documents, URLs and version history.

[Coolify](deploy/COOLIFY.md) · [Docker and Stripe](deploy/README.md) · [Agent example](examples/agent.mjs) · [JavaScript SDK](public/persio.js) · [Français](README.fr.md)

## Run locally

Use Node.js 22.13+ and npm. The default installation binds to loopback and stores data in `.data/` using embedded PostgreSQL (PGlite).

```sh
git clone https://github.com/wdjopa/Persio.dev.git
cd Persio.dev
npm ci
npm run build
npm start
```

Open the [console](http://127.0.0.1:4317/app), [API guide](http://127.0.0.1:4317/docs) or [MCP guide](http://127.0.0.1:4317/docs/mcp). Local ownership uses a browser cookie. Keep the same host and browser profile, and export your data before clearing cookies. The hosted Devoile service uses private workspace keys. Email-based installations use one-time codes. Run only one process per PGlite directory.

## Give an agent a database

Run this in a private terminal with Node.js. The response includes credentials. Save them in a secret manager and share only the one-time claim link with the intended owner.

```js
import { Persio } from './public/persio.js'

const url = process.env.PERSIO_URL ?? 'http://127.0.0.1:4317'
const response = await fetch(url + '/databases', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    name: 'Release notes',
    agent_key: true,
    first_document: { collection: 'tasks', data: { title: 'Run the demo', done: false } }
  })
})
if (!response.ok) throw new Error('Provisioning failed with HTTP ' + response.status)
const created = await response.json()
const db = new Persio({ url, id: created.id, token: created.agent_token })
console.log(await db.tasks.findAll({ done: false }))
// Store created.secret privately. Deliver created.claim_url to the owner over a private channel.
```

Prefer a working MCP example? Run `node examples/agent.mjs` with the server running. Each run creates a database, grants read/create access, writes a recipe with MCP, reads it back through the SDK and prints a private handoff link.

| Agent task | Interface |
| --- | --- |
| Discover the instance | `/llms.txt`, `/llms-full.txt`, `/skill.md`, `/.well-known/api-catalog`, `/openapi.json` |
| Create a database | `POST /databases`, optional `agent_key` and `first_document` |
| Inspect collections and field types | `GET {url}/describe` with `Authorization: Bearer <agent_token>` |
| Query or insert documents | `GET {url}/tasks?done=false` or `POST {url}/tasks` |
| Update safely | `PATCH {url}/tasks/{id}` with `If-Match` set to the last `_version`. Re-read on HTTP 412 |
| Receive change notifications | `GET {url}/events` via server-sent events |
| Export current documents | `GET {url}/export` |
| Manage access | Admin-only `POST {url}/keys` with `name`, `permissions` and optional collection `scope` |

For MCP, connect a Streamable HTTP client to `http://127.0.0.1:4317/mcp` and call `create_database`. For an existing database, configure a restricted Bearer header and pass its database ID to `describe_database`. The stdio adapter runs with `npm --silent run mcp` and reads `PERSIO_URL` and `PERSIO_TOKEN` from its environment. A remote agent needs an HTTPS deployment it can reach.

## Hand off ownership

1. Open `claim_url`. On the hosted service, create a workspace and save its private key or sign in with your existing key.
2. Review the database ID, document count and permissions. Select only the keys you want to keep. Check the initial agent key if that agent should continue working.
3. Confirm once. The original administrative credential and all unselected keys are revoked together. The link cannot be used again.

The console supports collections, document editing, activity, version restoration, scoped keys, export and account management. English is the default for the console, documentation, API, sign-in emails and billing. Select **FR** in the console to use French or **EN** to return to English. The browser remembers that choice. The French home page is at `/fr`.

## Hosted plans

| Monthly plan | USD | Databases | Active JSON | API calls per UTC calendar month |
| --- | ---: | ---: | ---: | ---: |
| Free | $0 | 5 | 50 MiB | 10,000 |
| Personal | $5 | 50 | 1 GiB | 100,000 |
| Developer | $19 | 500 | 5 GiB | 1,000,000 |

Hosted limits are shared across an account. Before handoff, each database has 5 MiB and 10,000 calls per month. Local mode allows 50 MiB per database. Incoming documents are limited to 64 KiB. Plan limits apply to active JSON. History and audit records need separate disk capacity. Stripe is optional and disabled by default.

## Hosted service

Devoile operates [Persio.dev](https://persio.devoile.net) for professional use. Review the [Terms of Service](https://persio.devoile.net/terms), [Privacy Policy](https://persio.devoile.net/privacy), [refund policy](https://persio.devoile.net/refunds) and [legal notice](https://persio.devoile.net/legal). The managed deployment uses the [workspace configuration](deploy/COOLIFY.md#production-with-workspace-keys). Use the same workspace key on another device. A Stripe email cannot recover a lost key.

## Deploy with Coolify

For an independent email-based installation, replace the operator information and policies, then use the Git repository with the **Docker Compose** build pack, branch `main`, base directory `/` and Compose location `/compose.coolify.yaml`. Route HTTPS to `app` on internal port 4317. Set `DOMAIN`, `SMTP_URL` and `EMAIL_FROM`. Coolify generates the database and session credentials. The [Coolify guide](deploy/COOLIFY.md) covers the domain, Stripe, backups and optional deployment from GitHub Actions.

## Develop and verify

- `npm run dev` starts the local development server. Stop the production build first.
- `npm run build` checks TypeScript and creates the console bundle.
- `npm test` exercises authentication, isolation, MCP, REST, persistence, the public site, quotas and simulated Stripe workflows.
- `sh deploy/preview.sh` builds an isolated Docker stack and runs a real PostgreSQL, HTTPS and email handoff test. Stop it with `sh deploy/preview.sh down`.

Read the [deployment guide](deploy/README.md) for the public origin, email, payments, backups and operating limits.
