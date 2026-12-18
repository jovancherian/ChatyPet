# ChatyPet — Architecture & Backend Handoff Specification

> **Purpose:** This document gives a fresh backend engineering agent complete technical context on the **ChatyPet** desktop application, its current frontend/Electron codebase, and the exact requirements and integration contracts needed to build the self-hosted **WebSocket + SQLite** messaging backend on **Ubuntu Server over Tailscale**.
>
> **Important Rule on Accuracy:** Throughout this document, **Existing** describes verified code currently present in this repository, while **Proposed** describes designs that do **not** yet exist and are recommended for the backend / transport integration phase.

---

## 1. Project Overview

**ChatyPet** (`chatypet` v`0.1.0`, packaged as Windows portable executable `ChatyPet.exe`) is a low-distraction 1:1 desktop companion communicator inspired by OpenAI's Codex Pet / Codex Pad experience. Instead of sending prompts to an AI coding agent, messages typed into the desktop pet overlay are intended to be delivered directly to a single friend's ChatyPet instance through a self-hosted **WebSocket + SQLite** relay server.

The architecture consists of two parts:
1. **Desktop Client (Existing UI/UX Preview, Electron on Windows x64):** Transparent, always-on-top desktop pet with articulated vector animations, click-through overlay management, compose pill, status/message cards, and system tray controls. Currently runs offline using `MockTransport` (`src/main/transport/mockTransport.js`).
2. **Relay Backend (Not Yet Implemented — Your Task):** A self-hosted **WebSocket server + SQLite** message store running on a friend-managed **Ubuntu Linux server**, reachable over a **Tailscale** tailnet (`wss://` or Tailscale-secured WebSocket) and administered remotely via **SSH**.

No cloud-hosted messaging APIs, third-party SaaS brokers, or Microsoft Teams integrations are used.

---

## 2. Product Vision and User Experience

ChatyPet aims to sit unobtrusively on screen corners while users code or work in other apps, providing lightweight playful feedback for 1:1 presence and messaging:

- **Non-distracting overlay:** Transparent, frameless `376×364` window (`WINDOW_W × WINDOW_H`) with dynamic `setIgnoreMouseEvents(true, { forward: true })` so clicks pass cleanly through empty regions to underlying windows.
- **Unrestricted screen placement:** Clamping uses the mascot silhouette's inset bounds rather than outer transparent window margins, allowing the pet to rest flush against any display corner (including over taskbar areas) and move smoothly across multi-monitor setups.
- **Expressive companion feedback tied to messaging lifecycle:**
  - Resting quietly when idle (`idle` subtle float & blink).
  - Greeting hop (`hover`) when cursor enters the mascot hitbox (`~600 ms` crouch -> arms-up jump -> settle) and startled spark reaction (`poke`) on short click.
  - Looking downward at the compose bar (`typing`) while drafting a message.
  - Opening a mini-laptop (`working`) while sending a message or while the friend is typing (`chat:friend-typing` with `{ isTyping: true }`).
  - Jumping happily (`celebrate`) when an incoming reply arrives (`chat:incoming`), revealing an unread badge (`1`) on the dock chevron and a floating message card above the mascot.

---

## 3. Current Project Status

| Area | Status | Notes |
| :--- | :--- | :--- |
| Mascot Vector Rendering & Animations | **Implemented** | Continuous HiDPI Canvas2D Bezier rendering (`palette.js`, `sprites.js`, `renderer.js`, `stateMachine.js`), `0.78` scale (`112×136` stage). Includes 9 animation states and hover/limb parity passes. |
| Overlay Window, Tray & Free Dragging | **Implemented** | `376×364` transparent always-on-top `BrowserWindow`, multi-monitor clamping (`windowBounds.js`), `125 Hz` (`8 ms`) pointer-captured drag loop, context menu & tray simulation items. |
| UI Chrome (Cards, Dock, Compose Pill) | **Implemented** | Top `#status-card`, `#dock` (`compose`, `voice`, chevron toggle with badge), `#compose-bar` (maxlength `2000`, `Enter`/`Esc`), `#quick-strip` emoji chips. |
| Voice Notes (`voice-btn` / `voice-pill`) | **Placeholder UI Only** | Toggling `#voice-btn` shows `#voice-pill` reading `"Voice notes coming in Task 3"`; no audio capture or binary transport exists. |
| Offline Preview Transport | **Implemented** | `MockTransport` in `src/main/transport/mockTransport.js`; sends messages locally to nowhere unless `"Auto-Demo Reply on Send"` or tray simulation triggers are used. |
| Real WebSocket Client Transport | **Not Implemented** | Planned replacement/sibling for `MockTransport` in `src/main/transport/` (and UI configuration for server URL/identity). |
| Self-Hosted Backend (WebSocket + SQLite) | **Not Implemented** | No `server/` directory, SQLite dependency, WebSocket server, or database schema exists yet in this repository. |
| Packaging & Tests | **Implemented** | `npm.cmd test` (`10/10` passing); `npm.cmd run build:exe` produces standalone `ChatyPet.exe` (`310.10 MB`). |

Note: `README.md` line 96 currently contains a leftover local command reference (`python "...\register.py"`), and `Feedback/` has been used during desktop visual iteration (`2)outline_and_texture_difference.png`). `register.py` is a small standalone Windows Start Menu shortcut helper (not invoked by the Electron app).

---

## 4. Technology Stack

### Existing Desktop Frontend & Packaging Stack (`package.json`)
- **Runtime:** Node.js `>= 24.19.0`, npm `>= 12.0.2` (PowerShell uses `npm.cmd`).
- **Desktop Framework:** `electron` `45.7.0` (`package.json` `devDependencies`; note `requirements.txt` contains a generated snapshot showing stale `electron==35.7.5`, while `package.json` and `electron-builder` run `45.7.0`).
- **Packaging:** `electron-builder` `^26.18.1` (`--win portable`, `compression: "store"`, `electronLanguages: ["en-US"]`, output copied to root `ChatyPet.exe` by `scripts/copy-exe.js`).
- **UI / Graphics:** Pure vanilla HTML/CSS/JS inside Electron renderer (zero React/Vue/bundler frameworks). Canvas2D Bezier vector drawing + frosted dark CSS glass UI.
- **IPC Security Posture:** `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, `webSecurity: true`, CSP (`default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self';`), and `isTrustedRenderer(event)` validation on every `ipcMain` listener.
- **Testing:** Built-in Node.js test runner (`node --test tests/*.test.js`). No external test framework.
- **Production Runtime Dependencies (`dependencies` in `package.json`):** Currently **none** (`package.json` only has `devDependencies`).

### Intended Backend Stack (To Be Chosen & Built by Backend Agent)
- **Transport Server:** Self-hosted WebSocket server (`ws` on Node.js — or FastAPI/websockets/aiosqlite on Python — Node.js `ws` + `better-sqlite3` or built-in `node:sqlite` aligns directly with the existing Node/npm repo toolchain and Electron main-process WebSocket client).
- **Database:** Embedded **SQLite** file on the Ubuntu server (e.g., `better-sqlite3` or Node `24` native `node:sqlite` if stabilized, or Python `sqlite3`/`aiosqlite`).
- **Host OS & Networking:** Ubuntu Linux server at the friend's premises, **Tailscale** mesh VPN, **SSH** for server administration.

---

## 5. Project Directory Structure

Actual workspace files (excluding `node_modules/`, `dist/`, `.git/`):

```text
Codex-Chat-Stream/
├── Animations/                                   # Reference OpenAI mascot media (used to calibrate UI/motion)
│   ├── all_animations_on_fiolled_background.mp4
│   ├── picture_of_pet.png
│   ├── reaction_to_moving_around.mp4
│   ├── reaction_to_touch.mp4
│   ├── reaction_to_typing.mp4
│   ├── still_on_working.mp4
│   ├── still_pet.mp4
│   └── working_animation_and_over_all_usage.mp4
├── Feedback/
│   └── 2)outline_and_texture_difference.png      # Visual reference asset from frontend polish
├── assets/                                       # Generated PNG/ICO binaries for window & tray
│   ├── icon.ico
│   ├── icon.png
│   └── tray.png
├── scripts/
│   ├── copy-exe.js                               # Copies dist/ChatyPet.exe -> ChatyPet.exe
│   └── generate-icons.js                         # Pure-JS vector rasterizer generating assets/* icons
├── src/
│   ├── main/
│   │   ├── main.js                               # Electron main process: BrowserWindow, Tray, IPC, drag loop, transport host
│   │   ├── preload.js                            # Safe contextBridge API exposing globalThis.petApi
│   │   ├── windowBounds.js                       # Multi-monitor corner-free mascot clamping helper
│   │   └── transport/
│   │       └── mockTransport.js                  # Offline preview EventEmitter transport
│   └── renderer/
│       ├── index.html                            # Overlay DOM skeleton + strict CSP
│       ├── styles.css                            # Glass card, dock, compose pill, mascot stage styling
│       ├── pet/
│       │   ├── palette.js                        # Calibrated hex/rgba palette tokens
│       │   ├── sprites.js                        # 105x144 ref rig, STAGE_W/H, MODEL_SCALE=0.78, solvePose()
│       │   ├── stateMachine.js                   # PetStateMachine & VALID_STATES
│       │   └── renderer.js                       # PetCanvasRenderer HiDPI Bezier canvas drawer
│       └── ui/
│           └── chatOverlay.js                    # DOM state controller, click-through hit testing, drag & compose flow
├── tests/
│   ├── mockTransport.test.js                     # MockTransport validation/timer tests
│   ├── stateMachine.test.js                      # State transitions & Canvas2D render assertions
│   └── windowBounds.test.js                      # 4-corner & dual-monitor bounds tests
├── .gitattributes
├── .gitignore                                    # Ignores node_modules/, dist/, *.log
├── ChatyPet.exe                                  # Portable Windows x64 Electron binary
├── LICENSE
├── README.md                                     # Setup/usage + Smart App Control warning
├── package-lock.json
├── package.json                                  # Scripts, electron-builder config, devDependencies
├── register.py                                   # Standalone Python Start Menu shortcut script (unused by app)
└── requirements.txt                              # Recorded npm package inventory snapshot
```

---

## 6. Existing Frontend Architecture

ChatyPet separates OS/transport privileges (**Main Process**) from sandboxed overlay visuals (**Renderer Process**) using an explicit **Preload Bridge**.

### A. Main Process (`src/main/main.js`)
- Enforces single-instance lock (`app.requestSingleInstanceLock()`).
- Creates `BrowserWindow` (`WINDOW_W = 376`, `WINDOW_H = 364`, `transparent: true`, `frame: false`, `skipTaskbar: true`, `alwaysOnTop: true`, `sandbox: true`, `contextIsolation: true`, `nodeIntegration: false`).
- Uses `MASCOT_INSET = { left: 147, right: 147, top: 143, bottom: 110 }` with `clampWindowToMascotBounds()` (`src/main/windowBounds.js`) to keep the mascot visible while letting transparent margins overhang display borders.
- Runs an `8 ms` (~`125 Hz`) drag polling timer (`stepDrag()` via `screen.getCursorScreenPoint()`) started by `window:begin-drag`, sending incremental `{ dx, moved }` deltas via `'pet:drag-step'`, and cleaning up on `window:end-drag`, `blur`, or `closed`.
- Instantiates `transport = new MockTransport({ autoDemoReply: false })` inside `app.whenReady()` and connects:
  - `transport.on('message', msg => mainWindow.webContents.send('chat:incoming', msg))`
  - `transport.on('typing', payload => mainWindow.webContents.send('chat:friend-typing', payload))`
- Hosts `Tray` icon and shared right-click `Menu` (`Simulate Friend Reply`, `Simulate Friend Typing (2s)`, `Auto-Demo Reply on Send`, `Always on Top`, `Reset Mascot Position`, `Hide/Show Mascot`, `Quit ChatyPet.exe`).
- Validates every renderer IPC sender in `isTrustedRenderer(event)` (must match `mainWindow.webContents`, `mainFrame`, `file://` URL matching exact `src/renderer/index.html` path).

### B. Preload Bridge (`src/main/preload.js`)
Exposes an immutable `window.petApi` object via `contextBridge.exposeInMainWorld('petApi', ...)`:

| Method | Direction | IPC Channel | Payload / Return |
| :--- | :--- | :--- | :--- |
| `setIgnoreMouse(ignore)` | Renderer -> Main (`send`) | `window:set-ignore-mouse` | `Boolean(ignore)` |
| `focusWindow()` | Renderer -> Main (`send`) | `window:focus` | none |
| `beginDrag()` | Renderer -> Main (`send`) | `window:begin-drag` | none |
| `endDrag()` | Renderer -> Main (`invoke`) | `window:end-drag` | Returns `Promise<{ moved: number }>` |
| `onDragStep(handler)` | Main -> Renderer (`on`) | `pet:drag-step` | `{ dx: number, moved: number }` |
| `sendMessage(text)` | Renderer -> Main (`invoke`) | `chat:send` | `text: string` -> `Promise<{ ok: boolean, message?: object, error?: string }>` |
| `sendTyping(isTyping)` | Renderer -> Main (`send`) | `chat:typing` | `Boolean(isTyping)` |
| `showContextMenu()` | Renderer -> Main (`send`) | `window:context-menu` | none |
| `onIncomingMessage(handler)` | Main -> Renderer (`on`) | `chat:incoming` | `{ id, from, text, timestamp }` |
| `onFriendTyping(handler)` | Main -> Renderer (`on`) | `chat:friend-typing` | `{ from, isTyping }` |
| `onResetState(handler)` | Main -> Renderer (`on`) | `pet:reset` | none |

Notice that each `.on*` registration helper returns an unsubscribe closure (`() => ipcRenderer.removeListener(...)`). Notice also there is currently **no** `onConnectionStatus`, `getHistory`, `getSettings`, or `saveSettings` IPC method — those are **Proposed** additions for Task 2.

### C. Renderer Modules (`src/renderer/`)
- **`index.html` & `styles.css`:** Flex column centered at bottom of overlay: `#card-slot` (top floating `#status-card`), `#pet-stage` (`#pet-canvas`), and `#bottom-slot` (`#dock`, `#compose-bar`, `#quick-strip`, `#voice-pill`). Note CSP blocks external HTTP/WS calls inside the renderer (`default-src 'self'`), intentionally forcing all networking cleanly into the **Main Process**!
- **`pet/stateMachine.js` (`PetStateMachine`):**
  - `VALID_STATES`: `'idle'`, `'hover'`, `'poke'`, `'dragging'`, `'dizzy'`, `'walking'`, `'typing'`, `'working'`, `'celebrate'`.
  - Methods relevant to messaging:
    - `setComposing(active)` / `onUserInputTyping()` -> switches to `'typing'`.
    - `onMessageSent(workingDurationMs = 1500)` -> switches to timed `'working'` animation.
    - `setFriendTyping(active)` -> enters indefinite `'working'` state (`stateUntil = 0`) when friend is typing and pet is `'idle'` or `'hover'`, and clears back when `{ isTyping: false }`.
    - `onMessageReceived(celebrateDurationMs = 2200)` -> clears `isFriendTyping` and plays `'celebrate'` for `2200 ms`.
- **`pet/renderer.js` & `sprites.js`:** Runs an internal `requestAnimationFrame` loop calling `stateMachine.step(Date.now())` and drawing continuous scaled vector shapes onto a `devicePixelRatio`-backed Canvas.
- **`ui/chatOverlay.js`:**
  - Tracks **single active card state** (`activeCard`: `null` or `{ kind: 'working'|'sent'|'incoming'|'typing', title, text, time, unread, collapsed }`).
  - **Important UI Constraint / Limitation:** `activeCard` currently stores only the **single latest card** in memory — there is **no scrollable multi-message history view yet** in `chatOverlay.js`!
  - Coordinates dynamic click-through hit testing (`updateMouseIgnore(clientX, clientY)` checking bounding boxes of `petCanvas`, `dock`, `statusCard`, `composeBar`, `quickStrip`, `voicePill`).

---

## 7. Existing Message Flow

Every detail below is verified from `chatOverlay.js`, `preload.js`, `main.js`, and `mockTransport.js`:

### Outgoing Message Flow (Existing)
1. User clicks `#compose-open-btn` (or `#card-reply-btn`) -> `openCompose()` sets `isComposing = true`, tells `stateMachine.setComposing(true)` (`'typing'`), calls `petApi.setIgnoreMouse(false)` and `petApi.focusWindow()`, shows `#compose-bar`, focuses `#compose-input`.
2. As user types (`input` listener in `chatOverlay.js:466`):
   - `stateMachine.onUserInputTyping()`
   - `petApi.sendTyping(true)` -> IPC `'chat:typing'` -> `transport.sendTyping(true)` (currently no-op emitting `'localTyping'`).
   - Debounced `1200 ms` inactivity timer calls `petApi.sendTyping(false)`.
3. User presses `Enter` (without `Shift`) or clicks `#send-btn` -> `submitCompose()` (`chatOverlay.js:214`):
   - Trims input (`maxlength="2000"` in HTML, `maxLength = 2000` in `MockTransport`). If empty, aborts.
   - Clears `#compose-input`, closes `#compose-bar`, calls `petApi.sendTyping(false)`.
   - Awaits `const res = await petApi.sendMessage(raw)` -> IPC `'chat:send'` -> `transport.sendMessage(raw)`.
   - **Current error handling gap:** If `!res || !res.ok`, `submitCompose()` **silently returns** (`chatOverlay.js:224`) without displaying an error card or restoring the unsent input!
   - If `res.ok`, calls `stateMachine.onMessageSent(1500)`, displays `activeCard = { kind: 'working', title: 'Sending...', text: res.message.text, time: res.message.timestamp, unread: false, collapsed: false }`.
   - Sets `sentSettleTimer` (`1500 ms`): if `activeCard` is still `'working'`, switches card to `{ kind: 'sent', title: 'Sent (offline UI preview)', ... }` (`chatOverlay.js:238-250`).

### Incoming Message & Typing Flow (Existing)
1. Triggered either by Tray / Context Menu (`Simulate Friend Reply`, `Simulate Friend Typing (2s)`) or `MockTransport` `autoDemoReply` mode:
   - Typing: `transport.emit('typing', { from: 'friend', isTyping: Boolean(isTyping) })` -> `'chat:friend-typing'` IPC -> `stateMachine.setFriendTyping(isTyping)` and shows/clears `{ kind: 'typing', title: 'Friend is typing...', text: 'Drafting a reply...' }`.
   - Reply: `transport.emit('message', { id, from: 'friend', text, timestamp })` -> `'chat:incoming'` IPC -> `clearTimeout(sentSettleTimer)` -> `stateMachine.onMessageReceived(2200)` -> shows `{ kind: 'incoming', title: 'Friend', text: msg.text, time: msg.timestamp || Date.now(), unread: true, collapsed: false }` with unread badge `1` and `Reply` pill button.
2. When user hovers dock or expands card via `#thread-toggle-btn`, `activeCard.unread` clears and badge switches to `✓`.

---

## 8. Backend Architecture Requirements

1. **Deployment Model:** Standalone persistent service running on **Ubuntu Linux** (at the friend's premises) managed via `systemd`, backing all state onto local disk via **SQLite**.
2. **Real-Time Bidirectional Relay:**
   - Maintain live WebSocket connections for the two participants (`userA` and `userB`, or configurable peer identities inside a single shared room/channel).
   - Broadcast chat messages immediately to the recipient's active WebSocket session(s) and confirm persistence back to the sender.
   - Relay transient ephemeral typing indicators (`typing:start` / `typing:stop`) when the peer is online without cluttering SQLite.
3. **Persistence & Synchronization:**
   - Persist every accepted chat message atomically in SQLite **before** acknowledging delivery to sender / committing sync state.
   - Assign monotonic server-authoritative ordering (`seq` INTEGER primary/unique ordering + ISO/epoch server timestamp) so both desktop clients display identical message order regardless of clock skew.
   - Support reconnect catch-up / offline sync: when a disconnected friend launches `ChatyPet.exe` later or recovers from a Tailscale drop, fetch all missed messages (`since_seq` / `after_id`) on handshake so nothing is lost while offline.
4. **Delivery & Read Lifecycle:**
   - Track message states (`accepted` / `persisted_on_server`, `delivered_to_recipient`, optionally `read_by_recipient`).
   - Support idempotent client retries (`client_msg_id` UUID generated per send attempt) so transient reconnect retries never create duplicate SQLite rows.
5. **Two-User Access Control:**
   - Restrict access strictly to the two trusted users via Tailscale network isolation **plus** application-layer authentication tokens (shared room secret or per-user bearer tokens) so arbitrary processes on the LAN/tailnet cannot spoof identities or read messages.

---

## 9. WebSocket Protocol Specification

> **Status:** **Proposed** — No WebSocket protocol exists in the codebase yet. The envelope below is designed to plug cleanly into Electron Main Process transport (`wsTransport.js`) and map directly to the existing `MockTransport` event contract.

### Transport & Connection Endpoint
- **Protocol:** WebSocket (`wss://` via Tailscale HTTPS cert / reverse proxy, or `ws://` strictly over encrypted Tailscale WireGuard tunnel — see Section 12 & 14).
- **Default Port / Path (Proposed):** `:8443` / `/ws` (or `:3847` internal behind Caddy/nginx TLS proxy).
- **Payload Encoding:** UTF-8 JSON frames. Text length capped at `2000` characters (`MAX_MESSAGE_LENGTH = 2000`, matching existing `MockTransport.maxLength = 2000` and `<input maxlength="2000">` in `index.html`).

### Envelope Structure
All frames share a discriminated envelope:

```json
{
  "type": "<event_type>",
  "v": 1,
  "reqId": "optional-correlation-id",
  "payload": {}
}
```

### Client -> Server Events (Proposed)

| Event `type` | Purpose | Required `payload` Fields | Notes |
| :--- | :--- | :--- | :--- |
| `auth` | Authenticate session & request catch-up sync | `{ token: string, lastSeenSeq?: number, deviceId?: string }` | Must be first message after `open` within `5s`; server derives `senderId` from `token` (never trust client-supplied `from`). |
| `message:send` | Send a text message to the peer | `{ clientMsgId: string, text: string, clientTimestamp?: number }` | `text` trimmed, `1..2000` chars. `clientMsgId` is UUIDv4 for idempotency. |
| `typing` | Broadcast transient typing indicator | `{ isTyping: boolean }` | Server relays to peer only; not written to SQLite. |
| `message:ack` | Confirm client received/rendered a message | `{ seq: number }` | Advances `delivered_at` (and optionally `read_at` if `'read'` type added). |
| `history:fetch` | Pull earlier messages or catch up | `{ afterSeq?: number, beforeSeq?: number, limit?: number }` | Capped `limit` (e.g., max `100`, default `50`). |
| `ping` | Application-level keepalive (alongside WS ping/pong) | `{ ts: number }` | Optional alongside RFC 6455 WebSocket `ping`/`pong` control frames. |

### Server -> Client Events (Proposed)

| Event `type` | Purpose | `payload` Fields |
| :--- | :--- | :--- |
| `auth:ok` | Auth succeeded + peer presence + sync summary | `{ userId: string, peerId: string, peerOnline: boolean, latestSeq: number, missedMessages: MessageRecord[] }` |
| `message:ack_saved` | Confirms `message:send` persisted in SQLite | `{ clientMsgId: string, id: string, seq: number, serverTimestamp: number, peerDelivered: boolean }` |
| `message:new` | Real-time inbound message from peer (or echoed from another own session) | `{ id: string, seq: number, clientMsgId: string, fromUserId: string, fromRole: 'you'|'friend', text: string, timestamp: number }` |
| `message:delivered` | Optional notification that peer ACKed receipt | `{ seq: number, deliveredAt: number }` |
| `typing` | Peer typing indicator update | `{ fromUserId: string, isTyping: boolean }` |
| `presence` | Peer connect/disconnect state change | `{ userId: string, online: boolean, lastSeenAt: number }` |
| `history:page` | Paginated message list response | `{ messages: MessageRecord[], hasMore: boolean }` |
| `error` | Recoverable or fatal request/protocol error | `{ code: string, message: string, reqId?: string, clientMsgId?: string, retryable: boolean }` |

### Example Payloads

**1. Client Authenticates with Offline Sync Pointer:**
```json
{
  "type": "auth",
  "v": 1,
  "reqId": "auth-1",
  "payload": {
    "token": "cp_live_xxxxxxxxxxxxxxxxxxxxxxxx",
    "lastSeenSeq": 41,
    "deviceId": "jovan-laptop-win11"
  }
}
```

**2. Server `auth:ok` with Missed Message Replay:**
```json
{
  "type": "auth:ok",
  "v": 1,
  "reqId": "auth-1",
  "payload": {
    "userId": "user_jovan",
    "peerId": "user_friend",
    "peerOnline": true,
    "latestSeq": 42,
    "missedMessages": [
      {
        "id": "msg_01HV9X...",
        "seq": 42,
        "clientMsgId": "5d29a4f6-89c8-4b74-a63e-01d8f4438e11",
        "fromUserId": "user_friend",
        "text": "Server is up on Tailscale!",
        "timestamp": 1797600012345,
        "deliveredAt": null
      }
    ]
  }
}
```

**3. Client Sends Message -> Server Persists & Acks -> Peer Receives:**
```json
// Sender -> Server
{
  "type": "message:send",
  "v": 1,
  "reqId": "send-43",
  "payload": {
    "clientMsgId": "c390b8a4-1b21-4c90-9f5c-092341a0bc12",
    "text": "Awesome, testing from ChatyPet!",
    "clientTimestamp": 1797600055000
  }
}

// Server -> Sender
{
  "type": "message:ack_saved",
  "v": 1,
  "reqId": "send-43",
  "payload": {
    "clientMsgId": "c390b8a4-1b21-4c90-9f5c-092341a0bc12",
    "id": "msg_01HV9Y...",
    "seq": 43,
    "serverTimestamp": 1797600055110,
    "peerDelivered": true
  }
}

// Server -> Recipient
{
  "type": "message:new",
  "v": 1,
  "payload": {
    "id": "msg_01HV9Y...",
    "seq": 43,
    "clientMsgId": "c390b8a4-1b21-4c90-9f5c-092341a0bc12",
    "fromUserId": "user_jovan",
    "text": "Awesome, testing from ChatyPet!",
    "timestamp": 1797600055110
  }
}
```

---

## 10. SQLite Database Requirements

> **Status:** **Proposed** — No SQLite database or migration runner exists in this repository yet.

Recommended SQLite connection pragmas on startup:
- `PRAGMA journal_mode = WAL;` (concurrent reads without blocking writes, crash safety)
- `PRAGMA synchronous = NORMAL;` (good durability + SSD performance under WAL)
- `PRAGMA foreign_keys = ON;`
- `PRAGMA busy_timeout = 5000;`

### Proposed Schema

```sql
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,                    -- e.g. 'user_jovan', 'user_friend'
  display_name TEXT NOT NULL,             -- shown in card title if desired
  token_hash TEXT NOT NULL UNIQUE,        -- SHA-256 or HMAC hash of bearer token (never store raw token)
  created_at INTEGER NOT NULL,            -- Unix epoch ms
  last_seen_at INTEGER                    -- Unix epoch ms of latest disconnect/activity
);

CREATE TABLE IF NOT EXISTS messages (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,  -- Global monotonic ordering key
  id TEXT NOT NULL UNIQUE,                -- External stable message ID (UUIDv7 / ULID / prefixed UUID)
  client_msg_id TEXT NOT NULL,            -- Client-generated idempotency UUID per message attempt
  sender_id TEXT NOT NULL,                -- FK -> users.id
  recipient_id TEXT NOT NULL,             -- FK -> users.id
  body TEXT NOT NULL CHECK (length(trim(body)) > 0 AND length(body) <= 2000),
  created_at INTEGER NOT NULL,            -- Authoritative server Unix epoch ms
  delivered_at INTEGER,                   -- Set when recipient ACKs ('message:ack')
  read_at INTEGER,                        -- Optional future read-receipt epoch ms
  FOREIGN KEY (sender_id) REFERENCES users(id),
  FOREIGN KEY (recipient_id) REFERENCES users(id),
  UNIQUE (sender_id, client_msg_id)       -- Prevents duplicate persistence on retry/reconnect
);

CREATE INDEX IF NOT EXISTS idx_messages_recipient_delivered
  ON messages (recipient_id, delivered_at, seq);

CREATE INDEX IF NOT EXISTS idx_messages_created_at
  ON messages (created_at);

CREATE TABLE IF NOT EXISTS sync_cursors (
  user_id TEXT PRIMARY KEY,
  last_acked_seq INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id)
);
```

### Schema Design Rationale
- **`seq INTEGER PRIMARY KEY AUTOINCREMENT` + `id TEXT UNIQUE`:** Guarantees deterministic ordering across both participants even if Windows client clocks drift (`created_at` is set on the Ubuntu server), while still exposing string `id` matching `MockTransport`'s `{ id, from, text, timestamp }` shape.
- **`UNIQUE (sender_id, client_msg_id)`:** Enables safe idempotent retries in `message:send`. If a packet drops after SQLite commit and the client resends the same `clientMsgId`, the server returns the existing persisted row cleanly via `message:ack_saved` without duplicating messages.
- **Database file location on Ubuntu:** `/var/lib/chatypet/chatypet.db` (outside the git repo / executable directory, with regular cron/`sqlite3 .backup` snapshots).

---

## 11. Frontend-Backend Integration Contract

### A. Existing Main-Process Transport Contract (`MockTransport`)
Any real WebSocket client transport written later for Electron's Main Process (`src/main/transport/wsTransport.js`) MUST implement/preserve `MockTransport`'s `EventEmitter` contract so `src/main/main.js` swaps cleanly:

**Verified Existing Signatures (`src/main/transport/mockTransport.js`):**
- `constructor(options)` (`maxLength = 2000`)
- `connect()`
- `disconnect()`
- `sendTyping(isTyping)`
- `sendMessage(rawText)` -> currently returns `{ ok: boolean, message?: { id, from: 'you', text, timestamp }, error?: string }` synchronously.
- Emitted events:
  - `'status'` -> `{ connected: boolean, mode: string }` (note: `main.js` does **not** currently subscribe to `'status'` yet; see Proposed Extensions below)
  - `'sent'` -> `{ id, from: 'you', text, timestamp }`
  - `'message'` -> `{ id, from: 'friend', text, timestamp }` (`main.js` forwards to `'chat:incoming'`)
  - `'typing'` -> `{ from: 'friend', isTyping: boolean }` (`main.js` forwards to `'chat:friend-typing'`)

### B. Important Async Distinction (Existing Bug/Assumption to Handle Cleanly)
- `chatOverlay.js:223` calls `const res = await petApi.sendMessage(raw)`. Because `ipcMain.handle` supports async promises automatically, converting `wsTransport.sendMessage(raw)` to return a `Promise<{ ok, message?, error? }>` (resolving on `message:ack_saved` or queueing/resolving cleanly with delivery state) will **work with `await petApi.sendMessage(raw)` without breaking `preload.js`!**
- **However**, look at `chatOverlay.js:224` and `238-250`:
  1. `chatOverlay.js:224` currently ignores errors (`if (!res || !res.ok) return;`). Frontend must be updated alongside `wsTransport.js` to show delivery errors or retry affordances on failure.
  2. `chatOverlay.js:238-250` hardcodes a `1500 ms` timeout flipping `'Sending...'` to `'Sent (offline UI preview)'`. Once wired to the real backend, that label/timing should reflect real `message:ack_saved` (`Sent ✓` / `Delivered ✓`) and preserve queued state if offline.
- Note that `MockTransport.prototype.sendMessage` only assigns `from: 'you' | 'friend'` (mapped from server `sender_id === myUserId ? 'you' : 'friend'`).

### C. Existing Renderer <-> Preload IPC (`src/main/preload.js`)
Must remain backward-compatible:
- `window.petApi.sendMessage(text)`
- `window.petApi.sendTyping(isTyping)`
- `window.petApi.onIncomingMessage(handler)` expecting `{ id, from, text, timestamp }`
- `window.petApi.onFriendTyping(handler)` expecting `{ from, isTyping }`
- `window.petApi.onResetState(handler)`

### D. Proposed Frontend-Backend Contract Extensions (Required for Full Task 2 Integration)
To wire `wsTransport.js` into Electron without leaving credentials hardcoded or blind to disconnects:
1. **Main Process Configuration Storage (Proposed):** Store `{ serverUrl, authToken, peerName, autoConnect }` in Electron `app.getPath('userData')` (`config.json` / `safeStorage` for token encryption on Windows) — never inside ASAR/git repo.
2. **Proposed New Preload Methods (`src/main/preload.js`):**
   - `onConnectionStatus((status) => ...)` -> `{ state: 'connecting'|'connected'|'reconnecting'|'offline'|'auth_error', peerOnline: boolean, error?: string }`
   - `getConnectionConfig()` / `saveConnectionConfig(cfg)` (or Tray menu `"Configure Server..."` prompt).
   - `getHistory({ beforeSeq, limit })` if multi-message history is added to `#status-card`.
3. **Tray & Tooltip Integration (`src/main/main.js`):** Update `tray.setToolTip(...)` from `'ChatyPet (UI Preview)'` dynamically to reflect live state (`ChatyPet — Connected (Friend Online)` / `Reconnecting...`), and keep existing `"Simulate Friend Reply"` debug menu items gated behind a dev/mock flag or fallback menu item.

---

## 12. Server Deployment and Networking

Target hosting environment specified by the user:
- **Host:** Ubuntu Server running at the user's friend's premises.
- **Mesh Network:** **Tailscale** installed on the Ubuntu server and on both users' Windows PCs (`ChatyPet.exe` hosts).
- **Administration:** Remote server management performed over **SSH across Tailscale** (e.g., `ssh <admin>@<ubuntu-tailscale-host-or-100.x.y.z>` or Tailscale SSH).

### Networking & Process Architecture (Proposed)
- **Zero Public Port Forwarding:** Do **not** expose the WebSocket port directly to the public internet on the friend's router. Bind/allow traffic **only** via the Tailscale interface (`tailscale0`, `100.64.0.0/10`) or bind local loopback `127.0.0.1:3847` fronted by **Caddy** / **Nginx** / `tailscale serve`.
- **TLS / `wss://` over Tailscale:**
  - Option A (Recommended): Use `tailscale serve --bg https+wss / http://127.0.0.1:3847` or **Caddy** with Tailscale MagicDNS HTTPS certs (`wss://<hostname>.<tailnet>.ts.net/ws`), giving valid TLS certificates accepted natively by Electron/Chromium/Node without disabling TLS verification (`rejectUnauthorized: true`).
  - Option B: Direct `ws://<tailscale-ip>:3847` relies on Tailscale's WireGuard end-to-end encryption at the network layer, paired with UFW restricting port `3847` exclusively to `tailscale0` (`ufw allow in on tailscale0 to any port 3847`).
- **Process Supervision:** Manage backend with a `systemd` unit (`/etc/systemd/system/chatypet-server.service`) with `Restart=always`, `RestartSec=3`, dedicated unprivileged user (`chatypet`), persistent storage path (`/var/lib/chatypet/chatypet.db`), and structured logging to `journald` (`journalctl -u chatypet-server`).
- **Environment Config (`/etc/chatypet/env` or `.env`, never committed):**
  - `PORT=3847`, `HOST=127.0.0.1` (or Tailscale IP)
  - `DB_PATH=/var/lib/chatypet/chatypet.db`
  - Provisioned user token hashes (`USER_A_ID`, `USER_A_TOKEN_HASH`, `USER_B_ID`, `USER_B_TOKEN_HASH` or CLI script to seed `users` table in SQLite).

---

## 13. Error Handling and Reconnection Requirements

### Connection Interruptions & Reconnection Strategy (Client + Server)
1. **Heartbeat / Dead-Socket Detection:**
   - Server sends WebSocket protocol `ping` frames every `25–30s` and terminates half-open sockets that fail to `pong` before the next tick (clearing stale typing state and emitting `presence: { online: false }` to the peer).
   - Client sends `pong` automatically (Node `ws`) / monitors heartbeat timeout (`~45s`) to trigger reconnect if Tailscale roams networks or PC wakes from Windows sleep.
2. **Exponential Backoff with Jitter (Client `wsTransport.js`):**
   - On unexpected close (`code !== 1000` and non-auth failure), reconnect with backoff: `1s -> 2s -> 4s -> 8s -> 15s -> 30s` max + `±20%` random jitter.
   - Fatal auth rejections (`4001 UNAUTHORIZED` / `4003 FORBIDDEN`) **must pause** automatic retries and surface an actionable status error so the client does not spam the server.
3. **Offline Outbox & Idempotent Sync:**
   - If user sends while reconnecting, either fail fast with visible retry or queue locally in memory/Electron store keyed by `clientMsgId` and flush sequentially after `auth:ok`.
   - Upon reconnect, client passes `lastSeenSeq` in `auth`; server returns all rows `WHERE seq > lastSeenSeq ORDER BY seq ASC` (delivering missed peer messages cleanly without gaps).
4. **Typing Indicator Safety:**
   - Never leave peer mascot stuck in `'working'`! Server auto-expires active typing flags after `~5s` without refresh and clears them immediately on socket disconnect or upon saving `message:send` from that sender.

### Standardized Error Codes (Proposed)
- `AUTH_REQUIRED`, `AUTH_INVALID`, `AUTH_TIMEOUT`
- `VALIDATION_ERROR` (empty message, `> 2000` chars, invalid JSON/schema)
- `RATE_LIMITED`
- `DB_ERROR` (server storage write failure; `retryable: true`)
- `INTERNAL_ERROR`

---

## 14. Security Considerations

1. **Preserve Electron Renderer Sandboxing:** Do **not** relax `sandbox: true`, `contextIsolation: true`, `nodeIntegration: false`, or `<meta http-equiv="Content-Security-Policy">` in `src/renderer/index.html`. Keep ALL WebSocket connections and tokens inside the Electron **Main Process** (`src/main/transport/`), passing only sanitized message objects through `preload.js` IPC.
2. **Authentication & Identity Binding:**
   - Do **not** trust a client-supplied `from` or `senderId` field inside WebSocket payloads. Authenticate each connection with a high-entropy bearer token (`>= 32` random bytes), compare SHA-256 hashes with constant-time comparison (`crypto.timingSafeEqual`), and bind `socket.userId` on the server session.
3. **Network Perimeter & Firewall (`ubuntu`):**
   - Lock SSH to Tailscale + key-only auth (`PasswordAuthentication no`).
   - Restrict WebSocket port on UFW (`ufw deny` on public NIC, `ufw allow in on tailscale0`).
4. **XSS & Payload Hygiene:**
   - `chatOverlay.js` currently assigns `cardTitle.textContent` and `cardBody.textContent` (safe against HTML injection — **never** change to `innerHTML`). Server must validate UTF-8 string type, strip null bytes, and enforce `length <= 2000` before persisting.
5. **Rate Limiting & Abuse Protection:**
   - Cap payload frame size (`maxPayload` ~`16 KB` on WebSocket server) and per-socket message/typing rate so accidental loops or typing storms cannot stall the server or SQLite.
6. **Smart App Control / Windows Caveat:**
   - `ChatyPet.exe` is unsigned (`electron-builder` skips Authenticode signing); Windows Smart App Control must be off (already noted in `README.md`), and any new config/secrets must never be bundled inside the built `.exe` (`package.json` `build.files` packs `src/**/*`).

---

## 15. Known Limitations and Unresolved Decisions

### Existing Codebase Limitations Observed
1. **Single-Card UI Only:** `src/renderer/ui/chatOverlay.js` only renders one `activeCard` (`#status-card`) at a time and keeps no message history array in memory or local storage. Receiving a new message overwrites/replaces any prior card.
2. **Silent Send Failure:** `chatOverlay.js:224` returns silently if `petApi.sendMessage()` resolves `{ ok: false }` — no UI error state exists yet.
3. **Fixed `1500 ms` `"Sending..."` Timer:** `chatOverlay.js:238-250` unconditionally changes card text to `'Sent (offline UI preview)'` after `1500 ms`; this will need to respond to real server ACKs.
4. **Voice Feature Unimplemented:** `#voice-btn` and `#voice-pill` display a static preview string (`"Voice notes coming in Task 3"`). Voice/audio transport is out of scope for Task 2 unless requested later.
5. **Unpacked Node Dependencies:** `package.json` currently has **no** runtime `"dependencies"` section; any Main Process WebSocket dependency (or Electron-compatible client) added in Task 2 must stay compatible with `electron-builder` `build.files` and `ChatyPet.exe` portable packaging. (Note: Electron `45.7.0` / Node `24` also exposes WebSocket APIs or `ws`, which must be verified cleanly under `asar` packaging.)
6. **Host Packaging Memory Constraint:** Building `ChatyPet.exe` on Windows requires keeping `"compression": "store"` and `"electronLanguages": ["en-US"]` in `package.json` to avoid memory exhaustion on low-RAM hosts (~`3.4 GB` RAM).
7. **Stale Metadata Cleanups:** `requirements.txt` lists `electron==35.7.5` whereas `package.json` runs `electron` `45.7.0`, and `README.md` line 96 contains an extraneous `python "...\register.py"` line.

### Unresolved Product / Backend Decisions (Do Not Guess Silently — Confirm with User Before Hardcoding)
1. **Backend Implementation Language:** Node.js (`ws` + SQLite, allowing shared schema/tests inside this repo or `server/`) vs Python (`websockets` + `sqlite3`) on the Ubuntu server.
2. **Authentication UX & Token Provisioning:** Pre-generated per-user static bearer tokens pasted once into a ChatyPet config file/UI vs simple pairing code / Tailscale WhoIs header trust (`Tailscale-User-Login`).
3. **History UX Scope for Task 2:** Whether Task 2 keeps single-card push notifications + offline catch-up replay (`missedMessages` on reconnect), or adds a scrollable conversation drawer/history list in the overlay UI.
4. **TLS Mode on Tailscale:** Tailscale HTTPS (`wss://` via `tailscale cert` / `tailscale serve` MagicDNS) vs plain `ws://` relying solely on Tailscale's WireGuard layer.
5. **Desktop Client Connection Configuration UI:** How each friend inputs/stores the server URL (`wss://...`) and their auth token on Windows (e.g., Electron Settings dialog, `%APPDATA%\ChatyPet\config.json`, or tray prompt) without baking tokens into `ChatyPet.exe`.

---

## 16. Backend Implementation Roadmap

A sequenced build plan for the backend agent (starting with the Ubuntu server backend, followed later by client `wsTransport.js` integration):

1. **Resolve Open Decisions & Finalize Config Spec**
   - Confirm Ubuntu Node.js vs Python runtime, Tailscale hostname/TLS approach (`wss://` via `tailscale serve`/Caddy vs `ws://` on `tailscale0`), and user IDs (`user_a` / `user_b` token provisioning).
2. **Initialize Server Project Structure (Suggested: `server/` in repo or dedicated service folder)**
   - Initialize server manifest (`server/package.json` or Python env), config loader (env vars), and `.gitignore` exclusions for `.db`, `.db-wal`, `.db-shm`, and `.env` / secrets.
3. **Implement SQLite Storage Layer**
   - Write schema initialization & WAL setup (`users`, `messages`, `sync_cursors` with `UNIQUE(sender_id, client_msg_id)` idempotency constraint).
   - Add helper operations: seed/verify users (hashed tokens), `insertMessageIdempotent()`, `fetchMessagesAfterSeq()`, `fetchHistoryBeforeSeq()`, `markDelivered()`.
4. **Implement WebSocket Relay Server**
   - Implement frame parser, JSON validation (`max 2000` chars), constant-time token auth handshake (`auth` -> `auth:ok` with `missedMessages`), active session registry for the 2 users, heartbeat `ping`/`pong`, automatic typing timeout cleanup (`~5s`), `message:send` -> persist -> `message:ack_saved` + `message:new`, and `message:ack`.
5. **Automated Backend & Integration Tests**
   - Test with isolated temp/in-memory SQLite DBs + loopback WebSocket clients: auth rejection, two-client message delivery, server ordering (`seq`), idempotent duplicate `clientMsgId` handling, offline queuing/catch-up replay on reconnect, typing timeout cleanup, and oversized payload rejection.
6. **Ubuntu Server + Tailscale Deployment Setup**
   - Create `systemd` service definition, UFW firewall rules locked to `tailscale0` + SSH, optional `tailscale serve` / Caddy HTTPS proxy (`wss://`), SQLite backup cron/timer, and deployment/runbook instructions for Tailscale SSH administration.
7. **Coordinate Electron Main-Process Integration (`wsTransport.js` — Frontend/Main Handoff)**
   - Implement `WsTransport` matching `MockTransport`'s `EventEmitter` API (`connect`, `disconnect`, `sendTyping`, `sendMessage`, `'message'`, `'typing'`, `'status'`), per-user config persistence in `app.getPath('userData')` (outside `.exe`), connection status badge/error handling in `preload.js` + `chatOverlay.js`, and rebuild `ChatyPet.exe`.

---

## 17. Important Files and Their Responsibilities

| File | Current Role & Backend Relevance |
| :--- | :--- |
| [src/main/main.js](src/main/main.js) | Electron entry point; owns `BrowserWindow`, `Tray`, context menu, `isTrustedRenderer` guard, drag loop, and currently instantiates `MockTransport` (`app.whenReady()` lines `330-349`) and wires `'chat:send'`, `'chat:typing'`, `'chat:incoming'`, and `'chat:friend-typing'`. Primary swap point for real WebSocket transport. |
| [src/main/preload.js](src/main/preload.js) | Safe `contextBridge` API (`window.petApi`); exposes `sendMessage`, `sendTyping`, `onIncomingMessage`, `onFriendTyping`, and drag/window methods to the sandboxed renderer. Any new connection status or history APIs must be bridged here. |
| [src/main/transport/mockTransport.js](src/main/transport/mockTransport.js) | Defines the exact `EventEmitter` transport interface (`MockTransport`) currently used offline, including `maxLength = 2000`, `{ id, from, text, timestamp }` message shape, `{ from, isTyping }` typing shape, and `{ ok, message?, error? }` send result. |
| [src/main/windowBounds.js](src/main/windowBounds.js) | Pure math module (`clampWindowToMascotBounds`, `selectTargetDisplay`) keeping mascot movement corner-free and multi-monitor safe; unrelated to networking. |
| [src/renderer/ui/chatOverlay.js](src/renderer/ui/chatOverlay.js) | Overlay controller; handles compose submission (`submitCompose`), typing debounce (`1200 ms`), `petApi.onIncomingMessage` / `onFriendTyping`, click-through hit testing, and single-card UI rendering (`activeCard`). Contains the current silent error return and `1500 ms` preview timer that Task 2 integration should update. |
| [src/renderer/pet/stateMachine.js](src/renderer/pet/stateMachine.js) | Animates mascot states driven by user & peer actions (`setComposing`, `onMessageSent`, `setFriendTyping`, `onMessageReceived`). Backend typing/delivery events map straight into these hooks. |
| [src/renderer/index.html](src/renderer/index.html) | Defines DOM IDs (`#status-card`, `#compose-bar`, `#compose-input` with `maxlength="2000"`, `#dock`, `#pet-canvas`) and strict CSP (`default-src 'self'`), keeping sockets out of the renderer. |
| [src/renderer/styles.css](src/renderer/styles.css) | Visual styling for cards (`working`, `success`, `incoming`, `typing` badges), dock, compose bar, and overlay canvas. |
| [src/renderer/pet/sprites.js](src/renderer/pet/sprites.js), [renderer.js](src/renderer/pet/renderer.js), [palette.js](src/renderer/pet/palette.js) | HiDPI vector mascot geometry, pose solver, and Canvas2D drawing engine (`STAGE_W=112`, `STAGE_H=136`, `MODEL_SCALE=0.78`). |
| [package.json](package.json) | Declares scripts (`start`, `test`, `build:exe`), `electron` `45.7.0`, `electron-builder` portable config (`compression: "store"`, `build.files: ["src/**/*", "assets/**/*", "package.json"]`). Critical to check before adding runtime packages to `ChatyPet.exe`. |
| [scripts/copy-exe.js](scripts/copy-exe.js) & [scripts/generate-icons.js](scripts/generate-icons.js) | Build helpers for copying `dist/ChatyPet.exe` to repo root and generating `assets/icon.*` & `assets/tray.png`. |
| [tests/mockTransport.test.js](tests/mockTransport.test.js), [stateMachine.test.js](tests/stateMachine.test.js), [windowBounds.test.js](tests/windowBounds.test.js) | Existing `node --test` suite (`10/10` passing tests). Shows expected contracts for transport behavior, state machine transitions, and window clamping. |
| [README.md](README.md) & [requirements.txt](requirements.txt) | Project documentation (including Smart App Control caveat) and recorded npm inventory snapshot. |
