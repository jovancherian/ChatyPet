const fs = require('fs');
const path = require('path');
const { pathToFileURL, fileURLToPath } = require('url');
const { BrowserWindow, ipcMain, dialog } = require('electron');

function createSettingsWindowController({ configStore, onSettingsSaved, getParentWindow }) {
  let settingsWin = null;
  let ipcWired = false;
  const settingsHtmlPath = path.resolve(__dirname, '..', 'renderer', 'settings.html');

  function isTrustedSettingsRenderer(event) {
    if (!settingsWin || settingsWin.isDestroyed() || event.sender !== settingsWin.webContents) {
      return false;
    }
    const frame = event.senderFrame;
    if (!frame || frame !== event.sender.mainFrame) return false;
    try {
      const url = new URL(frame.url);
      return url.protocol === 'file:' &&
        path.resolve(fileURLToPath(url)) === settingsHtmlPath &&
        url.href === pathToFileURL(settingsHtmlPath).href;
    } catch {
      return false;
    }
  }

  function wireSettingsIpc() {
    if (ipcWired) return;
    ipcWired = true;

    ipcMain.handle('settings:get', (event) => {
      if (!isTrustedSettingsRenderer(event)) return null;
      return configStore.getPublicSettings();
    });

    ipcMain.handle('settings:save', async (event, payload) => {
      if (!isTrustedSettingsRenderer(event)) {
        return { ok: false, error: 'Untrusted settings renderer.' };
      }
      const result = await configStore.updateSettings({
        ...(payload || {}),
        validateForLive: payload && payload.mode === 'ws'
      });
      if (result.ok && typeof onSettingsSaved === 'function') {
        onSettingsSaved(result.settings);
      }
      return result;
    });

    ipcMain.on('settings:close', (event) => {
      if (!isTrustedSettingsRenderer(event)) return;
      if (settingsWin && !settingsWin.isDestroyed()) {
        settingsWin.close();
      }
    });
  }

  function open() {
    wireSettingsIpc();

    if (!fs.existsSync(settingsHtmlPath)) {
      const info = configStore.getPublicSettings();
      const parent = typeof getParentWindow === 'function' ? getParentWindow() : null;
      dialog.showMessageBox(parent && !parent.isDestroyed() ? parent : undefined, {
        type: 'info',
        title: 'ChatyPet Server Settings',
        message: 'Settings UI (src/renderer/settings.html) has not been created by the frontend agent yet.',
        detail: `Profile: ${info.profileName}\nMode: ${info.mode}\nConfig file: ${info.configPath}\nServer URL: ${info.serverUrl || '(not set)'}\nToken saved: ${info.hasToken ? 'Yes' : 'No'}`
      });
      return null;
    }

    if (settingsWin && !settingsWin.isDestroyed()) {
      settingsWin.show();
      settingsWin.focus();
      return settingsWin;
    }

    const iconPath = path.resolve(__dirname, '..', '..', 'assets', 'icon.png');
    settingsWin = new BrowserWindow({
      width: 440,
      height: 490,
      resizable: false,
      minimizable: false,
      maximizable: false,
      title: `ChatyPet Server Settings (${configStore.profileName})`,
      backgroundColor: '#14161b',
      icon: iconPath,
      webPreferences: {
        preload: path.join(__dirname, 'settingsPreload.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webSecurity: true
      }
    });

    settingsWin.setMenuBarVisibility(false);
    settingsWin.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    settingsWin.webContents.on('will-navigate', (e) => e.preventDefault());
    settingsWin.on('closed', () => {
      settingsWin = null;
    });
    settingsWin.loadFile(settingsHtmlPath);
    return settingsWin;
  }

  function close() {
    if (settingsWin && !settingsWin.isDestroyed()) {
      settingsWin.close();
    }
    settingsWin = null;
  }

  return { open, close };
}

module.exports = { createSettingsWindowController };
