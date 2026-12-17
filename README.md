# ChatyPet

A standalone Windows desktop companion (`ChatyPet.exe`) inspired by Codex Pets, built with Electron and pixel-art canvas animations for low-distraction 1:1 communication.

Currently implemented as **Task 1 (UI/UX & Animations Preview)**: messages stay local via a mock transport while all mascot animations, desktop click-through, and chat cards work end-to-end.

---

## Features

- **Transparent Always-on-Top Overlay:** Click-through around the mascot and UI pills so you can keep working in other apps without distraction.
- **Full Pixel-Art Animation States:** Idle bobbing and blinking, hover arm wave, poke/click spark reaction, drag-and-drop dizzy/walk cycle, compose downward gaze, mini-laptop working animation, and reply celebration.
- **Messaging UI/UX:** Hover dock (`Compose`, `Voice` preview, collapse/expand chevron with `1` / `✓` badge), expandable compose pill (`+` quick-reaction chips, input, send button), and floating status/reply cards.
- **System Tray & Preview Controls:** Right-click the mascot or tray icon to trigger **Simulate Friend Reply**, **Simulate Friend Typing (2s)**, **Auto-Demo Reply on Send**, or **Reset Mascot Position**.

---

## Project Structure

```text
ChatyPet/
├── Animations/                 # Reference pet screenshots and clips
├── assets/                     # Generated icon.png, icon.ico, and tray.png
├── scripts/
│   ├── generate-icons.js       # Generates PNG/ICO assets from sprite matrices
│   └── copy-exe.js             # Copies built dist/ChatyPet.exe to repo root
├── src/
│   ├── main/
│   │   ├── main.js             # Electron window, tray, IPC, and drag clamping
│   │   ├── preload.js          # Safe contextBridge API (window.petApi)
│   │   └── transport/
│   │       └── mockTransport.js # Offline preview transport (no network calls)
│   └── renderer/
│       ├── index.html          # Overlay layout
│       ├── styles.css          # Frosted dark pill & card styling
│       ├── pet/                # Palette, sprite matrices, stateMachine, renderer
│       └── ui/                 # Dock, compose bar, and card controller
├── tests/                      # Automated unit tests (node --test)
├── ChatyPet.exe                # Standalone portable Windows executable
├── package.json                # Scripts and electron-builder config
└── requirements.txt            # Recorded Node.js / npm dependencies
```

---

## Prerequisites & Installation

- **Windows 10 / 11 (x64)**
- **Node.js `>= 24.19.0`** and **npm `>= 12.0.2`** (only needed for development or rebuilding `ChatyPet.exe`)

```powershell
npm.cmd install
node node_modules/electron/install.js
```

---

## Usage

Run the prebuilt [ChatyPet.exe](ChatyPet.exe) directly, or launch in development mode:

```powershell
npm.cmd start
```

- **Hover** over the mascot to reveal the action dock.
- **Click** the mascot to trigger the poke reaction; **drag** to move it anywhere on screen.
- **Click Compose** to open the message bar (`Enter` to send, `Esc` to close).
- **Right-click** the mascot or **System Tray** icon to simulate incoming friend replies and typing states.

---

## Testing & Building

Run the unit tests:

```powershell
npm.cmd test
```

Build the standalone portable `ChatyPet.exe`:

```powershell
npm.cmd run build:exe
```

---

## Roadmap

- **Task 1 (Completed):** Pixel-art mascot, animations, transparent overlay, messaging UI/UX, and `ChatyPet.exe` packaging.
- **Task 2 (Planned):** Self-hosted WebSocket + SQLite relay on Ubuntu Server over Tailscale (`wss://`) replacing `mockTransport.js`.

---

python "C:\Users\jovan\Documents\Codex-Chat-Stream\register.py"

> [!WARNING]
> This application is **not approved or signed by Microsoft**; to run `ChatyPet.exe`, Windows Defender **Smart App Control** must be turned **off**.
