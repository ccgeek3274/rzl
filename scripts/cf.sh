# Shared by the scripts: Cloudflare token from ~/.cloudflare/credentials, wrangler without the proxy variables.
set -euo pipefail
cd "$(dirname "$0")/.."
if [ -z "${CLOUDFLARE_API_TOKEN:-}" ]; then
  # shellcheck disable=SC1090
  source ~/.cloudflare/credentials
  export CLOUDFLARE_API_TOKEN
fi
W() { env -u https_proxy -u HTTPS_PROXY -u http_proxy -u HTTP_PROXY npx wrangler "$@"; }
