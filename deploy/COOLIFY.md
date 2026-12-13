# Deploy Persio.dev on Coolify

[Lire en français](COOLIFY.fr.md)

Use a **Git application with Docker Compose**. [The Coolify definition](../compose.coolify.yaml) runs the app and PostgreSQL 17. Coolify handles HTTPS and routes traffic to the app. The separate `compose.yaml` includes Caddy for standalone hosts.

## Production with workspace keys

For the Devoile service behind host Caddy, choose `/compose.production.yaml`. Set `PUBLIC_URL` to the external HTTPS origin. The local Caddy route points to `127.0.0.1:14317`. The app and database use the two generated secrets described below. Keep the existing resource UUID, password, session secret and historical volume name when promoting an existing deployment. Take a PostgreSQL backup first. Existing workspace keys and sessions continue to work. A separate email-based installation is documented below.

### Managed Stripe subscriptions

In the application’s **Environment Variables**, enable runtime access and disable build-time access for both Stripe secrets. Enter them only there. Leave them empty to serve Free workspaces. When using an eligible Stripe account authorized to sell the service, set `STRIPE_SECRET_KEY` to its live secret key or a restricted key with the required permissions. Test keys are rejected on this deployment. Never send a secret to a browser or place it in Git. Stripe-hosted Checkout does not require a publishable key.

- For a new installation leave `STRIPE_WEBHOOK_SECRET` blank. On redeployment the server creates or reuses the two monthly USD prices, a billing portal and the event endpoint at `https://<host>/stripe/webhook`. It stores a newly issued webhook secret encrypted with a key derived from the session secret. Keep this secret and the PostgreSQL backup together under separate access controls.
- If the exact endpoint already exists and its signing secret is unavailable in the database, set `STRIPE_WEBHOOK_SECRET` to its matching signing secret from Stripe Workbench. Supply that value again after a rotation. Preserve the active endpoint and select the snapshot events listed in the [Stripe guide](README.md#stripe-subscriptions).
- **Redeploy** after saving. Setup needs access to products, prices, portal configurations and webhook endpoints. Runtime operations need customers, subscriptions, Checkout and portal sessions. No payment is created at startup. Verify that logs report `Stripe subscriptions ready.` and test a signed event delivery. If setup fails, checkout stays unavailable. Review server logs, resolve the reported problem and redeploy.
- The owner confirms business use and the terms before each new checkout. The signed webhook refreshes subscription state from Stripe. A customer can change plans, view invoices, update payment details or cancel at period end under **Account & billing**. Support must verify and process valid refunds in Stripe. Plan changes can create prorations. Ensure the seller’s tax, invoicing, legal disclosure and payout settings are correct before enabling sales. This integration does not file tax returns.

## 1. Create the application

Select the intended team, project and environment in Coolify, then choose **New Resource** and the public Git repository option. Enter these settings and load the Compose file. See [Coolify's Docker Compose guide](https://coolify.io/docs/applications/builds/docker-compose).

| Field | Value |
| --- | --- |
| Repository | `https://github.com/wdjopa/Persio.dev` |
| Branch | `main` |
| Build Pack | `Docker Compose` |
| Base Directory | `/` |
| Docker Compose Location | `/compose.coolify.yaml` |
| Raw deployment | Off |
| Connect to predefined network | Off |
| Service with a public domain | `app` |
| Domain entry | `https://persio.dev:4317` if you control and route `persio.dev` |

Replace the example hostname with your own. Point its DNS records to the proxy server. The suffix `:4317` selects the app's internal HTTP port. Users, agents and Stripe use the public HTTPS address without that suffix. Leave the database domain empty. Keep ports 4317 and 5432 private. See [domain routing](https://coolify.io/docs/core/networking/domains).

## 2. Configure runtime variables

Set these three values in Coolify to start with the Free plan. Keep credentials in the runtime settings and a private secret manager. Keep them out of Git and build arguments.

| Variable | Value |
| --- | --- |
| `DOMAIN` | Same hostname as the app route, e.g. `persio.dev`, without scheme, port or trailing slash |
| `SMTP_URL` | Provider transport URL, e.g. `smtps://user:password@smtp.example.org:465`. Percent-encode special characters in credentials. |
| `EMAIL_FROM` | A sender verified by the mail provider, e.g. `Persio <login@persio.dev>` if configured |

Check that Coolify has generated two independent 64-character values after loading the definition. If the installed version leaves either blank, use a unique value from `openssl rand -hex 32` for each one.

- `SERVICE_PASSWORD_64_POSTGRES` sets the database password and connection URL. Preserve it across deployments. Rotate the database role and connection setting together.
- `SERVICE_PASSWORD_64_SESSION` signs sessions and login codes. Rotating it signs everyone out.

The Compose file derives `PUBLIC_URL` from `DOMAIN`, builds `DATABASE_URL` on the resource network and configures one trusted proxy. For third-party browser apps, set `APP_ORIGINS` to a comma-separated list of allowed HTTPS origins with no spaces. Leave it empty to start.

## 3. Deploy and verify

Select **Deploy**. Check the deployment log and verify that both services become healthy. The [Dockerfile](../Dockerfile) checks `/healthz` with Node, which runs a PostgreSQL query through the app. No additional HTTP client is required in the image. See [Coolify health checks](https://coolify.io/docs/applications/configuration/health-checks).

From the repository on a machine with Node.js 22.13+, replace the example origin and run the read-only verification script.

```sh
node deploy/check-origin.mjs https://persio.dev
```

This checks public pages, canonical URLs, sitemap, OpenAPI, agent discovery, console headers and MCP tool discovery. It does not create accounts or databases. On staging, verify a real email sign-in at `/app` and claim a new agent database.

To test locally without Coolify, run the following commands. The test adds a temporary loopback proxy and Mailpit on ports 14438 and 14326. Local certificates and preview credentials are ignored by Git.

```sh
node deploy/check-coolify.mjs
sh deploy/preview.sh coolify
sh deploy/preview.sh coolify down
```

## 4. Enable billing

Leave every Stripe value empty for Free mode. Use a separate staging hostname, PostgreSQL volume and Stripe test credentials before going live.

In a private checkout follow the [Stripe setup guide](README.md#stripe-subscriptions) through `npm run stripe:setup`. The installer reads `DOMAIN` and `STRIPE_SECRET_KEY` from the local `.env` file. It prepares the monthly Personal (USD 5) and Developer (USD 19) prices, a dedicated customer portal and the webhook at `https://<domain>/stripe/webhook`. Copy the following values into Coolify's private runtime settings and redeploy from Coolify.

- `STRIPE_SECRET_KEY`
- `STRIPE_WEBHOOK_SECRET`
- `STRIPE_PRICE_PERSONAL`
- `STRIPE_PRICE_DEVELOPER`
- `STRIPE_PORTAL_CONFIGURATION`

Verify checkout, plan switching, failed payments, invoices, cancellation and webhook delivery. Live setup requires separate production credentials and the explicit command `npm run stripe:setup -- --live` in the private production checkout.

## 5. Connect GitHub Actions

Automatic deployment requests are optional and disabled by default. [CI](../.github/workflows/ci.yml) tests both Docker variants on each push and pull request. To request deployments after a successful push to `main`, complete these steps.

1. Disable Coolify's native deploy-on-push for the application to avoid duplicate deployments. Enable API access if needed.
2. On the production resource copy **Webhooks → Deploy Webhook (auth required)**. Use the HTTPS URL for a single application UUID. Create a Coolify token restricted to the `deploy` permission. See [deploy webhooks](https://coolify.io/docs/core/automation/deploy-webhooks).
3. In the GitHub repository settings create the `production` environment, restrict deployments to `main` and set the environment secrets `COOLIFY_DEPLOY_WEBHOOK` and `COOLIFY_TOKEN`.
4. Under **Settings → Secrets and variables → Actions → Variables**, set the **repository variable** `COOLIFY_AUTO_DEPLOY` to `true`. Remove it or set it to `false` to pause requests.

The job checks that the tested commit is still at the head of `main`, then asks Coolify to queue a deployment. Check the deployed commit and final status under **Deployments** and run the public verification script. If the API is private, use a trusted runner with network access or deploy manually.

## 6. Back up and operate the service

The `postgres` volume persists across deployments of the same resource. Keep the resource and its volume when updating. A new resource has separate storage. The local PGlite database stays on the development machine.

Schedule off-host backups of the `persio` database. Enable [Coolify database backups](https://coolify.io/docs/databases/backups) if available for the resource and test a restore. Otherwise use an external schedule. To create a manual backup on the Docker host, set `DB_CONTAINER` to the actual PostgreSQL container for this resource.

```sh
umask 077
mkdir -p backups
dump="backups/persio-$(date -u +%Y%m%dT%H%M%SZ).dump"
docker exec "$DB_CONTAINER" pg_dump -U persio -d persio -Fc > "$dump"
docker exec -i "$DB_CONTAINER" pg_restore --list < "$dump" > /dev/null
```

Encrypt and copy the backups off-host. Regularly restore a copy into an isolated database. Review migrations and verify a backup before updating or rolling back.

Keep one app replica while notifications and rate limits use process-local state. Monitor storage, uptime, SMTP delivery and Stripe events. Before commercial launch, finalize service terms, privacy, retention and operator contact details. Verify the public domain in webmaster tools and submit the live sitemap.

## Isolated preview without an email provider

For a test deployment, use a separate Coolify application with `/compose.preview.yaml` and set `PUBLIC_URL` to its external HTTPS origin without a trailing slash. Use the same routing and generated secrets as in the production instructions. This runs PostgreSQL on a dedicated volume. Keep test data separate from production. Never point either service at the other service's database.

Only this explicit preview enables workspace keys. At `/app`, create a workspace and save its private key in a password manager before signing in. The server stores a hash and cannot recover lost keys. To return on another device, use the existing key. Open an agent's private claim link to review and accept the database. Preview accounts have a reserved internal identifier under `preview.invalid`, no mail delivery and no payments. Use the database export before retiring the preview. Production uses verified email accounts and a separate volume.

If a host-managed Caddy already serves this machine, use that proxy for HTTPS. The preview publishes its HTTP listener on the host loopback interface only. Reserve `127.0.0.1:14317` for one preview and use Docker Engine 28 or newer. PostgreSQL stays on the private Compose network. Add the following site to the existing Caddyfile, replacing the example hostname with the one in `PUBLIC_URL`. Validate the file and gracefully reload the active Caddy service. Leave other hostnames and existing listeners intact.

```caddyfile
preview.example.org {
    reverse_proxy 127.0.0.1:14317
}
```
