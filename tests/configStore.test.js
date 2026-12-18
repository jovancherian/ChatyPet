const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { ConfigStore, validateServerUrl } = require('../src/main/configStore');

function makeFakeSafeStorage(available = true) {
  return {
    isEncryptionAvailable: () => available,
    encryptString: (str) => Buffer.from(`ENC:${str}`, 'utf8'),
    decryptString: (buf) => {
      const text = buf.toString('utf8');
      if (!text.startsWith('ENC:')) throw new Error('Invalid ciphertext');
      return text.slice(4);
    }
  };
}

test('validateServerUrl permits wss:// and local ws:// loopback, rejects non-loopback ws://', () => {
  assert.equal(validateServerUrl('wss://pet.tailnet.ts.net').ok, true);
  assert.equal(validateServerUrl('wss://pet.tailnet.ts.net').url, 'wss://pet.tailnet.ts.net/ws');
  assert.equal(validateServerUrl('ws://127.0.0.1:3847/ws').ok, true);
  assert.equal(validateServerUrl('ws://localhost:3847').ok, true);
  assert.equal(validateServerUrl('ws://100.80.1.2:3847/ws').ok, false);
  assert.equal(validateServerUrl('https://example.com').ok, false);
});

test('ConfigStore encrypts bearer token via safeStorage, hides it from public settings, and isolates profiles', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'chatypet-cfg-'));
  try {
    const fakeSafe = makeFakeSafeStorage(true);
    const dirA = path.join(tmp, 'profiles', 'clientA');
    const dirB = path.join(tmp, 'profiles', 'clientB');

    const storeA = new ConfigStore({ userDataDir: dirA, profileName: 'clientA', safeStorage: fakeSafe });
    const storeB = new ConfigStore({ userDataDir: dirB, profileName: 'clientB', safeStorage: fakeSafe });
    await storeA.init();
    await storeB.init();

    const saveA = await storeA.updateSettings({
      mode: 'ws',
      serverUrl: 'ws://127.0.0.1:3847/ws',
      authToken: 'cp_live_secret_token_alpha_9999',
      myDisplayName: 'Jovan',
      peerDisplayName: 'Friend',
      validateForLive: true
    });
    assert.equal(saveA.ok, true);

    const diskJson = fs.readFileSync(path.join(dirA, 'config.json'), 'utf8');
    assert.equal(diskJson.includes('cp_live_secret_token_alpha_9999'), false, 'raw token must never be written in plaintext');
    assert.ok(diskJson.includes('encryptedToken'));

    const publicA = storeA.getPublicSettings();
    assert.equal(publicA.hasToken, true);
    assert.equal(publicA.tokenLast4, '9999');
    assert.equal('authToken' in publicA, false);
    assert.equal('encryptedToken' in publicA, false);

    // Reload from disk
    const reloadedA = new ConfigStore({ userDataDir: dirA, profileName: 'clientA', safeStorage: fakeSafe });
    await reloadedA.init();
    assert.equal(reloadedA.getAuthToken(), 'cp_live_secret_token_alpha_9999');

    // Profile B stays independent
    assert.equal(storeB.getPublicSettings().hasToken, false);
    assert.notEqual(reloadedA.getPublicSettings().deviceId, storeB.getPublicSettings().deviceId);

    // Changing serverUrl resets lastSeenSeq so a new server starts cleanly from seq 0
    reloadedA.setLastSeenSeq(42);
    assert.equal(reloadedA.getPublicSettings().lastSeenSeq, 42);
    await reloadedA.updateSettings({ serverUrl: 'wss://prod.tailnet.ts.net/ws' });
    assert.equal(reloadedA.getPublicSettings().lastSeenSeq, 0);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('ConfigStore refuses to save plaintext token when safeStorage is unavailable', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'chatypet-cfg-noenc-'));
  try {
    const store = new ConfigStore({
      userDataDir: tmp,
      safeStorage: makeFakeSafeStorage(false)
    });
    await store.init();
    const res = await store.updateSettings({
      mode: 'ws',
      serverUrl: 'wss://prod.tailnet.ts.net/ws',
      authToken: 'cp_live_secret'
    });
    assert.equal(res.ok, false);
    assert.match(res.error, /safeStorage/i);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('ConfigStore uses async safeStorage APIs, handles shouldReEncrypt, and flags decrypt failures', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'chatypet-cfg-async-'));
  try {
    let syncCalled = false;
    let encryptCalls = 0;
    const asyncSafe = {
      isAsyncEncryptionAvailable: async () => true,
      isEncryptionAvailable: () => { syncCalled = true; return true; },
      encryptStringAsync: async (str) => {
        encryptCalls += 1;
        return Buffer.from(`V2:${str}`, 'utf8');
      },
      decryptStringAsync: async (buf) => {
        const text = buf.toString('utf8');
        if (text.startsWith('V1:')) {
          return { result: text.slice(3), shouldReEncrypt: true };
        }
        if (text.startsWith('V2:')) {
          return { result: text.slice(3), shouldReEncrypt: false };
        }
        throw new Error('Decryption failed');
      },
      encryptString: () => { syncCalled = true; throw new Error('sync should not be called'); },
      decryptString: () => { syncCalled = true; throw new Error('sync should not be called'); }
    };

    const store = new ConfigStore({ userDataDir: tmp, safeStorage: asyncSafe });
    await store.init();
    await store.updateSettings({
      mode: 'ws',
      serverUrl: 'ws://127.0.0.1:3847/ws',
      authToken: 'cp_live_async_token'
    });
    assert.equal(syncCalled, false);
    assert.equal(encryptCalls, 1);
    assert.equal(store.getAuthToken(), 'cp_live_async_token');

    // Simulate V1 ciphertext requiring re-encryption on init()
    const raw = JSON.parse(fs.readFileSync(path.join(tmp, 'config.json'), 'utf8'));
    raw.encryptedToken = Buffer.from('V1:cp_live_upgraded', 'utf8').toString('base64');
    fs.writeFileSync(path.join(tmp, 'config.json'), JSON.stringify(raw));

    const upgraded = new ConfigStore({ userDataDir: tmp, safeStorage: asyncSafe });
    await upgraded.init();
    assert.equal(upgraded.getAuthToken(), 'cp_live_upgraded');
    assert.equal(encryptCalls, 2);
    assert.equal(syncCalled, false);

    // Simulate corrupted/unreadable key (e.g. force-killed before Local State flush)
    const badRaw = JSON.parse(fs.readFileSync(path.join(tmp, 'config.json'), 'utf8'));
    badRaw.encryptedToken = Buffer.from('CORRUPT', 'utf8').toString('base64');
    fs.writeFileSync(path.join(tmp, 'config.json'), JSON.stringify(badRaw));

    const failed = new ConfigStore({ userDataDir: tmp, safeStorage: asyncSafe });
    await failed.init();
    assert.equal(failed.getAuthToken(), '');
    assert.equal(failed.hasDecryptError(), true);
    assert.equal(failed.getPublicSettings().tokenDecryptFailed, true);
    assert.equal(failed.getPublicSettings().hasToken, false);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
