# Deploy Persio.dev

**Operating the hosted workspace service?** Use [managed Stripe setup](COOLIFY.md#managed-stripe-subscriptions). The manual instructions below apply to separate email-based installations.

**Deploying on Coolify?** Follow the [Coolify guide](COOLIFY.md) and select `/compose.coolify.yaml`. Coolify handles HTTPS and routes traffic to the app. Use `sh deploy/preview.sh coolify` to test that definition locally.

The standalone `compose.yaml` stack runs one application process, PostgreSQL 17 and Caddy. Caddy is the only service with published production ports. The domain is a setting. No domain registration, DNS changes, charges or outgoing email are required for the local preview.

## Test a hosted installation on your machine

Use Docker Compose v2, Node.js 22.13+ and OpenSSL. Run from the repository root.

```sh
sh deploy/preview.sh
sh deploy/preview.sh down
```

This creates an isolated `.env.preview` and uses loopback ports 14080, 14437 and 14325. It builds the production image, runs PostgreSQL, captures email locally in Mailpit, verifies Caddy's local CA inside the test process and checks the public pages, the first write, email sign-in, ownership, key revocation, usage and logout. The test never installs a system certificate. The preview CA and credentials stay outside Git. Keep `.env.preview` while reusing its database volume. The down command stops the stack and keeps volumes.

## Deploy on a Linux host

1. Choose a hostname. Point DNS to the host, ensure any IPv6 record works and allow inbound TCP ports 80 and 443. Keep the database and app ports private.
2. Clone the repository. Set up a private environment file in a fresh checkout.

```sh
umask 077
cp -n .env.example .env
chmod 600 .env
openssl rand -hex 32
openssl rand -hex 32
```

3. Edit `.env` privately. Use different random values for the database password and session secret. Keep this file and backups in a secret manager.

| Setting | Value |
| --- | --- |
| `DOMAIN` | Actual public hostname only, without scheme or path. It controls HTTPS, canonical links, sitemap entries, agent URLs, claim links and Stripe returns. |
| `POSTGRES_PASSWORD` | First 64-character hexadecimal value. Changing it later also requires updating the PostgreSQL role. |
| `SESSION_SECRET` | Second random value. Rotating it invalidates all email codes and browser sessions. |
| `SMTP_URL` | SMTP transport URL, for example `smtps://user:password@mail.example.org:465`. Percent-encode credentials. |
| `EMAIL_FROM` | An address verified with your mail provider. Configure SPF, DKIM and DMARC for the sender. |
| `APP_ORIGINS` | Optional comma-separated browser origins without spaces or trailing slashes. This grants access to the SDK and Bearer API only. |
| `STRIPE_*` | Leave empty to run Free mode. Configure together as described below. |

4. Start and check the deployment. Set `ORIGIN` to the actual HTTPS origin.

```sh
docker compose up -d --build --wait --wait-timeout 180
docker compose ps
curl -fsS "$ORIGIN/healthz"
curl -fsS "$ORIGIN/llms.txt"
curl -fsS "$ORIGIN/sitemap.xml"
```

Check for `"hosted":true`, request a code at `/app` and test a claim using a new database. The initial request may wait for certificate issuance. Never use the preview overlay on a public host. Before a public launch, add service terms, privacy information and an operator contact for your jurisdiction, agree a retention policy and verify real mail delivery.

On a managed container host, run the image with `PUBLIC_URL=https://your-host`, `DATABASE_URL`, `SESSION_SECRET`, `SMTP_URL` and `EMAIL_FROM`. Use a private, backed-up PostgreSQL instance and encrypted connections for remote database traffic. Forward to port 4317. Set `TRUST_PROXY=1` only behind a single trusted proxy that overwrites forwarding headers and prevents direct connections. Set `PORT` to override the port. The local PGlite store is independent of the hosted database.

## Stripe subscriptions

Use separate deployments and PostgreSQL databases for sandbox and live data. The installer uses the [Prices API](https://docs.stripe.com/api/prices/create), [portal configuration](https://docs.stripe.com/api/customer_portal/configurations/create) and [webhook endpoints](https://docs.stripe.com/api/webhook_endpoints/create). It creates resources in the Stripe account associated with the supplied key. It never creates a charge.

1. With the public test hostname configured in `.env`, add a **test** secret key as `STRIPE_SECRET_KEY`. Use a key authorized for prices, products, billing portal configurations and webhook endpoints for setup. Run the following in a trusted checkout.

```sh
npm ci
npm run stripe:setup
docker compose up -d --build --wait
```

2. Setup reuses matching price lookup keys and a dedicated portal configuration. It creates a webhook at `https://<DOMAIN>/stripe/webhook`. It writes the following values to `.env` with private file permissions. An existing webhook requires its original signing secret from Stripe. If the domain changes, update the webhook and portal in Stripe and check the old endpoints before retiring them.

| Variable | Expected Stripe setting |
| --- | --- |
| `STRIPE_PRICE_PERSONAL` | Active USD 5.00 monthly recurring price, quantity 1 |
| `STRIPE_PRICE_DEVELOPER` | Active USD 19.00 monthly recurring price, quantity 1 |
| `STRIPE_PORTAL_CONFIGURATION` | Optional when using a manually configured portal. Setup enables invoices, payment methods, price switching with prorations and cancellation at period end. |
| `STRIPE_WEBHOOK_SECRET` | Signing secret for this origin and mode |

3. For manual setup, use snapshot events for `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `customer.subscription.paused`, `customer.subscription.resumed`, `invoice.paid` and `invoice.payment_failed`. Forward the raw body and Stripe-Signature header unchanged. Verify delivery in [Stripe Workbench](https://docs.stripe.com/webhooks). At runtime the key needs access to customers, prices, Checkout sessions, subscriptions and portal sessions. Limit runtime access after setup.
4. Sign in, subscribe to Personal using Stripe test mode, verify the invoice, switch to Developer, test a failed renewal and cancel. Check the portal, webhook deliveries and usage panel after each change. Only active and trialing subscriptions with recognized prices grant paid quotas. A downgrade preserves the data. Excess usage can block further writes or provisioning. The app verifies the current subscription through Stripe and deduplicates events in PostgreSQL.
5. Before real sales, confirm business activation, tax treatment, refund rules, prices, billing emails and terms with the operator. In the separate production checkout, use live credentials and run `npm run stripe:setup -- --live` followed by `docker compose up -d --build --wait`. Review the live configuration and webhook delivery. Never commit `.env`, signing secrets, client tokens or customer data.

## Backups and upgrades

Create an encrypted off-host backup schedule and enable point-in-time recovery where available. To create a manual database dump, run the following in the deployment directory.

```sh
umask 077
mkdir -p backups
dump="backups/persio-$(date -u +%Y%m%dT%H%M%SZ).dump"
docker compose exec -T db pg_dump -U persio -d persio -Fc > "$dump"
docker compose exec -T db pg_restore --list < "$dump" > /dev/null
```

Test restoration regularly in a **new, isolated** PostgreSQL database using `pg_restore --exit-on-error --no-owner --dbname="$EMPTY_RESTORE_URL" "$dump"`. Never point the test deployment at live SMTP or Stripe. Validate row counts and a read through a known test key. The console JSON export covers current documents only. A complete recovery requires PostgreSQL data and deployment secrets.

Back up before deploying a new commit. Review changes in [schema.sql](../server/schema.sql), run CI and test against a restored copy. Deploy with `docker compose up -d --build --wait`. Check health, subscription delivery and a read/write test. Keep the previous image and matching backup for rollback. Never remove the production volumes during routine upgrades.

## Operations and discoverability

- Keep a single app replica while SSE notifications and IP throttles are process-local. Anonymous creation is limited to 10 attempts per IP per hour. Add edge abuse controls and volume alerts before broad distribution. Watch latency, errors, database storage, mail rejections, webhook failures and backup freshness.
- History, soft-deleted documents, unclaimed databases and audit logs are retained. The API has no automatic purge policy for these. Set retention and deletion procedures before storing customer data. JSON exports stream in batches of 64 rows from a PostgreSQL cursor. A download occupies a connection until it ends. Load-test expected data sizes and concurrency before a production rollout.
- Validate `/`, `/fr`, `/docs`, `/docs/mcp` and `/pricing` on the real domain. Check canonical URLs, language alternates, JSON-LD, robots, sitemap, `/openapi.json`, `/llms.txt`, `/skill.md` and Markdown negotiation. Avoid caching private console, claim, API and billing routes at the edge.
- Submit the live sitemap through verified webmaster accounts and measure search coverage, referral traffic and real-user Core Web Vitals. Local timings only describe the tested machine. See [Google's guidance on AI search](https://developers.google.com/search/docs/fundamentals/ai-optimization-guide).
