const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const WebSocket = require('ws');
const { createChatServer } = require('../src/wsServer');
const { ChatDatabase } = require('../src/db');
const { generateToken } = require('../src/auth');

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function connectWs(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const queue = [];
    const waiters = [];

    ws.on('message', (data) => {
      const parsed = JSON.parse(data.toString('utf8'));
      if (waiters.length > 0) {
        const w = waiters.shift();
        w.resolve(parsed);
      } else {
        queue.push(parsed);
      }
    });

    ws.on('open', () => {
      resolve({
        ws,
        send(frame) {
          ws.send(JSON.stringify(frame));
        },
        nextFrame(timeoutMs = 2000) {
          if (queue.length > 0) {
            return Promise.resolve(queue.shift());
          }
          return new Promise((res, rej) => {
            const t = setTimeout(() => {
              const idx = waiters.indexOf(entry);
              if (idx !== -1) waiters.splice(idx, 1);
              rej(new Error('Timed out waiting for WS frame'));
            }, timeoutMs);
            const entry = {
              resolve(val) {
                clearTimeout(t);
                res(val);
              }
            };
            waiters.push(entry);
          });
        },
        async nextOfType(type, timeoutMs = 2000) {
          const deadline = Date.now() + timeoutMs;
          const skipped = [];
          while (Date.now() < deadline) {
            const remaining = Math.max(20, deadline - Date.now());
            const frame = await this.nextFrame(remaining);
            if (frame.type === type) {
              queue.unshift(...skipped);
              return frame;
            }
            skipped.push(frame);
          }
          throw new Error(`Timed out waiting for frame type "${type}"`);
        },
        waitClose(timeoutMs = 2000) {
          if (ws.readyState === WebSocket.CLOSED) {
            return Promise.resolve({ code: 1000, reason: '' });
          }
          return new Promise((res, rej) => {
            const t = setTimeout(() => rej(new Error('Timed out waiting for close')), timeoutMs);
            ws.once('close', (code, reasonBuf) => {
              clearTimeout(t);
              res({ code, reason: reasonBuf.toString('utf8') });
            });
          });
        },
        close() {
          if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
            ws.close(1000);
          }
        }
      });
    });

    ws.on('error', reject);
  });
}

function httpGetJson(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      let body = '';
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => {
        resolve({ status: res.statusCode, json: JSON.parse(body) });
      });
    }).on('error', reject);
  });
}

function seedTwoUsers(dbPath) {
  const db = new ChatDatabase(dbPath);
  db.upsertUser({ id: 'user_a', displayName: 'Alice' });
  db.upsertUser({ id: 'user_b', displayName: 'Bob' });
  db.ensureConversation('conv_default', ['user_a', 'user_b']);
  const tokenA = generateToken();
  const tokenB = generateToken();
  const recA = db.issueToken({ userId: 'user_a', rawToken: tokenA, label: 'a1' });
  const recB = db.issueToken({ userId: 'user_b', rawToken: tokenB, label: 'b1' });
  db.close();
  return { tokenA, tokenB, recA, recB };
}

test('two-client messaging, delivery ack distinction, persistence, ordering, and health check', async () => {
  const tmp = makeTempDir('chatypet-srv-1-');
  const dbPath = path.join(tmp, 'chat.db');
  const { tokenA, tokenB } = seedTwoUsers(dbPath);

  const server = createChatServer({ port: 0, dbPath });
  const info = await server.start();

  try {
    const health = await httpGetJson(info.healthUrl);
    assert.equal(health.status, 200);
    assert.equal(health.json.ok, true);
    assert.equal(health.json.db, 'ok');

    const clientA = await connectWs(info.wsUrl);
    const clientB = await connectWs(info.wsUrl);

    clientA.send({ type: 'auth', v: 1, reqId: 'a1', payload: { token: tokenA, lastSeenSeq: 0, deviceId: 'devA' } });
    const authA = await clientA.nextOfType('auth:ok');
    assert.equal(authA.payload.userId, 'user_a');
    assert.equal(authA.payload.peerDisplayName, 'Bob');
    assert.equal(authA.payload.peerOnline, false);

    clientB.send({ type: 'auth', v: 1, reqId: 'b1', payload: { token: tokenB, lastSeenSeq: 0, deviceId: 'devB' } });
    const authB = await clientB.nextOfType('auth:ok');
    assert.equal(authB.payload.userId, 'user_b');
    assert.equal(authB.payload.peerDisplayName, 'Alice');
    assert.equal(authB.payload.peerOnline, true);

    const presenceOnA = await clientA.nextOfType('presence');
    assert.equal(presenceOnA.payload.userId, 'user_b');
    assert.equal(presenceOnA.payload.online, true);

    // Send 2 messages A -> B and verify persisted vs delivered distinction
    const msgId1 = crypto.randomUUID();
    const msgId2 = crypto.randomUUID();
    clientA.send({ type: 'message:send', v: 1, reqId: 's1', payload: { clientMsgId: msgId1, text: 'First message' } });
    const ackSaved1 = await clientA.nextOfType('message:ack_saved');
    assert.equal(ackSaved1.payload.seq, 1);
    assert.equal(ackSaved1.payload.peerDelivered, false); // Not yet ACKed by recipient

    const recvB1 = await clientB.nextOfType('message:new');
    assert.equal(recvB1.payload.seq, 1);
    assert.equal(recvB1.payload.text, 'First message');
    assert.equal(recvB1.payload.senderName, 'Alice');
    assert.equal(recvB1.payload.fromRole, 'friend');

    clientB.send({ type: 'message:ack', v: 1, payload: { seq: 1 } });
    const deliveredA1 = await clientA.nextOfType('message:delivered');
    assert.equal(deliveredA1.payload.seq, 1);
    assert.ok(typeof deliveredA1.payload.deliveredAt === 'number');

    // Reply B -> A
    clientB.send({ type: 'message:send', v: 1, reqId: 's2', payload: { clientMsgId: msgId2, text: 'Second reply' } });
    const ackSaved2 = await clientB.nextOfType('message:ack_saved');
    assert.equal(ackSaved2.payload.seq, 2);

    const recvA2 = await clientA.nextOfType('message:new');
    assert.equal(recvA2.payload.seq, 2);
    assert.equal(recvA2.payload.text, 'Second reply');
    assert.ok(recvA2.payload.timestamp >= recvB1.payload.timestamp);

    clientA.close();
    clientB.close();
  } finally {
    await server.stop();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('idempotent duplicate prevention, server restart recovery, and missed-message catch-up', async () => {
  const tmp = makeTempDir('chatypet-srv-2-');
  const dbPath = path.join(tmp, 'chat.db');
  const { tokenA, tokenB } = seedTwoUsers(dbPath);

  // Start server #1
  let server = createChatServer({ port: 0, dbPath });
  let info = await server.start();
  let savedTimestamp = 0;

  try {
    const clientA = await connectWs(info.wsUrl);
    clientA.send({ type: 'auth', v: 1, payload: { token: tokenA, lastSeenSeq: 0, deviceId: 'devA' } });
    await clientA.nextOfType('auth:ok');

    // Retry same clientMsgId twice while B is offline
    const dupId = crypto.randomUUID();
    clientA.send({ type: 'message:send', v: 1, reqId: 'r1', payload: { clientMsgId: dupId, text: 'Only once please' } });
    const ack1 = await clientA.nextOfType('message:ack_saved');
    savedTimestamp = ack1.payload.serverTimestamp;

    clientA.send({ type: 'message:send', v: 1, reqId: 'r2', payload: { clientMsgId: dupId, text: 'Only once please' } });
    const ack2 = await clientA.nextOfType('message:ack_saved');

    assert.equal(ack2.payload.id, ack1.payload.id);
    assert.equal(ack2.payload.seq, ack1.payload.seq);
    assert.equal(ack2.payload.serverTimestamp, savedTimestamp);

    // Send one more offline message
    clientA.send({ type: 'message:send', v: 1, reqId: 'r3', payload: { clientMsgId: crypto.randomUUID(), text: 'Second offline msg' } });
    const ack3 = await clientA.nextOfType('message:ack_saved');
    assert.equal(ack3.payload.seq, 2);
    clientA.close();
  } finally {
    await server.stop();
  }

  // Restart server #2 against the SAME SQLite file
  server = createChatServer({ port: 0, dbPath });
  info = await server.start();
  try {
    const clientB = await connectWs(info.wsUrl);
    clientB.send({ type: 'auth', v: 1, payload: { token: tokenB, lastSeenSeq: 0, deviceId: 'devB' } });
    const authB = await clientB.nextOfType('auth:ok');

    assert.equal(authB.payload.latestSeq, 2);
    assert.equal(authB.payload.missedMessages.length, 2);
    assert.equal(authB.payload.missedMessages[0].seq, 1);
    assert.equal(authB.payload.missedMessages[0].text, 'Only once please');
    assert.equal(authB.payload.missedMessages[0].timestamp, savedTimestamp);
    assert.equal(authB.payload.missedMessages[1].seq, 2);
    assert.equal(authB.payload.missedMessages[1].text, 'Second offline msg');

    // Reconnect B with lastSeenSeq = 1 -> only receives seq 2
    clientB.close();
    const clientB2 = await connectWs(info.wsUrl);
    clientB2.send({ type: 'auth', v: 1, payload: { token: tokenB, lastSeenSeq: 1, deviceId: 'devB' } });
    const authB2 = await clientB2.nextOfType('auth:ok');
    assert.equal(authB2.payload.missedMessages.length, 1);
    assert.equal(authB2.payload.missedMessages[0].seq, 2);

    // Send new message after restart -> seq continues at 3
    clientB2.send({ type: 'message:send', v: 1, reqId: 'b_after', payload: { clientMsgId: crypto.randomUUID(), text: 'After restart' } });
    const ackAfter = await clientB2.nextOfType('message:ack_saved');
    assert.equal(ackAfter.payload.seq, 3);
    clientB2.close();
  } finally {
    await server.stop();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('multi-device concurrent sessions and sender echo', async () => {
  const tmp = makeTempDir('chatypet-srv-3-');
  const dbPath = path.join(tmp, 'chat.db');
  const { tokenA, tokenB } = seedTwoUsers(dbPath);

  const server = createChatServer({ port: 0, dbPath });
  const info = await server.start();
  try {
    const devA1 = await connectWs(info.wsUrl);
    const devA2 = await connectWs(info.wsUrl);
    const devB = await connectWs(info.wsUrl);

    devA1.send({ type: 'auth', v: 1, payload: { token: tokenA, lastSeenSeq: 0, deviceId: 'laptop' } });
    await devA1.nextOfType('auth:ok');
    devA2.send({ type: 'auth', v: 1, payload: { token: tokenA, lastSeenSeq: 0, deviceId: 'desktop' } });
    await devA2.nextOfType('auth:ok');
    devB.send({ type: 'auth', v: 1, payload: { token: tokenB, lastSeenSeq: 0, deviceId: 'phone' } });
    await devB.nextOfType('auth:ok');

    devA1.send({ type: 'message:send', v: 1, reqId: 'm1', payload: { clientMsgId: crypto.randomUUID(), text: 'Multi device hello' } });
    await devA1.nextOfType('message:ack_saved');

    const echoOnA2 = await devA2.nextOfType('message:new');
    assert.equal(echoOnA2.payload.fromRole, 'you');
    assert.equal(echoOnA2.payload.text, 'Multi device hello');

    const msgOnB = await devB.nextOfType('message:new');
    assert.equal(msgOnB.payload.fromRole, 'friend');
    assert.equal(msgOnB.payload.text, 'Multi device hello');

    devA1.close();
    devA2.close();
    devB.close();
  } finally {
    await server.stop();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('authentication, live token revocation, replacement, and invalid message rejection', async () => {
  const tmp = makeTempDir('chatypet-srv-4-');
  const dbPath = path.join(tmp, 'chat.db');
  const { tokenA, tokenB, recA } = seedTwoUsers(dbPath);

  const server = createChatServer({
    port: 0,
    dbPath,
    typingTtlMs: 500,
    maxPayloadBytes: 4096
  });
  const info = await server.start();

  try {
    // 1. Invalid token rejected
    const badClient = await connectWs(info.wsUrl);
    badClient.send({ type: 'auth', v: 1, reqId: 'bad', payload: { token: 'cp_live_wrong_token' } });
    const errFrame = await badClient.nextOfType('error');
    assert.equal(errFrame.payload.code, 'AUTH_INVALID');
    const closeInfo = await badClient.waitClose();
    assert.equal(closeInfo.code, 4001);

    // 2. Unauthenticated send rejected
    const unauthClient = await connectWs(info.wsUrl);
    unauthClient.send({ type: 'message:send', v: 1, payload: { clientMsgId: '1', text: 'hi' } });
    const unauthErr = await unauthClient.nextOfType('error');
    assert.equal(unauthErr.payload.code, 'AUTH_REQUIRED');
    await unauthClient.waitClose();

    // 3. Valid clients + invalid messages + typing TTL
    const clientA = await connectWs(info.wsUrl);
    const clientB = await connectWs(info.wsUrl);
    clientA.send({ type: 'auth', v: 1, payload: { token: tokenA, lastSeenSeq: 0 } });
    await clientA.nextOfType('auth:ok');
    clientB.send({ type: 'auth', v: 1, payload: { token: tokenB, lastSeenSeq: 0 } });
    await clientB.nextOfType('auth:ok');

    // Empty & >2000 char validation
    clientA.send({ type: 'message:send', v: 1, reqId: 'empty', payload: { clientMsgId: 'c1', text: '   ' } });
    assert.equal((await clientA.nextOfType('error')).payload.code, 'VALIDATION_ERROR');

    clientA.send({ type: 'message:send', v: 1, reqId: 'big', payload: { clientMsgId: 'c2', text: 'a'.repeat(2001) } });
    assert.equal((await clientA.nextOfType('error')).payload.code, 'VALIDATION_ERROR');

    // Typing TTL auto-expiry
    clientA.send({ type: 'typing', v: 1, payload: { isTyping: true } });
    const t1 = await clientB.nextOfType('typing');
    assert.equal(t1.payload.isTyping, true);
    const t2 = await clientB.nextOfType('typing', 1500);
    assert.equal(t2.payload.isTyping, false);

    // 4. Revoke tokenA live -> disconnects clientA with 4003 & prevents reconnect
    server.revokeTokenAndDisconnect(recA.id);
    const revErr = await clientA.nextOfType('error');
    assert.equal(revErr.payload.code, 'AUTH_REVOKED');
    const revClose = await clientA.waitClose();
    assert.equal(revClose.code, 4003);

    const retryRevoked = await connectWs(info.wsUrl);
    retryRevoked.send({ type: 'auth', v: 1, payload: { token: tokenA } });
    assert.equal((await retryRevoked.nextOfType('error')).payload.code, 'AUTH_REVOKED');
    assert.equal((await retryRevoked.waitClose()).code, 4003);

    // 5. Issue replacement token for user_a -> succeeds
    const nextTokenA = generateToken();
    server.db.issueToken({ userId: 'user_a', rawToken: nextTokenA, label: 'rotated' });
    const rotatedClient = await connectWs(info.wsUrl);
    rotatedClient.send({ type: 'auth', v: 1, payload: { token: nextTokenA } });
    const ok = await rotatedClient.nextOfType('auth:ok');
    assert.equal(ok.payload.userId, 'user_a');

    rotatedClient.close();
    clientB.close();
  } finally {
    await server.stop();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('SQLite online backup creates a valid readable snapshot', async () => {
  const tmp = makeTempDir('chatypet-srv-bak-');
  const dbPath = path.join(tmp, 'chat.db');
  const bakPath = path.join(tmp, 'backup.db');
  seedTwoUsers(dbPath);

  const db = new ChatDatabase(dbPath);
  db.insertMessageIdempotent({
    clientMsgId: 'bak-1',
    senderId: 'user_a',
    recipientId: 'user_b',
    body: 'Persisted before backup'
  });
  const pages = await db.backupTo(bakPath);
  assert.ok(pages > 0);
  db.close();

  const bakDb = new ChatDatabase(bakPath);
  const res = bakDb.fetchMessagesAfterSeq({ afterSeq: 0, limit: 10 });
  assert.equal(res.messages.length, 1);
  assert.equal(res.messages[0].text, 'Persisted before backup');
  bakDb.close();

  fs.rmSync(tmp, { recursive: true, force: true });
});

test('auth timeout, rate limiting, history pagination, and out-of-process token revocation', async () => {
  const tmp = makeTempDir('chatypet-srv-5-');
  const dbPath = path.join(tmp, 'chat.db');
  const { tokenA, tokenB, recA } = seedTwoUsers(dbPath);

  const server = createChatServer({
    port: 0,
    dbPath,
    authTimeoutMs: 250,
    rateLimitWindowMs: 5000,
    rateLimitMaxMsgs: 3,
    historyMaxLimit: 2
  });
  const info = await server.start();

  try {
    // 1. Auth timeout closes idle unauthenticated socket
    const idleClient = await connectWs(info.wsUrl);
    const timeoutErr = await idleClient.nextOfType('error', 1500);
    assert.equal(timeoutErr.payload.code, 'AUTH_TIMEOUT');
    const timeoutClose = await idleClient.waitClose(1500);
    assert.equal(timeoutClose.code, 4001);

    // 2. Rate limiting & history pagination
    const clientA = await connectWs(info.wsUrl);
    clientA.send({ type: 'auth', v: 1, payload: { token: tokenA, lastSeenSeq: 0 } });
    await clientA.nextOfType('auth:ok');

    for (let i = 1; i <= 3; i++) {
      clientA.send({ type: 'message:send', v: 1, reqId: `m${i}`, payload: { clientMsgId: `id-${i}`, text: `msg ${i}` } });
      await clientA.nextOfType('message:ack_saved');
    }

    // 4th message within rate window is rejected with RATE_LIMITED
    clientA.send({ type: 'message:send', v: 1, reqId: 'm4', payload: { clientMsgId: 'id-4', text: 'msg 4' } });
    const rlErr = await clientA.nextOfType('error');
    assert.equal(rlErr.payload.code, 'RATE_LIMITED');
    assert.equal(rlErr.payload.retryable, true);

    // Paginated catch-up on clientB (historyMaxLimit = 2, total 3 messages)
    const clientB = await connectWs(info.wsUrl);
    clientB.send({ type: 'auth', v: 1, payload: { token: tokenB, lastSeenSeq: 0 } });
    const authB = await clientB.nextOfType('auth:ok');
    assert.equal(authB.payload.missedMessages.length, 2);
    assert.equal(authB.payload.hasMoreMissed, true);

    clientB.send({ type: 'history:fetch', v: 1, reqId: 'h1', payload: { afterSeq: 2, limit: 2 } });
    const histPage = await clientB.nextOfType('history:page');
    assert.equal(histPage.payload.messages.length, 1);
    assert.equal(histPage.payload.messages[0].seq, 3);
    assert.equal(histPage.payload.hasMore, false);

    // 3. Out-of-process DB revocation (simulating CLI while server runs)
    const externalDb = new ChatDatabase(dbPath);
    externalDb.revokeToken(recA.id);
    externalDb.close();

    clientA.send({ type: 'typing', v: 1, payload: { isTyping: true } });
    const revokedOnAction = await clientA.nextOfType('error');
    assert.equal(revokedOnAction.payload.code, 'AUTH_REVOKED');
    assert.equal((await clientA.waitClose()).code, 4003);

    clientB.close();
  } finally {
    await server.stop();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('provision-users CLI seeds pair, lists, rotates, revokes, and backs up cleanly', () => {
  const { execFileSync } = require('child_process');
  const tmp = makeTempDir('chatypet-cli-');
  const dbPath = path.join(tmp, 'cli.db');
  const bakPath = path.join(tmp, 'cli-bak.db');
  const cliPath = path.resolve(__dirname, '..', 'scripts', 'provision-users.js');

  try {
    const seedOut = execFileSync(process.execPath, [
      cliPath, '--db', dbPath, '--seed-pair', '--user-a', 'alice', '--name-a', 'Alice', '--user-b', 'bob', '--name-b', 'Bob'
    ], { encoding: 'utf8' });
    assert.match(seedOut, /\[alice\] \(Alice\)/);
    assert.match(seedOut, /\[bob\] \(Bob\)/);
    assert.match(seedOut, /cp_live_/);

    const listOut = execFileSync(process.execPath, [cliPath, '--db', dbPath, '--list'], { encoding: 'utf8' });
    assert.match(listOut, /alice \(Alice\)/);
    assert.match(listOut, /ACTIVE/);

    const tokMatch = listOut.match(/token (tok_[a-f0-9-]+) \[primary\] -> ACTIVE/);
    assert.ok(tokMatch, 'expected token id in list output');

    const revOut = execFileSync(process.execPath, [cliPath, '--db', dbPath, '--revoke-token', tokMatch[1]], { encoding: 'utf8' });
    assert.match(revOut, /Revoked token/);

    const bakOut = execFileSync(process.execPath, [cliPath, '--db', dbPath, '--backup', bakPath], { encoding: 'utf8' });
    assert.match(bakOut, /SQLite backup complete/);
    assert.ok(fs.existsSync(bakPath));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
