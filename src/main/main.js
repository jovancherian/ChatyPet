const path = require('path');
const { fileURLToPath, pathToFileURL } = require('url');
const {
  app,
  BrowserWindow,
  Tray,
  Menu,
  ipcMain,
  screen,
  nativeImage
} = require('electron');
const { MockTransport } = require('./transport/mockTransport');

const WINDOW_W = 420;
const WINDOW_H = 390;

let mainWindow = null;
let tray = null;
let transport = null;
let dragOrigin = null;
let isAlwaysOnTop = true;

function clampToVirtualDisplays(x, y, w, h) {
  const displays = screen.getAllDisplays();
  if (!displays.length) return { x, y };

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const d of displays) {
    const b = d.workArea;
    minX = Math.min(minX, b.x);
    minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.width);
    maxY = Math.max(maxY, b.y + b.height);
  }

  return {
    x: Math.round(Math.min(Math.max(x, minX - 80), maxX - w + 80)),
    y: Math.round(Math.min(Math.max(y, minY - 60), maxY - h + 60))
  };
}

function getDefaultPosition() {
  const primary = screen.getPrimaryDisplay().workArea;
  return {
    x: Math.round(primary.x + primary.width - WINDOW_W - 24),
    y: Math.round(primary.y + primary.height - WINDOW_H - 12)
  };
}

function buildContextMenuTemplate() {
  return [
    {
      label: 'Simulate Friend Reply',
      click: () => {
        const samples = [
          'Hey! Ready whenever you are.',
          'Just pushed the latest commit 🚀',
          'Want to hop on a quick test?'
        ];
        const pick = samples[Math.floor(Math.random() * samples.length)];
        transport.simulateReply(pick);
      }
    },
    {
      label: 'Simulate Friend Typing (2s)',
      click: () => {
        transport.simulateFriendTyping(true);
        setTimeout(() => transport.simulateFriendTyping(false), 2000);
      }
    },
    {
      label: 'Auto-Demo Reply on Send',
      type: 'checkbox',
      checked: transport.autoDemoReply,
      click: (item) => {
        transport.setAutoDemoReply(item.checked);
        refreshTrayMenu();
      }
    },
    { type: 'separator' },
    {
      label: 'Always on Top',
      type: 'checkbox',
      checked: isAlwaysOnTop,
      click: (item) => {
        isAlwaysOnTop = item.checked;
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.setAlwaysOnTop(isAlwaysOnTop, isAlwaysOnTop ? 'screen-saver' : 'normal');
        }
        refreshTrayMenu();
      }
    },
    {
      label: 'Reset Mascot Position',
      click: () => {
        if (!mainWindow || mainWindow.isDestroyed()) return;
        const pos = getDefaultPosition();
        mainWindow.setPosition(pos.x, pos.y);
        mainWindow.show();
        mainWindow.webContents.send('pet:reset');
      }
    },
    {
      label: mainWindow && mainWindow.isVisible() ? 'Hide Mascot' : 'Show Mascot',
      click: () => {
        if (!mainWindow || mainWindow.isDestroyed()) return;
        if (mainWindow.isVisible()) {
          mainWindow.hide();
        } else {
          mainWindow.show();
        }
        refreshTrayMenu();
      }
    },
    { type: 'separator' },
    {
      label: 'Quit chat.exe',
      click: () => app.quit()
    }
  ];
}

function refreshTrayMenu() {
  if (!tray) return;
  tray.setContextMenu(Menu.buildFromTemplate(buildContextMenuTemplate()));
}

function createWindow() {
  const pos = getDefaultPosition();
  const iconPath = path.join(__dirname, '..', '..', 'assets', 'icon.png');
  const rendererPath = path.join(__dirname, '..', 'renderer', 'index.html');

  mainWindow = new BrowserWindow({
    width: WINDOW_W,
    height: WINDOW_H,
    x: pos.x,
    y: pos.y,
    transparent: true,
    frame: false,
    resizable: false,
    maximizable: false,
    minimizable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    hasShadow: false,
    backgroundColor: '#00000000',
    icon: iconPath,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true
    }
  });

  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event) => event.preventDefault());

  mainWindow.setAlwaysOnTop(true, 'screen-saver');
  mainWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  mainWindow.setIgnoreMouseEvents(true, { forward: true });
  mainWindow.loadFile(rendererPath);
}

function isTrustedRenderer(event) {
  if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents) {
    return false;
  }

  const frame = event.senderFrame;
  if (!frame || frame !== event.sender.mainFrame) return false;

  try {
    const url = new URL(frame.url);
    return url.protocol === 'file:' &&
      path.resolve(fileURLToPath(url)) === path.resolve(path.join(__dirname, '..', 'renderer', 'index.html')) &&
      url.href === pathToFileURL(path.join(__dirname, '..', 'renderer', 'index.html')).href;
  } catch {
    return false;
  }
}

function createTray() {
  const trayPath = path.join(__dirname, '..', '..', 'assets', 'tray.png');
  const image = nativeImage.createFromPath(trayPath);
  tray = new Tray(image);
  tray.setToolTip('Codex Pet Chat (UI Preview)');
  refreshTrayMenu();

  tray.on('click', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (mainWindow.isVisible()) {
      mainWindow.focus();
    } else {
      mainWindow.show();
    }
    refreshTrayMenu();
  });
}

function wireIpc() {
  ipcMain.on('window:set-ignore-mouse', (event, ignore) => {
    if (!isTrustedRenderer(event)) return;
    if (!mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.setIgnoreMouseEvents(Boolean(ignore), { forward: true });
  });

  ipcMain.on('window:focus', (event) => {
    if (!isTrustedRenderer(event)) return;
    if (!mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.focus();
  });

  ipcMain.on('window:begin-drag', (event) => {
    if (!isTrustedRenderer(event)) return;
    if (!mainWindow || mainWindow.isDestroyed()) return;
    dragOrigin = {
      cursor: screen.getCursorScreenPoint(),
      bounds: mainWindow.getBounds()
    };
  });

  ipcMain.handle('window:move-drag', (event) => {
    if (!isTrustedRenderer(event)) return { moved: 0 };
    if (!mainWindow || mainWindow.isDestroyed() || !dragOrigin) {
      return { moved: 0 };
    }
    const cur = screen.getCursorScreenPoint();
    const dx = cur.x - dragOrigin.cursor.x;
    const dy = cur.y - dragOrigin.cursor.y;
    const clamped = clampToVirtualDisplays(
      dragOrigin.bounds.x + dx,
      dragOrigin.bounds.y + dy,
      dragOrigin.bounds.width,
      dragOrigin.bounds.height
    );
    mainWindow.setPosition(clamped.x, clamped.y);
    return { dx, dy, moved: Math.hypot(dx, dy) };
  });

  ipcMain.on('window:end-drag', (event) => {
    if (!isTrustedRenderer(event)) return;
    dragOrigin = null;
  });

  ipcMain.handle('chat:send', (event, text) => {
    if (!isTrustedRenderer(event)) return { ok: false, error: 'Untrusted renderer.' };
    return transport.sendMessage(text);
  });

  ipcMain.on('chat:typing', (event, isTyping) => {
    if (!isTrustedRenderer(event)) return;
    transport.sendTyping(isTyping);
  });

  ipcMain.on('window:context-menu', (event) => {
    if (!isTrustedRenderer(event)) return;
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const menu = Menu.buildFromTemplate(buildContextMenuTemplate());
    menu.popup({ window: mainWindow });
  });
}

const gotSingleLock = app.requestSingleInstanceLock();
if (!gotSingleLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    transport = new MockTransport({ autoDemoReply: false });
    transport.connect();

    transport.on('message', (msg) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('chat:incoming', msg);
      }
    });

    transport.on('typing', (payload) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('chat:friend-typing', payload);
      }
    });

    wireIpc();
    createWindow();
    createTray();
  });

  app.on('before-quit', () => {
    if (transport) transport.disconnect();
  });

  app.on('window-all-closed', () => {
    // Keep alive via tray unless explicitly quit
  });
}
