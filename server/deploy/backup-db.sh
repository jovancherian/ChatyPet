#!/usr/bin/env bash
set -euo pipefail

APP_DIR="${CHATYPET_INSTALL_DIR:-/opt/chatypet/server}"
ENV_FILE="${CHATYPET_ENV_FILE:-/etc/chatypet/chatypet.env}"
BACKUP_DIR="${CHATYPET_BACKUP_DIR:-/var/backups/chatypet}"
KEEP_DAYS="${CHATYPET_BACKUP_KEEP_DAYS:-14}"
NODE_BIN="${NODE_BIN:-$(command -v node || true)}"

if [[ -f "${ENV_FILE}" ]]; then
  set -a
  # shellcheck disable=SC1090
  source "${ENV_FILE}"
  set +a
fi

DB_PATH="${DB_PATH:-/var/lib/chatypet/chatypet.db}"
if [[ ! -f "${DB_PATH}" ]]; then
  echo "No database file found at ${DB_PATH}; skipping backup."
  exit 0
fi

mkdir -p "${BACKUP_DIR}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT_FILE="${BACKUP_DIR}/chatypet-${STAMP}.db"

"${NODE_BIN}" "${APP_DIR}/scripts/provision-users.js" --db "${DB_PATH}" --backup "${OUT_FILE}"
chmod 0600 "${OUT_FILE}"

# Prune backups older than KEEP_DAYS
find "${BACKUP_DIR}" -maxdepth 1 -type f -name 'chatypet-*.db' -mtime "+${KEEP_DAYS}" -delete
echo "Backup verified: ${OUT_FILE}"
