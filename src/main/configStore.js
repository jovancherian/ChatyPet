const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DEFAULT_CONFIG = Object.freeze({
  version: 1,
  mode: 'ws', // 'ws' | 'mock'
  serverUrl: '',
  encryptedToken: null,
  tokenLast4: '',
  myDisplayName: '',
  peerDisplayName: '',
  lastSeenSeq: 0,
  deviceId: ''
});

function validateServerUrl(rawUrl) {
  const value = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!value) {
    return { ok: true, url: '' };
  }

  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    return { ok: false, error: 'Server URL must be a valid WebSocket URL (e.g., wss://host.tailnet.ts.net/ws).' };
  }

  if (parsed.protocol === 'wss:') {
    if (!parsed.pathname || parsed.pathname === '/') {
      parsed.pathname = '/ws';
    }
    return { ok: true, url: parsed.toString() };
  }

  if (parsed.protocol === 'ws:') {
    const host = parsed.hostname.toLowerCase();
    const isLoopback = host === '127.0.0.1' || host === 'localhost' || host === '::1' || host === '[::1]';
    if (!isLoopback) {
      return {
        ok: false,
        error: 'Plain ws:// is only allowed for local loopback development (localhost / 127.0.0.1). Use wss:// over Tailscale Serve.'
      };
    }
    if (!parsed.pathname || parsed.pathname === '/') {
      parsed.pathname = '/ws';
    }
    return { ok: true, url: parsed.toString() };
  }

  return { ok: false, error: 'Server URL must start with wss:// (or ws://localhost for local dev).' };
}

function getDefaultSafeStorage() {
  try {
    const electron = require('electron');
    return electron && electron.safeStorage ? electron.safeStorage : null;
  } catch {
    return null;
  }
}

class ConfigStore {
  constructor(options = {}) {
    if (!options.userDataDir) {
      throw new Error('ConfigStore requires userDataDir');
    }
    this.userDataDir = options.userDataDir;
    this.configPath = path.join(this.userDataDir, 'config.json');
    this.safeStorage = options.safeStorage !== undefined ? options.safeStorage : getDefaultSafeStorage();
    this.profileName = options.profileName || 'default';
    this._encryptionAvailable = null;
    this._cachedToken = '';
    this._decryptFailed = false;
    this._data = this._loadFromDisk();
  }

  async _checkEncryptionAvailableAsync() {
    if (this.safeStorage && typeof this.safeStorage.isAsyncEncryptionAvailable === 'function') {
      try {
        this._encryptionAvailable = Boolean(await this.safeStorage.isAsyncEncryptionAvailable());
        return this._encryptionAvailable;
      } catch {
        this._encryptionAvailable = false;
        return false;
      }
    }
    if (this.safeStorage && typeof this.safeStorage.isEncryptionAvailable === 'function') {
      this._encryptionAvailable = Boolean(this.safeStorage.isEncryptionAvailable());
      return this._encryptionAvailable;
    }
    this._encryptionAvailable = false;
    return false;
  }

  async _encryptTokenAsync(rawToken) {
    if (this.safeStorage && typeof this.safeStorage.encryptStringAsync === 'function') {
      return await this.safeStorage.encryptStringAsync(rawToken);
    }
    return this.safeStorage.encryptString(rawToken);
  }

  async _decryptTokenAsync(buf) {
    if (this.safeStorage && typeof this.safeStorage.decryptStringAsync === 'function') {
      const res = await this.safeStorage.decryptStringAsync(buf);
      if (res && typeof res === 'object') {
        return {
          result: typeof res.result === 'string' ? res.result : '',
          shouldReEncrypt: Boolean(res.shouldReEncrypt)
        };
      }
      return { result: typeof res === 'string' ? res : '', shouldReEncrypt: false };
    }
    const result = this.safeStorage.decryptString(buf);
    return { result: typeof result === 'string' ? result : '', shouldReEncrypt: false };
  }

  async init() {
    await this._checkEncryptionAvailableAsync();
    this._cachedToken = '';
    this._decryptFailed = false;

    if (this._data.encryptedToken && this.isEncryptionAvailable()) {
      try {
        const buf = Buffer.from(this._data.encryptedToken, 'base64');
        const { result, shouldReEncrypt } = await this._decryptTokenAsync(buf);
        this._cachedToken = result;
        if (shouldReEncrypt && result) {
          const reEncrypted = await this._encryptTokenAsync(result);
          this._data.encryptedToken = Buffer.from(reEncrypted).toString('base64');
          this._saveToDisk();
        }
      } catch {
        this._cachedToken = '';
        this._decryptFailed = true;
      }
    }
    return this._encryptionAvailable;
  }

  isEncryptionAvailable() {
    if (this._encryptionAvailable !== null) {
      return this._encryptionAvailable;
    }
    return Boolean(this.safeStorage && typeof this.safeStorage.isEncryptionAvailable === 'function' && this.safeStorage.isEncryptionAvailable());
  }

  _loadFromDisk() {
    let raw = {};
    try {
      if (fs.existsSync(this.configPath)) {
        const text = fs.readFileSync(this.configPath, 'utf8');
        const parsed = JSON.parse(text);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          raw = parsed;
        }
      }
    } catch {
      raw = {};
    }

    const merged = {
      ...DEFAULT_CONFIG,
      ...raw
    };

    if (!merged.deviceId || typeof merged.deviceId !== 'string') {
      merged.deviceId = `win-${crypto.randomUUID()}`;
    }
    if (merged.mode !== 'ws' && merged.mode !== 'mock') {
      merged.mode = 'ws';
    }
    if (!Number.isInteger(merged.lastSeenSeq) || merged.lastSeenSeq < 0) {
      merged.lastSeenSeq = 0;
    }

    return merged;
  }

  _saveToDisk() {
    fs.mkdirSync(this.userDataDir, { recursive: true });
    const tmpPath = `${this.configPath}.${process.pid}.tmp`;
    const serialized = JSON.stringify(this._data, null, 2);
    fs.writeFileSync(tmpPath, serialized, { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmpPath, this.configPath);
  }

  getAuthToken() {
    if (!this._data.encryptedToken) return '';
    if (this._cachedToken) return this._cachedToken;
    if (this._decryptFailed) return '';
    if (!this.isEncryptionAvailable()) {
      return '';
    }
    if (typeof this.safeStorage.decryptString === 'function') {
      try {
        const buf = Buffer.from(this._data.encryptedToken, 'base64');
        this._cachedToken = this.safeStorage.decryptString(buf);
        return this._cachedToken;
      } catch {
        this._decryptFailed = true;
        return '';
      }
    }
    return '';
  }

  hasDecryptError() {
    return this._decryptFailed;
  }

  getPublicSettings() {
    const hasToken = Boolean(this._data.encryptedToken) && !this._decryptFailed;
    return {
      mode: this._data.mode,
      serverUrl: this._data.serverUrl || '',
      hasToken,
      tokenDecryptFailed: this._decryptFailed,
      tokenLast4: hasToken ? (this._data.tokenLast4 || '') : '',
      myDisplayName: this._data.myDisplayName || '',
      peerDisplayName: this._data.peerDisplayName || '',
      lastSeenSeq: this._data.lastSeenSeq || 0,
      deviceId: this._data.deviceId,
      profileName: this.profileName,
      configPath: this.configPath,
      encryptionAvailable: this.isEncryptionAvailable()
    };
  }

  getTransportConfig() {
    return {
      mode: this._data.mode,
      serverUrl: this._data.serverUrl || '',
      authToken: this.getAuthToken(),
      tokenDecryptFailed: this._decryptFailed,
      myDisplayName: this._data.myDisplayName || '',
      peerDisplayName: this._data.peerDisplayName || '',
      lastSeenSeq: this._data.lastSeenSeq || 0,
      deviceId: this._data.deviceId
    };
  }

  async updateSettings(patch = {}) {
    if (this._encryptionAvailable === null) {
      await this._checkEncryptionAvailableAsync();
    }

    const next = { ...this._data };
    let nextCachedToken = this._cachedToken;
    let nextDecryptFailed = this._decryptFailed;

    if (patch.mode !== undefined) {
      if (patch.mode !== 'ws' && patch.mode !== 'mock') {
        return { ok: false, error: 'Invalid mode. Expected "ws" or "mock".' };
      }
      next.mode = patch.mode;
    }

    if (patch.serverUrl !== undefined) {
      const urlCheck = validateServerUrl(patch.serverUrl);
      if (!urlCheck.ok) {
        return { ok: false, error: urlCheck.error };
      }
      if (urlCheck.url !== this._data.serverUrl) {
        next.lastSeenSeq = 0;
      }
      next.serverUrl = urlCheck.url;
    }

    if (patch.myDisplayName !== undefined) {
      next.myDisplayName = String(patch.myDisplayName || '').trim().slice(0, 64);
    }

    if (patch.peerDisplayName !== undefined) {
      next.peerDisplayName = String(patch.peerDisplayName || '').trim().slice(0, 64);
    }

    if (patch.clearToken === true) {
      next.encryptedToken = null;
      next.tokenLast4 = '';
      nextCachedToken = '';
      nextDecryptFailed = false;
    } else if (typeof patch.authToken === 'string' && patch.authToken.trim().length > 0) {
      const rawToken = patch.authToken.trim();
      if (!this.isEncryptionAvailable()) {
        return {
          ok: false,
          error: 'OS credential encryption (Electron safeStorage) is unavailable; refusing to store plaintext token.'
        };
      }
      const encryptedBuf = await this._encryptTokenAsync(rawToken);
      next.encryptedToken = Buffer.from(encryptedBuf).toString('base64');
      next.tokenLast4 = rawToken.length >= 4 ? rawToken.slice(-4) : rawToken;
      nextCachedToken = rawToken;
      nextDecryptFailed = false;
    }

    if (patch.resetSyncCursor === true) {
      next.lastSeenSeq = 0;
    } else if (patch.lastSeenSeq !== undefined) {
      const parsed = Number(patch.lastSeenSeq);
      if (!Number.isInteger(parsed) || parsed < 0) {
        return { ok: false, error: 'lastSeenSeq must be a non-negative integer.' };
      }
      next.lastSeenSeq = parsed;
    }

    if (next.mode === 'ws' && patch.validateForLive === true) {
      if (!next.serverUrl) {
        return { ok: false, error: 'Server URL is required in WebSocket mode.' };
      }
      if (!next.encryptedToken || nextDecryptFailed) {
        return { ok: false, error: 'Authentication token is required in WebSocket mode.' };
      }
    }

    this._data = next;
    this._cachedToken = nextCachedToken;
    this._decryptFailed = nextDecryptFailed;
    this._saveToDisk();
    return { ok: true, settings: this.getPublicSettings() };
  }

  setLastSeenSeq(seq) {
    const parsed = Number(seq);
    if (!Number.isInteger(parsed) || parsed < 0) return false;
    if (parsed <= this._data.lastSeenSeq) return false;
    this._data.lastSeenSeq = parsed;
    this._saveToDisk();
    return true;
  }
}

module.exports = {
  ConfigStore,
  DEFAULT_CONFIG,
  validateServerUrl
};
