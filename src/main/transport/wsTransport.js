const { EventEmitter } = require('events');
const crypto = require('crypto');
const WebSocket = require('ws');

const PROTOCOL_VERSION = 1;
const DEFAULT_BACKOFF_MS = [1000, 2000, 4000, 8000, 15000, 30000];

class WsTransport extends EventEmitter {
  constructor(options = {}) {
    super();
    this.maxLength = options.maxLength ?? 2000;
    this.sendTimeoutMs = options.sendTimeoutMs ?? 10000;
    this.heartbeatIntervalMs = options.heartbeatIntervalMs ?? 20000;
    this.heartbeatTimeoutMs = options.heartbeatTimeoutMs ?? 35000;
    this.typingThrottleMs = options.typingThrottleMs ?? 2000;
    this.backoffStepsMs = Array.isArray(options.backoffStepsMs) && options.backoffStepsMs.length > 0
      ? options.backoffStepsMs
      : DEFAULT_BACKOFF_MS;
    this.WebSocketImpl = options.WebSocketImpl || WebSocket;

    this.serverUrl = '';
    this.authToken = '';
    this.tokenDecryptFailed = false;
    this.deviceId = options.deviceId || 'default';
    this.myName = options.myDisplayName || '';
    this.configuredPeerName = options.peerDisplayName || '';
    this.peerName = this.configuredPeerName || 'Friend';
    this.lastSeenSeq = Number.isInteger(options.lastSeenSeq) && options.lastSeenSeq >= 0
      ? options.lastSeenSeq
      : 0;
    this.userId = null;

    this._ws = null;
    this._state = 'disconnected';
    this._peerOnline = false;
    this._lastError = null;
    this._shouldReconnect = false;
    this._reconnectAttempt = 0;
    this._reconnectTimer = null;
    this._heartbeatTimer = null;
    this._lastActivityAt = 0;
    this._pendingSends = new Map();
    this._pendingHistory = new Map();
    this._lastTypingSentAt = 0;
    this._lastTypingState = false;
    this._intentionalClose = false;

    this.configure(options);
  }

  configure(options = {}) {
    if (options.serverUrl !== undefined) {
      this.serverUrl = typeof options.serverUrl === 'string' ? options.serverUrl.trim() : '';
    }
    if (options.authToken !== undefined) {
      this.authToken = typeof options.authToken === 'string' ? options.authToken.trim() : '';
    }
    if (options.tokenDecryptFailed !== undefined) {
      this.tokenDecryptFailed = Boolean(options.tokenDecryptFailed);
    }
    if (options.deviceId !== undefined && options.deviceId) {
      this.deviceId = String(options.deviceId);
    }
    if (options.myDisplayName !== undefined) {
      this.myName = String(options.myDisplayName || '').trim();
    }
    if (options.peerDisplayName !== undefined) {
      this.configuredPeerName = String(options.peerDisplayName || '').trim();
      if (this.configuredPeerName) {
        this.peerName = this.configuredPeerName;
      }
    }
    if (options.lastSeenSeq !== undefined && Number.isInteger(options.lastSeenSeq) && options.lastSeenSeq >= 0) {
      this.lastSeenSeq = options.lastSeenSeq;
    }
  }

  isConfigured() {
    return Boolean(this.serverUrl && this.authToken);
  }

  isConnected() {
    return this._state === 'connected' && Boolean(this._ws) && this._ws.readyState === WebSocket.OPEN;
  }

  getStatus() {
    return {
      mode: 'ws',
      state: this._state,
      connected: this.isConnected(),
      peerOnline: this._peerOnline,
      peerName: this.peerName || 'Friend',
      myName: this.myName || 'You',
      error: this._lastError,
      lastSeenSeq: this.lastSeenSeq
    };
  }

  _emitStatus(nextState, error = null) {
    this._state = nextState;
    this._lastError = error;
    this.emit('status', this.getStatus());
  }

  _clearTimers() {
    if (this._reconnectTimer) {
      clearTimeout(this._reconnectTimer);
      this._reconnectTimer = null;
    }
    if (this._heartbeatTimer) {
      clearInterval(this._heartbeatTimer);
      this._heartbeatTimer = null;
    }
  }

  _failAllPending(errorMessage, retryable = true, code = 'CONNECTION_LOST') {
    for (const [, pending] of this._pendingSends) {
      clearTimeout(pending.timer);
      pending.resolve({
        ok: false,
        clientMsgId: pending.clientMsgId,
        error: errorMessage,
        code,
        retryable
      });
    }
    this._pendingSends.clear();

    for (const [, pending] of this._pendingHistory) {
      clearTimeout(pending.timer);
      pending.reject(new Error(errorMessage));
    }
    this._pendingHistory.clear();
  }

  connect() {
    this._clearTimers();
    this._intentionalClose = false;

    if (!this.isConfigured()) {
      this._shouldReconnect = false;
      this._peerOnline = false;
      if (this.tokenDecryptFailed) {
        this._emitStatus(
          'auth_error',
          'Saved token could not be decrypted (for example, an un-flushed profile before graceful quit). Re-enter your token in Server Settings.'
        );
      } else {
        this._emitStatus('unconfigured', 'Server URL and auth token are not configured.');
      }
      return;
    }

    this._shouldReconnect = true;
    this._openSocket();
  }

  reconnectNow() {
    this.disconnect({ preserveIntent: false });
    this._reconnectAttempt = 0;
    this.connect();
  }

  disconnect({ preserveIntent = false } = {}) {
    this._intentionalClose = true;
    if (!preserveIntent) {
      this._shouldReconnect = false;
    }
    this._clearTimers();
    this._peerOnline = false;
    this._lastTypingState = false;
    this._lastTypingSentAt = 0;

    this._failAllPending('Disconnected from server.', true, 'DISCONNECTED');

    if (this._ws) {
      const ws = this._ws;
      this._ws = null;
      try {
        if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
          ws.close(1000, 'CLIENT_DISCONNECT');
        }
      } catch {
        try {
          ws.terminate();
        } catch {
          // Ignore close errors
        }
      }
    }

    if (!preserveIntent) {
      this._emitStatus('disconnected', null);
    }
  }

  _openSocket() {
    if (this._ws) {
      try {
        this._ws.removeAllListeners();
        this._ws.terminate();
      } catch {
        // Ignore cleanup errors
      }
      this._ws = null;
    }

    this._emitStatus(this._reconnectAttempt > 0 ? 'reconnecting' : 'connecting', null);

    let ws;
    try {
      ws = new this.WebSocketImpl(this.serverUrl);
    } catch (err) {
      this._handleSocketDrop(1006, err.message || 'Failed to open WebSocket connection.');
      return;
    }

    this._ws = ws;
    this._lastActivityAt = Date.now();

    ws.on('open', () => {
      if (this._ws !== ws) return;
      this._lastActivityAt = Date.now();
      this._sendFrame({
        type: 'auth',
        v: PROTOCOL_VERSION,
        reqId: `auth-${crypto.randomUUID()}`,
        payload: {
          token: this.authToken,
          lastSeenSeq: this.lastSeenSeq,
          deviceId: this.deviceId
        }
      });
    });

    ws.on('pong', () => {
      if (this._ws !== ws) return;
      this._lastActivityAt = Date.now();
    });

    ws.on('message', (raw) => {
      if (this._ws !== ws) return;
      this._lastActivityAt = Date.now();
      this._handleMessage(raw);
    });

    ws.on('error', (err) => {
      if (this._ws !== ws) return;
      this._lastError = err && err.message ? err.message : 'WebSocket error';
    });

    ws.on('close', (code, reasonBuf) => {
      if (this._ws !== ws) return;
      const reason = Buffer.isBuffer(reasonBuf) ? reasonBuf.toString('utf8') : String(reasonBuf || '');
      this._handleSocketDrop(code, reason);
    });
  }

  _startHeartbeat() {
    if (this._heartbeatTimer) clearInterval(this._heartbeatTimer);
    this._heartbeatTimer = setInterval(() => {
      if (!this._ws || this._ws.readyState !== WebSocket.OPEN) return;
      const idleMs = Date.now() - this._lastActivityAt;
      if (idleMs > this.heartbeatTimeoutMs) {
        try {
          this._ws.terminate();
        } catch {
          // Ignore terminate error
        }
        return;
      }
      this._sendFrame({
        type: 'ping',
        v: PROTOCOL_VERSION,
        payload: { ts: Date.now() }
      });
    }, this.heartbeatIntervalMs);
    if (typeof this._heartbeatTimer.unref === 'function') {
      this._heartbeatTimer.unref();
    }
  }

  _handleSocketDrop(code, reason) {
    if (this._heartbeatTimer) {
      clearInterval(this._heartbeatTimer);
      this._heartbeatTimer = null;
    }
    this._ws = null;
    this._peerOnline = false;
    this._lastTypingState = false;
    this._lastTypingSentAt = 0;

    if (this._intentionalClose || !this._shouldReconnect) {
      return;
    }

    const isAuthRejection = code === 4001 || code === 4003;
    if (isAuthRejection) {
      this._shouldReconnect = false;
      const msg = reason === 'AUTH_REVOKED'
        ? 'Authentication token was revoked. Open Server Settings to enter a new token.'
        : 'Authentication rejected by server. Check your token in Server Settings.';
      this._failAllPending(msg, false, reason || 'AUTH_ERROR');
      this._emitStatus('auth_error', msg);
      return;
    }

    const errMsg = this._lastError || reason || 'Connection lost. Reconnecting...';
    this._failAllPending('Connection lost before server confirmation. Please retry.', true, 'CONNECTION_LOST');
    this._scheduleReconnect(errMsg);
  }

  _scheduleReconnect(errMsg) {
    if (!this._shouldReconnect) return;
    if (this._reconnectTimer) clearTimeout(this._reconnectTimer);

    const idx = Math.min(this._reconnectAttempt, this.backoffStepsMs.length - 1);
    const baseDelay = this.backoffStepsMs[idx];
    const jitter = 0.8 + Math.random() * 0.4; // ±20% jitter
    const delayMs = Math.round(baseDelay * jitter);
    this._reconnectAttempt += 1;

    this._emitStatus('reconnecting', errMsg);
    this._reconnectTimer = setTimeout(() => {
      this._reconnectTimer = null;
      if (this._shouldReconnect) {
        this._openSocket();
      }
    }, delayMs);
    if (typeof this._reconnectTimer.unref === 'function') {
      this._reconnectTimer.unref();
    }
  }

  _sendFrame(frame) {
    if (!this._ws || this._ws.readyState !== WebSocket.OPEN) return false;
    try {
      this._ws.send(JSON.stringify(frame));
      return true;
    } catch {
      return false;
    }
  }

  _resolveSenderName(msg) {
    if (msg.fromRole === 'you' || (this.userId && msg.fromUserId === this.userId)) {
      return this.myName || msg.senderName || 'You';
    }
    return this.configuredPeerName || msg.senderName || this.peerName || 'Friend';
  }

  _advanceCursor(seq) {
    if (Number.isInteger(seq) && seq > this.lastSeenSeq) {
      this.lastSeenSeq = seq;
      this.emit('syncCursor', { lastSeenSeq: this.lastSeenSeq });
    }
  }

  async _catchUpRemainingMissed() {
    let keepFetching = true;
    while (keepFetching && this.isConnected()) {
      const page = await this.fetchHistory({ afterSeq: this.lastSeenSeq, limit: 100 });
      if (!page.messages || page.messages.length === 0) {
        break;
      }
      for (const msg of page.messages) {
        this._advanceCursor(msg.seq);
        this.emit('message', {
          id: msg.id,
          seq: msg.seq,
          clientMsgId: msg.clientMsgId,
          from: msg.fromRole || (msg.fromUserId === this.userId ? 'you' : 'friend'),
          senderName: this._resolveSenderName(msg),
          text: msg.text,
          timestamp: msg.timestamp,
          deliveredAt: msg.deliveredAt ?? null,
          replayed: true
        });
      }
      keepFetching = Boolean(page.hasMore);
    }
  }

  _handleMessage(raw) {
    let frame;
    try {
      const text = Buffer.isBuffer(raw) ? raw.toString('utf8') : String(raw);
      frame = JSON.parse(text);
    } catch {
      return;
    }
    if (!frame || typeof frame !== 'object') return;

    const payload = frame.payload && typeof frame.payload === 'object' ? frame.payload : {};

    switch (frame.type) {
      case 'auth:ok': {
        this.userId = payload.userId || null;
        if (!this.myName && payload.displayName) {
          this.myName = payload.displayName;
        }
        if (!this.configuredPeerName && payload.peerDisplayName) {
          this.peerName = payload.peerDisplayName;
        }
        this._peerOnline = Boolean(payload.peerOnline);
        this._reconnectAttempt = 0;
        this._startHeartbeat();
        this._emitStatus('connected', null);

        const missed = Array.isArray(payload.missedMessages) ? payload.missedMessages : [];
        for (const msg of missed) {
          this._advanceCursor(msg.seq);
          this.emit('message', {
            id: msg.id,
            seq: msg.seq,
            clientMsgId: msg.clientMsgId,
            from: msg.fromRole || (msg.fromUserId === this.userId ? 'you' : 'friend'),
            senderName: this._resolveSenderName(msg),
            text: msg.text,
            timestamp: msg.timestamp,
            deliveredAt: msg.deliveredAt ?? null,
            replayed: true
          });
        }

        if (payload.hasMoreMissed) {
          this._catchUpRemainingMissed().catch(() => {});
        }
        break;
      }

      case 'message:ack_saved': {
        const pending = (frame.reqId && this._pendingSends.get(frame.reqId))
          || [...this._pendingSends.values()].find((p) => p.clientMsgId === payload.clientMsgId);
        if (pending) {
          clearTimeout(pending.timer);
          this._pendingSends.delete(pending.reqId);
        }

        this._advanceCursor(payload.seq);
        const msg = {
          id: payload.id,
          seq: payload.seq,
          clientMsgId: payload.clientMsgId,
          from: 'you',
          senderName: this.myName || 'You',
          text: pending ? pending.text : '',
          timestamp: payload.serverTimestamp,
          deliveredAt: payload.deliveredAt ?? null,
          peerDelivered: Boolean(payload.peerDelivered),
          peerOnline: Boolean(payload.peerOnline)
        };
        this.emit('sent', msg);
        if (pending) {
          pending.resolve({ ok: true, message: msg });
        }
        break;
      }

      case 'message:new': {
        this._advanceCursor(payload.seq);
        this.emit('message', {
          id: payload.id,
          seq: payload.seq,
          clientMsgId: payload.clientMsgId,
          from: payload.fromRole || (payload.fromUserId === this.userId ? 'you' : 'friend'),
          senderName: this._resolveSenderName(payload),
          text: payload.text,
          timestamp: payload.timestamp,
          deliveredAt: payload.deliveredAt ?? null,
          replayed: false
        });
        break;
      }

      case 'message:delivered': {
        this.emit('delivered', {
          id: payload.id,
          seq: payload.seq,
          deliveredAt: payload.deliveredAt
        });
        break;
      }

      case 'typing': {
        this.emit('typing', {
          from: 'friend',
          fromUserId: payload.fromUserId,
          senderName: this.configuredPeerName || payload.senderName || this.peerName || 'Friend',
          isTyping: Boolean(payload.isTyping)
        });
        break;
      }

      case 'presence': {
        this._peerOnline = Boolean(payload.online);
        if (!this.configuredPeerName && payload.displayName) {
          this.peerName = payload.displayName;
        }
        this.emit('status', this.getStatus());
        break;
      }

      case 'history:page': {
        if (frame.reqId && this._pendingHistory.has(frame.reqId)) {
          const pending = this._pendingHistory.get(frame.reqId);
          clearTimeout(pending.timer);
          this._pendingHistory.delete(frame.reqId);
          pending.resolve(payload);
        }
        break;
      }

      case 'error': {
        const errText = payload.message || 'Server error';
        if (frame.reqId && this._pendingSends.has(frame.reqId)) {
          const pending = this._pendingSends.get(frame.reqId);
          clearTimeout(pending.timer);
          this._pendingSends.delete(frame.reqId);
          pending.resolve({
            ok: false,
            clientMsgId: pending.clientMsgId,
            error: errText,
            code: payload.code,
            retryable: Boolean(payload.retryable)
          });
          return;
        }
        if (frame.reqId && this._pendingHistory.has(frame.reqId)) {
          const pending = this._pendingHistory.get(frame.reqId);
          clearTimeout(pending.timer);
          this._pendingHistory.delete(frame.reqId);
          pending.reject(new Error(errText));
          return;
        }
        if (payload.code === 'AUTH_INVALID' || payload.code === 'AUTH_REVOKED') {
          this._shouldReconnect = false;
          this._emitStatus('auth_error', errText);
        }
        break;
      }

      default:
        break;
    }
  }

  sendTyping(isTyping) {
    const active = Boolean(isTyping);
    this.emit('localTyping', active);
    if (!this.isConnected()) return;

    const now = Date.now();
    if (active) {
      if (this._lastTypingState && now - this._lastTypingSentAt < this.typingThrottleMs) {
        return;
      }
      this._lastTypingState = true;
      this._lastTypingSentAt = now;
      this._sendFrame({
        type: 'typing',
        v: PROTOCOL_VERSION,
        payload: { isTyping: true }
      });
    } else if (this._lastTypingState) {
      this._lastTypingState = false;
      this._lastTypingSentAt = 0;
      this._sendFrame({
        type: 'typing',
        v: PROTOCOL_VERSION,
        payload: { isTyping: false }
      });
    }
  }

  sendAck(seq) {
    const num = Number(seq);
    if (!Number.isInteger(num) || num <= 0) return false;
    this._advanceCursor(num);
    if (!this.isConnected()) return false;
    return this._sendFrame({
      type: 'message:ack',
      v: PROTOCOL_VERSION,
      payload: { seq: num }
    });
  }

  sendMessage(rawText, providedClientMsgId) {
    const clientMsgId = typeof providedClientMsgId === 'string' && providedClientMsgId.trim()
      ? providedClientMsgId.trim()
      : crypto.randomUUID();

    const text = typeof rawText === 'string' ? rawText.replace(/\0/g, '').trim() : '';
    if (!text) {
      return Promise.resolve({
        ok: false,
        clientMsgId,
        error: 'Message cannot be empty.',
        code: 'VALIDATION_ERROR',
        retryable: false
      });
    }
    if (text.length > this.maxLength) {
      return Promise.resolve({
        ok: false,
        clientMsgId,
        error: `Message exceeds ${this.maxLength} characters.`,
        code: 'VALIDATION_ERROR',
        retryable: false
      });
    }

    if (!this.isConnected()) {
      const error = this._state === 'auth_error'
        ? (this._lastError || 'Authentication failed. Check token in Server Settings.')
        : !this.isConfigured()
          ? 'Server settings are not configured. Open Server Settings to connect.'
          : 'Not connected to server. Please retry once connected.';
      return Promise.resolve({
        ok: false,
        clientMsgId,
        error,
        code: 'NOT_CONNECTED',
        retryable: this._state !== 'auth_error' && this.isConfigured()
      });
    }

    const reqId = `send-${crypto.randomUUID()}`;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this._pendingSends.delete(reqId);
        resolve({
          ok: false,
          clientMsgId,
          error: 'Timed out waiting for server confirmation. You can safely retry.',
          code: 'TIMEOUT',
          retryable: true
        });
      }, this.sendTimeoutMs);
      if (typeof timer.unref === 'function') {
        timer.unref();
      }

      this._pendingSends.set(reqId, { reqId, clientMsgId, text, resolve, timer });
      const ok = this._sendFrame({
        type: 'message:send',
        v: PROTOCOL_VERSION,
        reqId,
        payload: {
          clientMsgId,
          text,
          clientTimestamp: Date.now()
        }
      });

      if (!ok) {
        clearTimeout(timer);
        this._pendingSends.delete(reqId);
        resolve({
          ok: false,
          clientMsgId,
          error: 'Failed to transmit message over WebSocket.',
          code: 'SEND_FAILED',
          retryable: true
        });
      }
    });
  }

  fetchHistory(params = {}) {
    if (!this.isConnected()) {
      return Promise.reject(new Error('Not connected to server.'));
    }
    const reqId = `hist-${crypto.randomUUID()}`;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this._pendingHistory.delete(reqId);
        reject(new Error('Timed out fetching message history.'));
      }, this.sendTimeoutMs);
      if (typeof timer.unref === 'function') {
        timer.unref();
      }

      this._pendingHistory.set(reqId, { reqId, resolve, reject, timer });
      const ok = this._sendFrame({
        type: 'history:fetch',
        v: PROTOCOL_VERSION,
        reqId,
        payload: params
      });
      if (!ok) {
        clearTimeout(timer);
        this._pendingHistory.delete(reqId);
        reject(new Error('Failed to send history:fetch frame.'));
      }
    });
  }
}

module.exports = { WsTransport, PROTOCOL_VERSION, DEFAULT_BACKOFF_MS };
