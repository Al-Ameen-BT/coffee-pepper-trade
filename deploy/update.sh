#!/usr/bin/env bash
set -Eeuo pipefail

# Routine release: pull, build, back up MySQL, add new tables/columns, restart.
# Never seeds, resets or clears the database.
# Usage: bash deploy/update.sh [--no-pull]

cd "$(dirname "${BASH_SOURCE[0]}")/.."

fail() { echo "ERROR: $*" >&2; exit 1; }

STAGE="No database change was made and the running app was not restarted."
trap 'echo "ERROR: Update stopped at line ${LINENO}. ${STAGE}" >&2' ERR

[ -f .env ] || fail ".env is missing. For a new server run deploy/deploy.sh; otherwise restore the original .env."

if [ "${1:-}" != "--no-pull" ]; then
    # One update at a time; the lock is kept across the exec below
    exec 9>.git/update.lock
    flock -n 9 || fail "Another update is already running."
    PREVIOUS_COMMIT=$(git rev-parse HEAD)
    export PREVIOUS_COMMIT
    # Older deploy scripts rewrote these two tracked files, which blocks git pull
    git checkout -- prisma/schema.prisma package-lock.json
    echo "==> Pulling the latest code..."
    git pull --ff-only origin main
    # Continue with the version of this script that was just pulled
    exec bash deploy/update.sh --no-pull
fi

set -a
# shellcheck disable=SC1091
source .env
set +a
[[ "${DATABASE_URL:-}" == mysql://* ]] || fail "DATABASE_URL in .env is not a mysql:// URL."

SCHEMA=prisma/schema.mysql.prisma

# Build first, so a broken build stops here with the database untouched
echo "==> Installing dependencies and building..."
npm ci --include=dev --legacy-peer-deps --no-audit --no-fund
npx prisma generate --schema "${SCHEMA}"
npm run build

echo "==> Backing up the database..."
umask 077
BACKUP_DIR="${BACKUP_DIR:-$HOME/uzhunnungal-backups}"
mkdir -p "${BACKUP_DIR}"
MYSQL_CNF=$(mktemp)
BACKUP_PART="${BACKUP_DIR}/.incomplete.sql.gz"
trap 'rm -f "${MYSQL_CNF}" "${BACKUP_PART}"' EXIT
# The password goes in a private temporary file, not on the command line
DB_NAME=$(node -e '
const u = new URL(process.env.DATABASE_URL);
const q = (v) => JSON.stringify(decodeURIComponent(v));
require("fs").writeFileSync(process.argv[1],
  `[client]\nhost=${q(u.hostname)}\nport=${u.port || 3306}\nuser=${q(u.username)}\npassword=${q(u.password)}\n`);
console.log(decodeURIComponent(u.pathname.slice(1)));
' "${MYSQL_CNF}")
# shortcut: backups are kept forever on this server, add pruning and an off-server copy when disk gets tight
BACKUP_FILE="${BACKUP_DIR}/${DB_NAME}-$(date +%Y%m%d-%H%M%S).sql.gz"
mysqldump --defaults-extra-file="${MYSQL_CNF}" --single-transaction --no-tablespaces "${DB_NAME}" | gzip > "${BACKUP_PART}"
[[ "$(gunzip -c "${BACKUP_PART}" | tail -n 1)" == *"Dump completed"* ]] || fail "The backup is incomplete. ${STAGE}"
# Only a complete backup gets a real name, so the newest file is always safe to restore
mv "${BACKUP_PART}" "${BACKUP_FILE}"
echo "==> Backup saved: ${BACKUP_FILE}"

# Without --accept-data-loss Prisma refuses any change that would drop data;
# /dev/null stops it from offering to go ahead anyway.
STAGE="The app was not restarted. Database backup: ${BACKUP_FILE}"
echo "==> Updating database tables (existing records are kept)..."
npx prisma db push --schema "${SCHEMA}" --skip-generate < /dev/null

STAGE="The tables are updated but the new version is not running properly. Database backup: ${BACKUP_FILE}"
echo "==> Restarting the app..."
# A plain restart keeps the old .env values, even with --update-env
pm2 delete uzhunnungal-traders > /dev/null 2>&1 || true
pm2 start ecosystem.config.cjs 9>&-
pm2 save

PORT=$(node -p 'require("./ecosystem.config.cjs").apps[0].env.PORT')
if ! curl --fail --silent --show-error --max-time 5 --retry 15 --retry-delay 2 --retry-connrefused \
    -H "X-Forwarded-Proto: https" "http://127.0.0.1:${PORT}/api/health"; then
    cat >&2 <<MSG
ERROR: The new version did not pass its health check. ${STAGE}
  See why:             pm2 logs uzhunnungal-traders
  Go back to old code: git checkout ${PREVIOUS_COMMIT:-<previous commit>} && npm ci --include=dev --legacy-peer-deps \\
                         && npx prisma generate --schema ${SCHEMA} && npm run build && pm2 restart uzhunnungal-traders
  The old code works with the updated tables, so the database does not need restoring.
MSG
    exit 1
fi
echo
echo "==> Update complete: $(git rev-parse --short HEAD 2>/dev/null || true). All existing data kept."
