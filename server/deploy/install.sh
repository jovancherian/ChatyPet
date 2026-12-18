#!/usr/bin/env bash
set -euo pipefail

# ChatyPet Ubuntu Server Installer / Updater (non-interactive, configurable via env vars)
APP_USER="${CHATYPET_USER:-chatypet}"
APP_DIR="${CHATYPET_INSTALL_DIR:-/opt/chatypet/server}"
DATA_DIR="${CHATYPET_DATA_DIR:-/var/lib/chatypet}"
ENV_DIR="${CHATYPET_ENV_DIR:-/etc/chatypet}"
BACKUP_DIR="${CHATYPET_BACKUP_DIR:-/var/backups/chatypet}"
NODE_BIN="${NODE_BIN:-$(command -v node || true)}"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SRC_SERVER_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"

echo "==> Checking prerequisites..."
if [[ -z "${NODE_BIN}" ]]; then
  echo "ERROR: node is not installed. Inspect Ubuntu and install Node.js >= 22.13.0 (recommended: Node 24 LTS) first." >&2
  exit 1
fi

NODE_VER="$("${NODE_BIN}" -v)"
echo "Found Node.js ${NODE_VER} at ${NODE_BIN}"
if ! "${NODE_BIN}" -e "const [maj, min] = process.versions.node.split('.').map(Number); if (maj < 22 || (maj === 22 && min < 13)) process.exit(1);"; then
  echo "ERROR: Node.js >= 22.13.0 is required for built-in node:sqlite (found ${NODE_VER})." >&2
  exit 1
fi

if [[ "$(id -u)" -ne 0 ]]; then
  echo "ERROR: Run this script as root or with sudo." >&2
  exit 1
fi

echo "==> Creating service user '${APP_USER}' (if missing)..."
if ! id -u "${APP_USER}" >/dev/null 2>&1; then
  useradd --system --no-create-home --shell /usr/sbin/nologin "${APP_USER}"
fi

echo "==> Preparing directories..."
mkdir -p "${APP_DIR}" "${DATA_DIR}" "${ENV_DIR}" "${BACKUP_DIR}"
chown "${APP_USER}:${APP_USER}" "${DATA_DIR}" "${BACKUP_DIR}"
chmod 0750 "${DATA_DIR}" "${BACKUP_DIR}"

echo "==> Syncing server files to ${APP_DIR}..."
if [[ "$(realpath "${SRC_SERVER_DIR}")" != "$(realpath "${APP_DIR}")" ]]; then
  rm -rf "${APP_DIR:?}/src" "${APP_DIR:?}/scripts" "${APP_DIR:?}/deploy"
  cp -a "${SRC_SERVER_DIR}/package.json" "${APP_DIR}/"
  if [[ -f "${SRC_SERVER_DIR}/package-lock.json" ]]; then
    cp -a "${SRC_SERVER_DIR}/package-lock.json" "${APP_DIR}/"
  fi
  cp -a "${SRC_SERVER_DIR}/src" "${APP_DIR}/"
  cp -a "${SRC_SERVER_DIR}/scripts" "${APP_DIR}/"
  cp -a "${SRC_SERVER_DIR}/deploy" "${APP_DIR}/"
fi

echo "==> Installing production dependencies..."
cd "${APP_DIR}"
if [[ -f "${APP_DIR}/package-lock.json" ]]; then
  npm ci --omit=dev
else
  npm install --omit=dev
fi
chown -R root:"${APP_USER}" "${APP_DIR}"
chmod -R a+rX "${APP_DIR}"

ENV_FILE="${ENV_DIR}/chatypet.env"
if [[ ! -f "${ENV_FILE}" ]]; then
  echo "==> Creating ${ENV_FILE} from template..."
  sed -e "s|/var/lib/chatypet/chatypet.db|${DATA_DIR}/chatypet.db|g" \
    "${APP_DIR}/deploy/chatypet.env.example" > "${ENV_FILE}"
  chown root:"${APP_USER}" "${ENV_FILE}"
  chmod 0640 "${ENV_FILE}"
else
  echo "==> Keeping existing ${ENV_FILE}"
fi

echo "==> Installing systemd unit files..."
sed \
  -e "s|User=chatypet|User=${APP_USER}|g" \
  -e "s|Group=chatypet|Group=${APP_USER}|g" \
  -e "s|/opt/chatypet/server|${APP_DIR}|g" \
  -e "s|/etc/chatypet/chatypet.env|${ENV_FILE}|g" \
  -e "s|/etc/chatypet|${ENV_DIR}|g" \
  -e "s|/var/lib/chatypet|${DATA_DIR}|g" \
  -e "s|/usr/bin/node|${NODE_BIN}|g" \
  "${APP_DIR}/deploy/chatypet-server.service" > /etc/systemd/system/chatypet-server.service

sed \
  -e "s|User=chatypet|User=${APP_USER}|g" \
  -e "s|Group=chatypet|Group=${APP_USER}|g" \
  -e "s|/opt/chatypet/server|${APP_DIR}|g" \
  -e "s|/etc/chatypet/chatypet.env|${ENV_FILE}|g" \
  -e "s|/var/lib/chatypet|${DATA_DIR}|g" \
  -e "s|/var/backups/chatypet|${BACKUP_DIR}|g" \
  -e "s|/usr/bin/node|${NODE_BIN}|g" \
  "${APP_DIR}/deploy/chatypet-backup.service" > /etc/systemd/system/chatypet-backup.service

cp -a "${APP_DIR}/deploy/chatypet-backup.timer" /etc/systemd/system/chatypet-backup.timer

systemctl daemon-reload
systemctl enable chatypet-server.service chatypet-backup.timer
systemctl restart chatypet-server.service
systemctl start chatypet-backup.timer

echo "==> Deployment complete. Check status with:"
echo "    systemctl status chatypet-server"
echo "    curl -s http://127.0.0.1:3847/healthz"
