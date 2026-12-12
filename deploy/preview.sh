#!/bin/sh
# Local integration tests only. Keep both previews isolated from production.
set -eu
cd "$(dirname "$0")/.."
umask 077
variant=standalone
config=compose.yaml
overlay=deploy/preview.yaml
project=persio-preview
settings=.env.preview
if [ "${1:-}" = coolify ]; then
  shift
  variant=coolify
  config=compose.coolify.yaml
  overlay=deploy/preview-coolify.yaml
  project=persio-coolify-preview
  settings=.env.preview-coolify
fi
case "${1:-}" in
  ""|down) ;;
  *) echo 'Usage: sh deploy/preview.sh [coolify] [down]' >&2; exit 2 ;;
esac
if [ ! -e "$settings" ]; then
  (
    set -C
    {
      if [ "$variant" = coolify ]; then
        # Simulate the two credentials that Coolify generates for this resource.
        echo DOMAIN=localhost:14438
        echo SERVICE_PASSWORD_64_SESSION="$(openssl rand -hex 32)"
        echo SERVICE_PASSWORD_64_POSTGRES="$(openssl rand -hex 32)"
      else
        echo DOMAIN=localhost:14437
        echo SESSION_SECRET="$(openssl rand -hex 32)"
        echo POSTGRES_PASSWORD="$(openssl rand -hex 32)"
        echo HTTP_BIND=127.0.0.1:14080
        echo HTTPS_BIND=127.0.0.1:14437
      fi
      echo SMTP_URL=smtp://smtp:1025
      echo 'EMAIL_FROM=Persio <test@example.test>'
    } > "$settings"
  )
fi
preview_compose() {
  env -u DOMAIN -u SESSION_SECRET -u POSTGRES_PASSWORD -u SMTP_URL -u EMAIL_FROM -u HTTP_BIND -u HTTPS_BIND \
    -u SERVICE_PASSWORD_64_SESSION -u SERVICE_PASSWORD_64_POSTGRES \
    -u APP_ORIGINS -u STRIPE_SECRET_KEY -u STRIPE_WEBHOOK_SECRET -u STRIPE_PRICE_PERSONAL \
    -u STRIPE_PRICE_DEVELOPER -u STRIPE_PORTAL_CONFIGURATION \
    docker compose --env-file "$settings" -p "$project" -f "$config" -f "$overlay" "$@"
}
if [ "${1:-}" = down ]; then
  preview_compose down
  exit
fi
preview_compose up -d --build --wait --wait-timeout 120
preview_compose cp proxy:/data/caddy/pki/authorities/local/root.crt "$settings-ca.crt"
export NODE_EXTRA_CA_CERTS="$PWD/$settings-ca.crt"
node deploy/smoke.mjs "$variant"
if [ "$variant" = coolify ]; then
  node deploy/check-origin.mjs https://localhost:14438
fi
