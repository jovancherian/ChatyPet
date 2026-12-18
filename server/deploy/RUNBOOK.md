# ChatyPet Server — Ubuntu + Tailscale Serve Deployment Runbook

> **Architecture:** Node.js (`ws` + built-in `node:sqlite` in WAL mode) bound strictly to `127.0.0.1:3847`, exposed privately to your tailnet via **Tailscale Serve (`wss://`)** with zero public port forwarding.

---

## 1. Prerequisites on Ubuntu Server (via Tailscale SSH)

SSH into the Ubuntu server over Tailscale:

```bash
ssh <admin-user>@<ubuntu-tailscale-hostname>
```

### Inspect Node.js Version First (Do Not Assume)
`node:sqlite` requires **Node.js >= 22.13.0** (recommended: **Node 24 LTS** matching Windows dev `24.19.0`).

```bash
node -v
```

If `node` is missing or older than `22.13.0`, install Node 24 LTS (official NodeSource repo):

```bash
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
sudo apt-get install -y nodejs
node -v
```

Verify Tailscale is installed, connected, and MagicDNS + HTTPS certificates are enabled in your Tailscale Admin Console (`DNS -> MagicDNS` and `HTTPS Certificates`):

```bash
tailscale status
```

---

## 2. Firewall Hardening (UFW — Private Tailnet Only)

Ensure no WebSocket port is exposed on the public LAN/WAN interface, and restrict SSH to Tailscale if desired:

```bash
# Default deny inbound
sudo ufw default deny incoming
sudo ufw default allow outgoing

# Allow SSH strictly over Tailscale (verify Tailscale SSH works BEFORE removing any LAN rule!)
sudo ufw allow in on tailscale0 to any port 22 proto tcp

# Do NOT open port 3847 publicly or even on tailscale0 when using Tailscale Serve to 127.0.0.1:3847
sudo ufw enable
sudo ufw status verbose
```

---

## 3. Deploy Server Files & Systemd Service

Copy the `server/` directory from your repo to the Ubuntu machine (replace placeholders with your actual values):

```bash
rsync -avz --exclude node_modules --exclude data ./server/ <admin-user>@<ubuntu-tailscale-hostname>:/tmp/chatypet-server/
```

On the Ubuntu server, fix any CRLF endings if copied from Windows, and run the installer:

```bash
sudo sed -i 's/\r$//' /tmp/chatypet-server/deploy/*.sh /tmp/chatypet-server/deploy/*.service /tmp/chatypet-server/deploy/*.timer /tmp/chatypet-server/deploy/*.example
sudo chmod +x /tmp/chatypet-server/deploy/install.sh /tmp/chatypet-server/deploy/backup-db.sh
sudo /tmp/chatypet-server/deploy/install.sh
```

> **Adjustable paths/names:** Override `CHATYPET_USER`, `CHATYPET_INSTALL_DIR`, `CHATYPET_DATA_DIR`, `CHATYPET_ENV_DIR`, or `CHATYPET_BACKUP_DIR` before running `install.sh` if you prefer non-default locations.

Verify the systemd service is running without an interactive shell:

```bash
sudo systemctl status chatypet-server --no-pager
sudo journalctl -u chatypet-server -n 50 --no-pager
curl -s http://127.0.0.1:3847/healthz
```

Expected `/healthz` output:
```json
{"ok":true,"status":"healthy","db":"ok","uptimeSec":5,"activeUsers":0,"activeSockets":0}
```

---

## 4. Provision Two Users & Bearer Tokens

Run the provisioning CLI as the `chatypet` user (or root) against the production database:

```bash
sudo -u chatypet node /opt/chatypet/server/scripts/provision-users.js \
  --db /var/lib/chatypet/chatypet.db \
  --seed-pair \
  --user-a user_jovan --name-a "Jovan" \
  --user-b user_friend --name-b "Friend"
```

Save each user's `cp_live_...` token securely (only SHA-256 hashes are stored in SQLite). Deliver each token privately to its owner to paste into ChatyPet **Server Settings**.

### Token Management (Rotate / Revoke)

- List users and token IDs:
  ```bash
  sudo -u chatypet node /opt/chatypet/server/scripts/provision-users.js --db /var/lib/chatypet/chatypet.db --list
  ```
- Revoke a compromised token (immediately disconnects active sessions on next heartbeat/send):
  ```bash
  sudo -u chatypet node /opt/chatypet/server/scripts/provision-users.js --db /var/lib/chatypet/chatypet.db --revoke-token <tok_...>
  ```
- Issue a replacement token (optionally revoking old tokens for that user):
  ```bash
  sudo -u chatypet node /opt/chatypet/server/scripts/provision-users.js --db /var/lib/chatypet/chatypet.db --issue-token user_jovan --revoke-existing --label laptop-2026
  ```

---

## 5. Configure Tailscale Serve (`wss://`)

Expose `http://127.0.0.1:3847` privately to your tailnet over TLS using **Tailscale Serve** (no Caddy/Nginx needed, zero public port forwarding):

```bash
sudo tailscale serve --bg http://127.0.0.1:3847
sudo tailscale serve status
```

> Note: On older Tailscale CLI versions, use `sudo tailscale serve https / http://127.0.0.1:3847` (or check `tailscale serve --help`). Verify `tailscale serve status` shows your MagicDNS hostname `https://<ubuntu-host>.<tailnet>.ts.net` proxying to `http://127.0.0.1:3847` with **no** Funnel enabled. Never run `tailscale funnel` (Funnel exposes services to the public internet).

Your client WebSocket URL will be:
```text
wss://<ubuntu-host>.<tailnet>.ts.net/ws
```

---

## 6. Connection & Health Verification

From either Windows client (connected to the same Tailscale tailnet):

1. Check the TLS health endpoint:
   ```powershell
   curl.exe -s https://<ubuntu-host>.<tailnet>.ts.net/healthz
   ```
   Confirm `{"ok":true,"status":"healthy","db":"ok",...}`.
2. Open **ChatyPet -> Tray -> Server Settings...**:
   - Mode: **WebSocket Server**
   - Server URL: `wss://<ubuntu-host>.<tailnet>.ts.net/ws`
   - Auth Token: paste your `cp_live_...` token
   - Save & Connect; verify Tray tooltip changes to `ChatyPet — Connected (...)`.

---

## 7. Database Backups & Restore

- Automated daily online backups are installed via `chatypet-backup.timer` using `node:sqlite`'s safe `backup()` API (no downtime, safe under WAL mode).
- Check backup timer & logs:
  ```bash
  systemctl list-timers chatypet-backup.timer
  sudo journalctl -u chatypet-backup -n 20 --no-pager
  ls -la /var/backups/chatypet
  ```
- Manual backup on demand:
  ```bash
  sudo systemctl start chatypet-backup.service
  ```
- Restore from backup:
  ```bash
  sudo systemctl stop chatypet-server
  sudo rm -f /var/lib/chatypet/chatypet.db-wal /var/lib/chatypet/chatypet.db-shm
  sudo cp /var/backups/chatypet/chatypet-<timestamp>.db /var/lib/chatypet/chatypet.db
  sudo chown chatypet:chatypet /var/lib/chatypet/chatypet.db
  sudo systemctl start chatypet-server
  ```
