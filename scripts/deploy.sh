#!/usr/bin/env bash
# Deploy to production (rzl.sachytynec.cz) in the safe order:
#   1. types + tests  2. backup of the production DB  3. DB migrations  4. build  5. Worker + assets
# Migrations go before the code, so the new code never runs against an old schema.  npm run deploy
source "$(dirname "$0")/cf.sh"
echo "▶ 1/5 kontrola typů a testy"
npm run check --silent
npm test --silent
echo "▶ 2/5 záloha produkční databáze"
bash scripts/backup-local.sh
echo "▶ 3/5 migrace databáze"
W d1 migrations apply rzl-db --remote
echo "▶ 4/5 build"
npm run build --silent
echo "▶ 5/5 nasazení"
W deploy
echo "✔ Nasazeno: https://rzl.sachytynec.cz"
