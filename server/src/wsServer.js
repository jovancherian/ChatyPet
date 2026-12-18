const http = require('http');
const crypto = require('crypto');
const { WebSocketServer, WebSocket } = require('ws');
const { loadConfig } = require('./config');
const { ChatDatabase } = require('./db');

const PROTOCOL_VERSION = 1;

function safeSendJson(ws, frame) {
  if (!ws || ws.readyState !== WebSocket.OPEN) return false;
  try {
    ws.send(JSON.stringify(frame));
    return true;
  } catch {
    return false;
  }
}

function sendError(ws, { code, message, reqId, clientMsgId, retryable = false }) {
  const payload = { code, message, retryable: Boolean(retryable) };
  if (clientMsgId !== undefined) payload.clientMsgId = clientMsgId;
  return safeSendJson(ws, {
    type: 'error',
    v: PROTOCOL_VERSION,
    ...(reqId !== undefined ? { reqId } : {}),
    payload
  });
}

function formatOutgoingMessage(msg, viewerUserId) {
  return {
    id: msg.id,
    seq: msg.seq,
    conversationId: msg.conversationId,
    clientMsgId: msg.clientMsgId,
    fromUserId: msg.fromUserId,
    senderName: msg.senderName,
    fromRole: msg.fromUserId === viewerUserId ? 'you' : 'friend',
    text: msg.text,
    timestamp: msg.timestamp,
    deliveredAt: msg.deliveredAt
  };
}

function createChatServer(configOverrides = {}) {
  const config = loadConfig(configOverrides);
  const db = configOverrides.db || new ChatDatabase(config.dbPath, {
    maxMessageLength: config.maxMessageLength,
    conversationId: config.conversationId
  });
  const ownsDb = !configOverrides.db;
  const startedAt = Date.now();

  const sessionsByUser = new Map(); // userId -> Set<Session>
  const sessionsByTokenId = new Map(); // tokenId -> Set<Session>
  const allSessions = new Set();

  let tokenCheckStmt = null;
  try {
    tokenCheckStmt = db.db.prepare('SELECT revoked_at FROM user_tokens WHERE id = ?');
  } catch {
    tokenCheckStmt = null;
  }

  function isTokenStillActive(tokenId) {
    if (!tokenCheckStmt || !tokenId) return true;
    const row = tokenCheckStmt.get(tokenId);
    return Boolean(row && (row.revoked_at === null || row.revoked_at === undefined));
  }

  function getUserSessions(userId) {
    return sessionsByUser.get(userId);
  }

  function hasActiveUserSessions(userId) {
    const set = sessionsByUser.get(userId);
    return Boolean(set && set.size > 0);
  }

  function isUserTyping(userId) {
    const set = sessionsByUser.get(userId);
    if (!set) return false;
    for (const s of set) {
      if (s.isTyping) return true;
    }
    return false;
  }

  function broadcastToUser(userId, frame, excludeSessionId = null) {
    const set = sessionsByUser.get(userId);
    if (!set) return 0;
    let count = 0;
    for (const s of set) {
      if (excludeSessionId && s.id === excludeSessionId) continue;
      if (safeSendJson(s.ws, frame)) {
        count += 1;
      }
    }
    return count;
  }

  function clearSessionTyping(session, notifyPeer = true) {
    if (session.typingTimer) {
      clearTimeout(session.typingTimer);
      session.typingTimer = null;
    }
    if (!session.isTyping) return;
    session.isTyping = false;

    if (notifyPeer && session.authenticated && session.userId && !isUserTyping(session.userId)) {
      const peer = db.getDirectPeer(session.userId, config.conversationId);
      if (peer) {
        broadcastToUser(peer.id, {
          type: 'typing',
          v: PROTOCOL_VERSION,
          payload: {
            fromUserId: session.userId,
            senderName: session.displayName,
            isTyping: false
          }
        });
      }
    }
  }

  function forceCloseRevokedSession(session) {
    sendError(session.ws, {
      code: 'AUTH_REVOKED',
      message: 'Authentication token has been revoked.',
      retryable: false
    });
    try {
      session.ws.close(4003, 'AUTH_REVOKED');
    } catch {
      session.ws.terminate();
    }
  }

  function registerSession(session, user, token, deviceId) {
    session.authenticated = true;
    session.userId = user.id;
    session.displayName = user.displayName;
    session.tokenId = token.id;
    session.deviceId = deviceId;

    if (session.authTimer) {
      clearTimeout(session.authTimer);
      session.authTimer = null;
    }

    let userSet = sessionsByUser.get(user.id);
    const wasOffline = !userSet || userSet.size === 0;
    if (!userSet) {
      userSet = new Set();
      sessionsByUser.set(user.id, userSet);
    }
    userSet.add(session);

    let tokenSet = sessionsByTokenId.get(token.id);
    if (!tokenSet) {
      tokenSet = new Set();
      sessionsByTokenId.set(token.id, tokenSet);
    }
    tokenSet.add(session);

    return wasOffline;
  }

  function cleanupSession(session) {
    if (session.cleaned) return;
    session.cleaned = true;

    if (session.authTimer) {
      clearTimeout(session.authTimer);
      session.authTimer = null;
    }
    clearSessionTyping(session, true);
    allSessions.delete(session);

    if (session.authenticated && session.userId) {
      const userSet = sessionsByUser.get(session.userId);
      if (userSet) {
        userSet.delete(session);
        if (userSet.size === 0) {
          sessionsByUser.delete(session.userId);
          const now = Date.now();
          try {
            db.touchUserLastSeen(session.userId, now);
            const peer = db.getDirectPeer(session.userId, config.conversationId);
            if (peer) {
              broadcastToUser(peer.id, {
                type: 'presence',
                v: PROTOCOL_VERSION,
                payload: {
                  userId: session.userId,
                  displayName: session.displayName,
                  online: false,
                  lastSeenAt: now
                }
              });
            }
          } catch {
            // DB may already be closing during shutdown
          }
        }
      }
      if (session.tokenId) {
        const tokenSet = sessionsByTokenId.get(session.tokenId);
        if (tokenSet) {
          tokenSet.delete(session);
          if (tokenSet.size === 0) {
            sessionsByTokenId.delete(session.tokenId);
          }
        }
      }
    }
  }

  function checkRateLimit(session) {
    const now = Date.now();
    const cutoff = now - config.rateLimitWindowMs;
    while (session.rateTimestamps.length > 0 && session.rateTimestamps[0] < cutoff) {
      session.rateTimestamps.shift();
    }
    if (session.rateTimestamps.length >= config.rateLimitMaxMsgs) {
      return false;
    }
    session.rateTimestamps.push(now);
    return true;
  }

  function handleAuth(session, reqId, payload) {
    if (session.authenticated) {
      sendError(session.ws, {
        code: 'VALIDATION_ERROR',
        message: 'Session is already authenticated.',
        reqId,
        retryable: false
      });
      return;
    }

    const token = payload && typeof payload.token === 'string' ? payload.token.trim() : '';
    if (!token) {
      sendError(session.ws, {
        code: 'AUTH_INVALID',
        message: 'Authentication token is required.',
        reqId,
        retryable: false
      });
      session.ws.close(4001, 'AUTH_INVALID');
      return;
    }

    const verification = db.verifyRawToken(token);
    if (verification.status === 'revoked') {
      sendError(session.ws, {
        code: 'AUTH_REVOKED',
        message: 'Authentication token has been revoked.',
        reqId,
        retryable: false
      });
      session.ws.close(4003, 'AUTH_REVOKED');
      return;
    }
    if (verification.status !== 'valid') {
      sendError(session.ws, {
        code: 'AUTH_INVALID',
        message: 'Invalid authentication token.',
        reqId,
        retryable: false
      });
      session.ws.close(4001, 'AUTH_INVALID');
      return;
    }

    let rawDeviceId = payload && typeof payload.deviceId === 'string' ? payload.deviceId.trim() : 'default';
    if (!rawDeviceId) rawDeviceId = 'default';
    const deviceId = rawDeviceId.slice(0, 64);

    let lastSeenSeq;
    if (payload && payload.lastSeenSeq !== undefined && payload.lastSeenSeq !== null) {
      const parsed = Number(payload.lastSeenSeq);
      if (!Number.isInteger(parsed) || parsed < 0) {
        sendError(session.ws, {
          code: 'VALIDATION_ERROR',
          message: 'lastSeenSeq must be a non-negative integer.',
          reqId,
          retryable: false
        });
        return;
      }
      lastSeenSeq = parsed;
    } else {
      lastSeenSeq = db.getSyncCursor(verification.user.id, deviceId);
    }

    const now = Date.now();
    const becameOnline = registerSession(session, verification.user, verification.token, deviceId);
    db.touchUserLastSeen(verification.user.id, now);
    if (lastSeenSeq > 0) {
      db.upsertSyncCursor({
        userId: verification.user.id,
        deviceId,
        lastAckedSeq: lastSeenSeq,
        now
      });
    }

    const peer = db.getDirectPeer(verification.user.id, config.conversationId);
    const peerOnline = peer ? hasActiveUserSessions(peer.id) : false;
    const latestSeq = db.getLatestSeq(config.conversationId);
    const missed = db.fetchMessagesAfterSeq({
      conversationId: config.conversationId,
      afterSeq: lastSeenSeq,
      limit: config.historyMaxLimit
    });

    safeSendJson(session.ws, {
      type: 'auth:ok',
      v: PROTOCOL_VERSION,
      ...(reqId !== undefined ? { reqId } : {}),
      payload: {
        userId: verification.user.id,
        displayName: verification.user.displayName,
        peerId: peer ? peer.id : null,
        peerDisplayName: peer ? peer.displayName : 'Friend',
        peerOnline,
        peerLastSeenAt: peer ? peer.lastSeenAt : null,
        latestSeq,
        missedMessages: missed.messages.map((m) => formatOutgoingMessage(m, verification.user.id)),
        hasMoreMissed: missed.hasMore
      }
    });

    if (becameOnline && peer) {
      broadcastToUser(peer.id, {
        type: 'presence',
        v: PROTOCOL_VERSION,
        payload: {
          userId: verification.user.id,
          displayName: verification.user.displayName,
          online: true,
          lastSeenAt: null
        }
      });
    }
  }

  function handleMessageSend(session, reqId, payload) {
    if (!isTokenStillActive(session.tokenId)) {
      forceCloseRevokedSession(session);
      return;
    }

    const clientMsgId = payload && typeof payload.clientMsgId === 'string' ? payload.clientMsgId.trim() : '';
    if (!clientMsgId || clientMsgId.length > 128) {
      sendError(session.ws, {
        code: 'VALIDATION_ERROR',
        message: 'clientMsgId must be a non-empty string (max 128 chars).',
        reqId,
        retryable: false
      });
      return;
    }

    if (!checkRateLimit(session)) {
      sendError(session.ws, {
        code: 'RATE_LIMITED',
        message: 'Too many messages sent too quickly. Please wait a moment.',
        reqId,
        clientMsgId,
        retryable: true
      });
      return;
    }

    if (!payload || typeof payload.text !== 'string') {
      sendError(session.ws, {
        code: 'VALIDATION_ERROR',
        message: 'Message text must be a string.',
        reqId,
        clientMsgId,
        retryable: false
      });
      return;
    }

    const cleanText = payload.text.replace(/\0/g, '').trim();
    if (!cleanText) {
      sendError(session.ws, {
        code: 'VALIDATION_ERROR',
        message: 'Message cannot be empty.',
        reqId,
        clientMsgId,
        retryable: false
      });
      return;
    }
    if (cleanText.length > config.maxMessageLength) {
      sendError(session.ws, {
        code: 'VALIDATION_ERROR',
        message: `Message exceeds ${config.maxMessageLength} characters.`,
        reqId,
        clientMsgId,
        retryable: false
      });
      return;
    }

    const peer = db.getDirectPeer(session.userId, config.conversationId);
    if (!peer) {
      sendError(session.ws, {
        code: 'VALIDATION_ERROR',
        message: 'Peer user is not provisioned on this server.',
        reqId,
        clientMsgId,
        retryable: false
      });
      return;
    }

    let result;
    const now = Date.now();
    try {
      result = db.insertMessageIdempotent({
        conversationId: config.conversationId,
        clientMsgId,
        senderId: session.userId,
        recipientId: peer.id,
        body: cleanText,
        now
      });
    } catch (err) {
      sendError(session.ws, {
        code: 'DB_ERROR',
        message: `Failed to persist message: ${err.message}`,
        reqId,
        clientMsgId,
        retryable: true
      });
      return;
    }

    clearSessionTyping(session, true);
    db.upsertSyncCursor({
      userId: session.userId,
      deviceId: session.deviceId,
      lastAckedSeq: result.message.seq,
      now
    });

    const peerOnline = hasActiveUserSessions(peer.id);

    safeSendJson(session.ws, {
      type: 'message:ack_saved',
      v: PROTOCOL_VERSION,
      ...(reqId !== undefined ? { reqId } : {}),
      payload: {
        clientMsgId: result.message.clientMsgId,
        id: result.message.id,
        seq: result.message.seq,
        conversationId: result.message.conversationId,
        serverTimestamp: result.message.timestamp,
        peerDelivered: Boolean(result.message.deliveredAt),
        deliveredAt: result.message.deliveredAt,
        peerOnline
      }
    });

    if (result.created) {
      broadcastToUser(peer.id, {
        type: 'message:new',
        v: PROTOCOL_VERSION,
        payload: formatOutgoingMessage(result.message, peer.id)
      });

      broadcastToUser(
        session.userId,
        {
          type: 'message:new',
          v: PROTOCOL_VERSION,
          payload: formatOutgoingMessage(result.message, session.userId)
        },
        session.id
      );
    }
  }

  function handleTyping(session, reqId, payload) {
    if (!isTokenStillActive(session.tokenId)) {
      forceCloseRevokedSession(session);
      return;
    }
    if (!payload || typeof payload.isTyping !== 'boolean') {
      sendError(session.ws, {
        code: 'VALIDATION_ERROR',
        message: 'typing.isTyping must be a boolean.',
        reqId,
        retryable: false
      });
      return;
    }

    const peer = db.getDirectPeer(session.userId, config.conversationId);
    if (!peer) return;

    if (payload.isTyping) {
      const wasUserTyping = isUserTyping(session.userId);
      session.isTyping = true;
      if (session.typingTimer) {
        clearTimeout(session.typingTimer);
      }
      session.typingTimer = setTimeout(() => {
        clearSessionTyping(session, true);
      }, config.typingTtlMs);
      if (typeof session.typingTimer.unref === 'function') {
        session.typingTimer.unref();
      }

      if (!wasUserTyping) {
        broadcastToUser(peer.id, {
          type: 'typing',
          v: PROTOCOL_VERSION,
          payload: {
            fromUserId: session.userId,
            senderName: session.displayName,
            isTyping: true
          }
        });
      }
    } else {
      clearSessionTyping(session, true);
    }
  }

  function handleMessageAck(session, reqId, payload) {
    const seq = payload ? Number(payload.seq) : NaN;
    if (!Number.isInteger(seq) || seq <= 0) {
      sendError(session.ws, {
        code: 'VALIDATION_ERROR',
        message: 'message:ack seq must be a positive integer.',
        reqId,
        retryable: false
      });
      return;
    }

    const now = Date.now();
    db.upsertSyncCursor({
      userId: session.userId,
      deviceId: session.deviceId,
      lastAckedSeq: seq,
      now
    });

    const delivered = payload && payload.read === true
      ? db.markRead({ seq, recipientId: session.userId, now })
      : db.markDelivered({ seq, recipientId: session.userId, now });

    if (delivered.updated && delivered.message) {
      broadcastToUser(delivered.message.fromUserId, {
        type: 'message:delivered',
        v: PROTOCOL_VERSION,
        payload: {
          id: delivered.message.id,
          seq: delivered.message.seq,
          deliveredAt: delivered.message.deliveredAt
        }
      });
    }
  }

  function handleHistoryFetch(session, reqId, payload) {
    const limitRaw = payload && payload.limit !== undefined ? Number(payload.limit) : config.historyDefaultLimit;
    const limit = Number.isInteger(limitRaw) && limitRaw > 0
      ? Math.min(limitRaw, config.historyMaxLimit)
      : config.historyDefaultLimit;

    let page;
    if (payload && payload.afterSeq !== undefined && payload.afterSeq !== null) {
      const afterSeq = Number(payload.afterSeq);
      if (!Number.isInteger(afterSeq) || afterSeq < 0) {
        sendError(session.ws, {
          code: 'VALIDATION_ERROR',
          message: 'afterSeq must be a non-negative integer.',
          reqId,
          retryable: false
        });
        return;
      }
      page = db.fetchMessagesAfterSeq({
        conversationId: config.conversationId,
        afterSeq,
        limit
      });
    } else {
      let beforeSeq = null;
      if (payload && payload.beforeSeq !== undefined && payload.beforeSeq !== null) {
        beforeSeq = Number(payload.beforeSeq);
        if (!Number.isInteger(beforeSeq) || beforeSeq < 0) {
          sendError(session.ws, {
            code: 'VALIDATION_ERROR',
            message: 'beforeSeq must be a non-negative integer.',
            reqId,
            retryable: false
          });
          return;
        }
      }
      page = db.fetchHistoryBeforeSeq({
        conversationId: config.conversationId,
        beforeSeq,
        limit
      });
    }

    safeSendJson(session.ws, {
      type: 'history:page',
      v: PROTOCOL_VERSION,
      ...(reqId !== undefined ? { reqId } : {}),
      payload: {
        messages: page.messages.map((m) => formatOutgoingMessage(m, session.userId)),
        hasMore: page.hasMore
      }
    });
  }

  function handleFrame(session, rawData) {
    let frame;
    try {
      const text = Buffer.isBuffer(rawData) ? rawData.toString('utf8') : String(rawData);
      frame = JSON.parse(text);
    } catch {
      sendError(session.ws, {
        code: 'VALIDATION_ERROR',
        message: 'Invalid JSON frame.',
        retryable: false
      });
      return;
    }

    if (!frame || typeof frame !== 'object' || Array.isArray(frame)) {
      sendError(session.ws, {
        code: 'VALIDATION_ERROR',
        message: 'Frame must be a JSON object.',
        retryable: false
      });
      return;
    }

    const reqId = typeof frame.reqId === 'string' || typeof frame.reqId === 'number'
      ? String(frame.reqId).slice(0, 128)
      : undefined;

    if (frame.v !== PROTOCOL_VERSION) {
      sendError(session.ws, {
        code: 'VALIDATION_ERROR',
        message: `Unsupported protocol version: ${frame.v}. Expected ${PROTOCOL_VERSION}.`,
        reqId,
        retryable: false
      });
      return;
    }

    const payload = frame.payload && typeof frame.payload === 'object' ? frame.payload : {};

    if (frame.type === 'ping') {
      safeSendJson(session.ws, {
        type: 'pong',
        v: PROTOCOL_VERSION,
        ...(reqId !== undefined ? { reqId } : {}),
        payload: {
          ts: typeof payload.ts === 'number' ? payload.ts : Date.now(),
          serverTs: Date.now()
        }
      });
      return;
    }

    if (frame.type === 'auth') {
      handleAuth(session, reqId, payload);
      return;
    }

    if (!session.authenticated) {
      sendError(session.ws, {
        code: 'AUTH_REQUIRED',
        message: 'Client must authenticate first.',
        reqId,
        retryable: false
      });
      session.ws.close(4001, 'AUTH_REQUIRED');
      return;
    }

    switch (frame.type) {
      case 'message:send':
        handleMessageSend(session, reqId, payload);
        break;
      case 'typing':
        handleTyping(session, reqId, payload);
        break;
      case 'message:ack':
        handleMessageAck(session, reqId, payload);
        break;
      case 'history:fetch':
        handleHistoryFetch(session, reqId, payload);
        break;
      default:
        sendError(session.ws, {
          code: 'VALIDATION_ERROR',
          message: `Unknown event type: ${String(frame.type)}`,
          reqId,
          retryable: false
        });
        break;
    }
  }

  const httpServer = http.createServer((req, res) => {
    const reqUrl = (req.url || '/').split('?')[0];
    if (req.method === 'GET' && reqUrl === config.healthPath) {
      let dbOk = false;
      try {
        dbOk = db.ping();
      } catch {
        dbOk = false;
      }
      const status = dbOk ? 200 : 503;
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({
        ok: dbOk,
        status: dbOk ? 'healthy' : 'degraded',
        db: dbOk ? 'ok' : 'error',
        uptimeSec: Math.floor((Date.now() - startedAt) / 1000),
        activeUsers: sessionsByUser.size,
        activeSockets: allSessions.size
      }));
      return;
    }

    res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: false, error: 'Not found' }));
  });

  const wss = new WebSocketServer({
    server: httpServer,
    path: config.wsPath,
    maxPayload: config.maxPayloadBytes
  });

  wss.on('connection', (ws) => {
    const session = {
      id: crypto.randomUUID(),
      ws,
      authenticated: false,
      userId: null,
      displayName: null,
      tokenId: null,
      deviceId: 'default',
      isAlive: true,
      isTyping: false,
      typingTimer: null,
      authTimer: null,
      cleaned: false,
      rateTimestamps: []
    };
    allSessions.add(session);

    session.authTimer = setTimeout(() => {
      if (!session.authenticated && ws.readyState === WebSocket.OPEN) {
        sendError(ws, {
          code: 'AUTH_TIMEOUT',
          message: 'Authentication deadline exceeded.',
          retryable: true
        });
        ws.close(4001, 'AUTH_TIMEOUT');
      }
    }, config.authTimeoutMs);
    if (typeof session.authTimer.unref === 'function') {
      session.authTimer.unref();
    }

    ws.on('pong', () => {
      session.isAlive = true;
    });

    ws.on('message', (data) => {
      session.isAlive = true;
      handleFrame(session, data);
    });

    ws.on('close', () => cleanupSession(session));
    ws.on('error', () => cleanupSession(session));
  });

  const heartbeatTimer = setInterval(() => {
    for (const session of allSessions) {
      if (session.authenticated && !isTokenStillActive(session.tokenId)) {
        forceCloseRevokedSession(session);
        continue;
      }
      if (!session.isAlive) {
        session.ws.terminate();
        cleanupSession(session);
        continue;
      }
      session.isAlive = false;
      try {
        session.ws.ping();
      } catch {
        session.ws.terminate();
        cleanupSession(session);
      }
    }
  }, config.heartbeatIntervalMs);
  if (typeof heartbeatTimer.unref === 'function') {
    heartbeatTimer.unref();
  }

  function revokeTokenAndDisconnect(tokenId) {
    const res = db.revokeToken(tokenId);
    const set = sessionsByTokenId.get(tokenId);
    if (set) {
      for (const session of [...set]) {
        forceCloseRevokedSession(session);
      }
    }
    return res;
  }

  function start() {
    return new Promise((resolve, reject) => {
      const onError = (err) => {
        httpServer.off('error', onError);
        reject(err);
      };
      httpServer.once('error', onError);
      httpServer.listen(config.port, config.host, () => {
        httpServer.off('error', onError);
        const addr = httpServer.address();
        resolve({
          host: addr.address,
          port: addr.port,
          wsUrl: `ws://${addr.address === '0.0.0.0' ? '127.0.0.1' : addr.address}:${addr.port}${config.wsPath}`,
          healthUrl: `http://${addr.address === '0.0.0.0' ? '127.0.0.1' : addr.address}:${addr.port}${config.healthPath}`
        });
      });
    });
  }

  function stop() {
    clearInterval(heartbeatTimer);
    for (const session of [...allSessions]) {
      if (session.authTimer) clearTimeout(session.authTimer);
      if (session.typingTimer) clearTimeout(session.typingTimer);
      try {
        session.ws.close(1001, 'SERVER_SHUTDOWN');
      } catch {
        session.ws.terminate();
      }
      cleanupSession(session);
    }

    return new Promise((resolve) => {
      wss.close(() => {
        httpServer.close(() => {
          if (ownsDb) {
            db.close();
          }
          resolve();
        });
      });
    });
  }

  return {
    config,
    db,
    httpServer,
    wss,
    start,
    stop,
    revokeTokenAndDisconnect,
    getUserSessions
  };
}

module.exports = { createChatServer, PROTOCOL_VERSION };
