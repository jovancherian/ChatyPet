const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { createChatServer } = require('../server/src/wsServer');
const { ChatDatabase } = require('../server/src/db');
const { generateToken } = require('../server/src/auth');
const { WsTransport } = require('../src/main/transport/wsTransport');

function setupPairDb(tmpDir) {
  const dbPath = path.join(tmpDir, 'chat.db');
  const db = new ChatDatabase(dbPath);
  db.upsertUser({ id: 'user_a', displayName: 'Alice' });
  db.upsertUser({ id: 'user_b', displayName: 'Bob' });
  db.ensureConversation('conv_default', ['user_a', 'user_b']);
  const tokenA = generateToken();
  const tokenB = generateToken();
  db.issueToken({ userId: 'user_a', rawToken: tokenA, label: 'a' });
  db.issueToken({ userId: 'user_b', rawToken: tokenB, label: 'b' });
  db.close();
  return { dbPath, tokenA, tokenB };
}

function waitForStatus(transport, predicate, timeoutMs = 3000) {
  if (predicate(transport.getStatus())) {
    return Promise.resolve(transport.getStatus());
  }
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => {
      transport.off('status', onStatus);
      reject(new Error(`Timed out waiting for transport status; last=${JSON.stringify(transport.getStatus())}`));
    }, timeoutMs);
    function onStatus(st) {
      if (predicate(st)) {
        clearTimeout(t);
        transport.off('status', onStatus);
        resolve(st);
      }
    }
    transport.on('status', onStatus);
  });
}

test('WsTransport two-client send, delivery ack, fail-fast when disconnected, and idempotent manual retry', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'chatypet-wst-1-'));
  const { dbPath, tokenA, tokenB } = setupPairDb(tmp);
  const server = createChatServer({ port: 0, dbPath });
  const info = await server.start();

  const tA = new WsTransport({
    serverUrl: info.wsUrl,
    authToken: tokenA,
    deviceId: 'win-a',
    backoffStepsMs: [80, 160]
  });
  const tB = new WsTransport({
    serverUrl: info.wsUrl,
    authToken: tokenB,
    deviceId: 'win-b',
    backoffStepsMs: [80, 160]
  });

  try {
    const receivedByB = [];
    const deliveredToA = [];
    tB.on('message', (m) => {
      receivedByB.push(m);
      tB.sendAck(m.seq);
    });
    tA.on('delivered', (d) => deliveredToA.push(d));

    tA.connect();
    tB.connect();
    await Promise.all([
      waitForStatus(tA, (s) => s.state === 'connected'),
      waitForStatus(tB, (s) => s.state === 'connected')
    ]);

    // Live send
    const clientMsgId = crypto.randomUUID();
    const res1 = await tA.sendMessage('Hello via WsTransport', clientMsgId);
    assert.equal(res1.ok, true);
    assert.equal(res1.message.seq, 1);

    await new Promise((r) => setTimeout(r, 80));
    assert.equal(receivedByB.length, 1);
    assert.equal(receivedByB[0].text, 'Hello via WsTransport');
    assert.equal(receivedByB[0].senderName, 'Alice');
    assert.equal(deliveredToA.length, 1);
    assert.equal(deliveredToA[0].seq, 1);

    // Disconnect A -> send must fail fast (never auto-sent on reconnect)
    tA.disconnect();
    await waitForStatus(tA, (s) => s.state === 'disconnected');

    const retryId = crypto.randomUUID();
    const failedSend = await tA.sendMessage('Offline draft', retryId);
    assert.equal(failedSend.ok, false);
    assert.equal(failedSend.retryable, true);
    assert.equal(failedSend.clientMsgId, retryId);

    // Reconnect A -> wait briefly and verify 'Offline draft' was NOT auto-sent
    tA.connect();
    await waitForStatus(tA, (s) => s.state === 'connected');
    await new Promise((r) => setTimeout(r, 100));
    assert.equal(receivedByB.length, 1);

    // Manual retry with preserved clientMsgId succeeds
    const retried = await tA.sendMessage('Offline draft', retryId);
    assert.equal(retried.ok, true);
    assert.equal(retried.message.seq, 2);
    await new Promise((r) => setTimeout(r, 60));
    assert.equal(receivedByB.length, 2);
    assert.equal(receivedByB[1].text, 'Offline draft');
  } finally {
    tA.disconnect();
    tB.disconnect();
    await server.stop();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('WsTransport reconnects with backoff after server drop, replays missed messages, and stops on auth error', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'chatypet-wst-2-'));
  const { dbPath, tokenA, tokenB } = setupPairDb(tmp);

  let server = createChatServer({ port: 0, dbPath });
  const info = await server.start();
  const fixedPort = info.port;

  const tA = new WsTransport({
    serverUrl: info.wsUrl,
    authToken: tokenA,
    deviceId: 'win-a',
    backoffStepsMs: [80, 120]
  });
  const tB = new WsTransport({
    serverUrl: info.wsUrl,
    authToken: tokenB,
    deviceId: 'win-b',
    backoffStepsMs: [80, 120]
  });

  try {
    const missedOnA = [];
    tA.on('message', (m) => missedOnA.push(m));

    tA.connect();
    await waitForStatus(tA, (s) => s.state === 'connected');

    // Disconnect A, have B send while A is offline
    tA.disconnect();
    tB.connect();
    await waitForStatus(tB, (s) => s.state === 'connected');
    await tB.sendMessage('Missed while offline');

    // Reconnect A -> receives missed message with replayed=true
    tA.connect();
    await waitForStatus(tA, (s) => s.state === 'connected');
    await new Promise((r) => setTimeout(r, 80));
    assert.equal(missedOnA.length, 1);
    assert.equal(missedOnA[0].text, 'Missed while offline');
    assert.equal(missedOnA[0].replayed, true);
    assert.equal(tA.lastSeenSeq, 1);

    // Simulate server crash + restart on same port -> A auto-reconnects
    await server.stop();
    await waitForStatus(tA, (s) => s.state === 'reconnecting');

    server = createChatServer({ port: fixedPort, dbPath });
    await server.start();
    await waitForStatus(tA, (s) => s.state === 'connected', 4000);

    // Auth failure pauses automatic retries cleanly
    tA.disconnect();
    tA.configure({ authToken: 'cp_live_invalid_token' });
    tA.connect();
    const authErr = await waitForStatus(tA, (s) => s.state === 'auth_error');
    assert.equal(authErr.connected, false);
    assert.equal(tA._reconnectTimer, null);

    // Token decryption failure emits auth_error rather than unconfigured
    const decryptFailTransport = new WsTransport({
      serverUrl: info.wsUrl,
      authToken: '',
      tokenDecryptFailed: true
    });
    decryptFailTransport.connect();
    const decErrStatus = decryptFailTransport.getStatus();
    assert.equal(decErrStatus.state, 'auth_error');
    assert.match(decErrStatus.error, /could not be decrypted/i);
    const sendBlocked = await decryptFailTransport.sendMessage('test');
    assert.equal(sendBlocked.ok, false);
    assert.equal(sendBlocked.retryable, false);
    assert.match(sendBlocked.error, /could not be decrypted/i);
  } finally {
    tA.disconnect();
    tB.disconnect();
    await server.stop();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
