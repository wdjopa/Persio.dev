#!/bin/sh
# Local integration test. Isolate the credentials, certificates and data from production.
set -eu
cd "$(dirname "$0")/.."
umask 077
if [ ! -e .env.preview ]; then
  (
    set -C
    cat > .env.preview <<ENV
DOMAIN=localhost:14437
SESSION_SECRET=$(openssl rand -hex 32)
POSTGRES_PASSWORD=$(openssl rand -hex 32)
SMTP_URL=smtp://smtp:1025
EMAIL_FROM=Persio <test@example.test>
HTTP_BIND=127.0.0.1:14080
HTTPS_BIND=127.0.0.1:14437
ENV
  )
fi
preview_compose() {
  env -u DOMAIN -u SESSION_SECRET -u POSTGRES_PASSWORD -u SMTP_URL -u EMAIL_FROM -u HTTP_BIND -u HTTPS_BIND \
    -u APP_ORIGINS -u STRIPE_SECRET_KEY -u STRIPE_WEBHOOK_SECRET -u STRIPE_PRICE_PERSONAL \
    -u STRIPE_PRICE_DEVELOPER -u STRIPE_PORTAL_CONFIGURATION \
    docker compose --env-file .env.preview -p persio-preview -f compose.yaml -f deploy/preview.yaml "$@"
}
if [ "${1:-}" = down ]; then
  preview_compose down
  exit
fi
preview_compose up -d --build --wait --wait-timeout 120
preview_compose cp proxy:/data/caddy/pki/authorities/local/root.crt .env.preview-ca.crt
NODE_EXTRA_CA_CERTS="$PWD/.env.preview-ca.crt" node deploy/smoke.mjs
