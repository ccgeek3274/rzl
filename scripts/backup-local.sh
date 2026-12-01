#!/usr/bin/env bash
# Production database → ~/rzl-backups/rzl-db-<time>.sql (outside the repo: player data).  npm run backup
source "$(dirname "$0")/cf.sh"
DIR="${RZL_BACKUP_DIR:-$HOME/rzl-backups}"
mkdir -p "$DIR"
FILE="$DIR/rzl-db-$(date -u +%Y-%m-%dT%H-%M-%SZ).sql"
W d1 export rzl-db --remote --output "$FILE" >/dev/null
echo "Záloha: $FILE ($(du -h "$FILE" | cut -f1))"
