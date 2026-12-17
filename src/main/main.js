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
const { clampWindowToMascotBounds } = require('./windowBounds');

const WINDOW_W = 376;
const WINDOW_H = 364;
// Mascot silhouette bounds inside the 376x364 overlay window (matching #pet-stage 112x136 @ MODEL_SCALE=0.78)
const MASCOT_INSET = {
  left: 147,
  right: 147,
  top: 143,
  bottom: 110
};

let mainWindow = null;
let tray = null;
let transport = null;
let dragState = null;
let dragTimer = null;
let isAlwaysOnTop = true;

function getDefaultPosition() {
  const primary = screen.getPrimaryDisplay().workArea;
  const rawX = primary.x + primary.width - (WINDOW_W - MASCOT_INSET.right) - 24;
  const rawY = primary.y + primary.height - WINDOW_H + 14;
  return clampWindowToMascotBounds(
    rawX,
    rawY,
    WINDOW_W,
    WINDOW_H,
    MASCOT_INSET,
    screen.getAllDisplays()
  );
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
      label: 'Quit ChatyPet.exe',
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
  mainWindow.on('blur', () => {
    if (dragState) {
      stopDragLoop();
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.setIgnoreMouseEvents(true, { forward: true });
      }
    }
  });
  mainWindow.on('closed', () => {
    stopDragLoop();
  });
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
  tray.setToolTip('ChatyPet (UI Preview)');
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

function stepDrag() {
  if (!dragState || !mainWindow || mainWindow.isDestroyed()) {
    stopDragLoop();
    return 0;
  }

  const cur = screen.getCursorScreenPoint();
  if (cur.x === dragState.lastCursor.x && cur.y === dragState.lastCursor.y) {
    return dragState.maxMoved;
  }

  const dxTick = cur.x - dragState.lastCursor.x;
  dragState.lastCursor = cur;

  const totalMoved = Math.hypot(cur.x - dragState.startCursor.x, cur.y - dragState.startCursor.y);
  dragState.maxMoved = Math.max(dragState.maxMoved, totalMoved);

  const clamped = clampWindowToMascotBounds(
    cur.x - dragState.offsetX,
    cur.y - dragState.offsetY,
    WINDOW_W,
    WINDOW_H,
    MASCOT_INSET,
    screen.getAllDisplays()
  );

  if (clamped.x !== dragState.lastWinX || clamped.y !== dragState.lastWinY) {
    dragState.lastWinX = clamped.x;
    dragState.lastWinY = clamped.y;
    mainWindow.setBounds({ x: clamped.x, y: clamped.y, width: WINDOW_W, height: WINDOW_H });
  }

  if (Math.abs(dxTick) > 0 && mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('pet:drag-step', {
      dx: dxTick,
      moved: dragState.maxMoved
    });
  }

  return dragState.maxMoved;
}

function stopDragLoop() {
  if (dragTimer) {
    clearInterval(dragTimer);
    dragTimer = null;
  }
  const moved = dragState ? dragState.maxMoved : 0;
  dragState = null;
  return moved;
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
    stopDragLoop();
    const cursor = screen.getCursorScreenPoint();
    const bounds = mainWindow.getBounds();
    dragState = {
      offsetX: cursor.x - bounds.x,
      offsetY: cursor.y - bounds.y,
      startCursor: cursor,
      lastCursor: cursor,
      lastWinX: bounds.x,
      lastWinY: bounds.y,
      maxMoved: 0
    };
    dragTimer = setInterval(stepDrag, 8);
  });

  ipcMain.handle('window:end-drag', (event) => {
    if (!isTrustedRenderer(event)) return { moved: 0 };
    if (dragState) {
      stepDrag();
    }
    const moved = stopDragLoop();
    return { moved };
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
    stopDragLoop();
    if (transport) transport.disconnect();
  });

  app.on('window-all-closed', () => {
    // Keep alive via tray unless explicitly quit
  });
}
