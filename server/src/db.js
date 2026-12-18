const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { DatabaseSync, backup } = require('node:sqlite');
const { hashToken, constantTimeHexEqual } = require('./auth');

function mapUserRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    displayName: row.display_name,
    createdAt: row.created_at,
    lastSeenAt: row.last_seen_at ?? null
  };
}

function mapTokenRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    userId: row.user_id,
    label: row.label,
    createdAt: row.created_at,
    revokedAt: row.revoked_at ?? null
  };
}

function mapMessageRow(row) {
  if (!row) return null;
  return {
    seq: Number(row.seq),
    id: row.id,
    conversationId: row.conversation_id,
    clientMsgId: row.client_msg_id,
    fromUserId: row.sender_id,
    recipientId: row.recipient_id,
    senderName: row.sender_name || row.sender_id,
    text: row.body,
    timestamp: Number(row.created_at),
    deliveredAt: row.delivered_at !== null && row.delivered_at !== undefined ? Number(row.delivered_at) : null,
    readAt: row.read_at !== null && row.read_at !== undefined ? Number(row.read_at) : null
  };
}

class ChatDatabase {
  constructor(dbPath, options = {}) {
    this.dbPath = dbPath;
    this.maxMessageLength = options.maxMessageLength ?? 2000;
    this.defaultConversationId = options.conversationId ?? 'conv_default';

    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true });
    }

    this.db = new DatabaseSync(dbPath);
    this._configurePragmas();
    this._migrate();
    this._prepareStatements();
  }

  _configurePragmas() {
    if (this.dbPath !== ':memory:') {
      this.db.exec('PRAGMA journal_mode = WAL;');
      this.db.exec('PRAGMA synchronous = NORMAL;');
    }
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.db.exec('PRAGMA busy_timeout = 5000;');
  }

  _migrate() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        display_name TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        last_seen_at INTEGER
      );

      CREATE TABLE IF NOT EXISTS user_tokens (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        token_hash TEXT NOT NULL UNIQUE,
        label TEXT NOT NULL DEFAULT 'default',
        created_at INTEGER NOT NULL,
        revoked_at INTEGER,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_user_tokens_user_id
        ON user_tokens (user_id, revoked_at);

      CREATE TABLE IF NOT EXISTS conversations (
        id TEXT PRIMARY KEY,
        kind TEXT NOT NULL DEFAULT 'direct',
        title TEXT,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS conversation_members (
        conversation_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        joined_at INTEGER NOT NULL,
        PRIMARY KEY (conversation_id, user_id),
        FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS messages (
        seq INTEGER PRIMARY KEY AUTOINCREMENT,
        id TEXT NOT NULL UNIQUE,
        conversation_id TEXT NOT NULL DEFAULT 'conv_default',
        client_msg_id TEXT NOT NULL,
        sender_id TEXT NOT NULL,
        recipient_id TEXT NOT NULL,
        body TEXT NOT NULL CHECK (length(trim(body)) > 0 AND length(body) <= 2000),
        created_at INTEGER NOT NULL,
        delivered_at INTEGER,
        read_at INTEGER,
        FOREIGN KEY (conversation_id) REFERENCES conversations(id),
        FOREIGN KEY (sender_id) REFERENCES users(id),
        FOREIGN KEY (recipient_id) REFERENCES users(id),
        UNIQUE (sender_id, client_msg_id)
      );

      CREATE INDEX IF NOT EXISTS idx_messages_conv_seq
        ON messages (conversation_id, seq);

      CREATE INDEX IF NOT EXISTS idx_messages_recipient_delivered
        ON messages (recipient_id, delivered_at, seq);

      CREATE INDEX IF NOT EXISTS idx_messages_created_at
        ON messages (created_at);

      CREATE TABLE IF NOT EXISTS sync_cursors (
        user_id TEXT NOT NULL,
        device_id TEXT NOT NULL,
        last_acked_seq INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (user_id, device_id),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );
    `);
  }

  _prepareStatements() {
    this._stmts = {
      ping: this.db.prepare('SELECT 1 AS ok'),
      upsertUser: this.db.prepare(`
        INSERT INTO users (id, display_name, created_at)
        VALUES (?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET display_name = excluded.display_name
      `),
      getUserById: this.db.prepare('SELECT id, display_name, created_at, last_seen_at FROM users WHERE id = ?'),
      listUsers: this.db.prepare('SELECT id, display_name, created_at, last_seen_at FROM users ORDER BY created_at ASC, id ASC'),
      touchUserLastSeen: this.db.prepare('UPDATE users SET last_seen_at = ? WHERE id = ?'),

      insertToken: this.db.prepare(`
        INSERT INTO user_tokens (id, user_id, token_hash, label, created_at, revoked_at)
        VALUES (?, ?, ?, ?, ?, NULL)
      `),
      listTokens: this.db.prepare(`
        SELECT id, user_id, token_hash, label, created_at, revoked_at
        FROM user_tokens
      `),
      listTokensForUser: this.db.prepare(`
        SELECT id, user_id, label, created_at, revoked_at
        FROM user_tokens
        WHERE user_id = ?
        ORDER BY created_at DESC
      `),
      revokeTokenById: this.db.prepare(`
        UPDATE user_tokens
        SET revoked_at = ?
        WHERE id = ? AND revoked_at IS NULL
      `),
      revokeTokensForUser: this.db.prepare(`
        UPDATE user_tokens
        SET revoked_at = ?
        WHERE user_id = ? AND revoked_at IS NULL
      `),
      getTokenById: this.db.prepare(`
        SELECT id, user_id, label, created_at, revoked_at
        FROM user_tokens
        WHERE id = ?
      `),

      upsertConversation: this.db.prepare(`
        INSERT OR IGNORE INTO conversations (id, kind, title, created_at)
        VALUES (?, ?, ?, ?)
      `),
      addConversationMember: this.db.prepare(`
        INSERT OR IGNORE INTO conversation_members (conversation_id, user_id, joined_at)
        VALUES (?, ?, ?)
      `),
      getConversationMembers: this.db.prepare(`
        SELECT u.id, u.display_name, u.created_at, u.last_seen_at
        FROM conversation_members cm
        JOIN users u ON u.id = cm.user_id
        WHERE cm.conversation_id = ?
        ORDER BY cm.joined_at ASC, u.id ASC
      `),

      findMessageByClientId: this.db.prepare(`
        SELECT m.*, u.display_name AS sender_name
        FROM messages m
        JOIN users u ON u.id = m.sender_id
        WHERE m.sender_id = ? AND m.client_msg_id = ?
      `),
      getMessageBySeq: this.db.prepare(`
        SELECT m.*, u.display_name AS sender_name
        FROM messages m
        JOIN users u ON u.id = m.sender_id
        WHERE m.seq = ?
      `),
      insertMessage: this.db.prepare(`
        INSERT INTO messages (id, conversation_id, client_msg_id, sender_id, recipient_id, body, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `),
      fetchMessagesAfterSeq: this.db.prepare(`
        SELECT m.*, u.display_name AS sender_name
        FROM messages m
        JOIN users u ON u.id = m.sender_id
        WHERE m.conversation_id = ? AND m.seq > ?
        ORDER BY m.seq ASC
        LIMIT ?
      `),
      fetchHistoryBeforeSeq: this.db.prepare(`
        SELECT m.*, u.display_name AS sender_name
        FROM messages m
        JOIN users u ON u.id = m.sender_id
        WHERE m.conversation_id = ? AND m.seq < ?
        ORDER BY m.seq DESC
        LIMIT ?
      `),
      getLatestSeq: this.db.prepare(`
        SELECT COALESCE(MAX(seq), 0) AS latest_seq
        FROM messages
        WHERE conversation_id = ?
      `),
      markDelivered: this.db.prepare(`
        UPDATE messages
        SET delivered_at = ?
        WHERE seq = ? AND recipient_id = ? AND delivered_at IS NULL
      `),
      markRead: this.db.prepare(`
        UPDATE messages
        SET delivered_at = COALESCE(delivered_at, ?),
            read_at = COALESCE(read_at, ?)
        WHERE seq = ? AND recipient_id = ?
      `),
      upsertSyncCursor: this.db.prepare(`
        INSERT INTO sync_cursors (user_id, device_id, last_acked_seq, updated_at)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(user_id, device_id) DO UPDATE SET
          last_acked_seq = MAX(sync_cursors.last_acked_seq, excluded.last_acked_seq),
          updated_at = excluded.updated_at
      `),
      getSyncCursor: this.db.prepare(`
        SELECT last_acked_seq
        FROM sync_cursors
        WHERE user_id = ? AND device_id = ?
      `)
    };
  }

  _runInTransaction(fn) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (err) {
      try {
        this.db.exec('ROLLBACK');
      } catch {
        // Ignore rollback failure when already closed
      }
      throw err;
    }
  }

  ping() {
    const row = this._stmts.ping.get();
    return Boolean(row && row.ok === 1);
  }

  upsertUser({ id, displayName, now = Date.now() }) {
    if (!id || typeof id !== 'string') throw new Error('User id is required');
    const cleanName = typeof displayName === 'string' && displayName.trim() ? displayName.trim() : id;
    this._stmts.upsertUser.run(id, cleanName, now);
    return mapUserRow(this._stmts.getUserById.get(id));
  }

  getUser(userId) {
    return mapUserRow(this._stmts.getUserById.get(userId));
  }

  listUsers() {
    return this._stmts.listUsers.all().map(mapUserRow);
  }

  touchUserLastSeen(userId, now = Date.now()) {
    this._stmts.touchUserLastSeen.run(now, userId);
  }

  issueToken({ userId, rawToken, tokenHash: providedHash, label = 'default', now = Date.now() }) {
    const tokenHash = providedHash || hashToken(rawToken);
    if (!tokenHash) throw new Error('Token or tokenHash is required');
    const tokenId = `tok_${crypto.randomUUID()}`;
    this._stmts.insertToken.run(tokenId, userId, tokenHash, label, now);
    return mapTokenRow(this._stmts.getTokenById.get(tokenId));
  }

  listUserTokens(userId) {
    return this._stmts.listTokensForUser.all(userId).map(mapTokenRow);
  }

  revokeToken(tokenId, now = Date.now()) {
    const res = this._stmts.revokeTokenById.run(now, tokenId);
    return {
      revoked: res.changes > 0,
      token: mapTokenRow(this._stmts.getTokenById.get(tokenId))
    };
  }

  revokeAllTokensForUser(userId, now = Date.now()) {
    const res = this._stmts.revokeTokensForUser.run(now, userId);
    return res.changes;
  }

  verifyRawToken(rawToken) {
    const presentedHash = hashToken(rawToken);
    if (!presentedHash) return { status: 'invalid', user: null, token: null };

    const allTokens = this._stmts.listTokens.all();
    let matched = null;
    for (let i = 0; i < allTokens.length; i++) {
      const row = allTokens[i];
      if (constantTimeHexEqual(presentedHash, row.token_hash)) {
        matched = row;
      }
    }

    if (!matched) {
      return { status: 'invalid', user: null, token: null };
    }
    if (matched.revoked_at !== null && matched.revoked_at !== undefined) {
      return { status: 'revoked', user: null, token: mapTokenRow(matched) };
    }
    const user = this.getUser(matched.user_id);
    if (!user) {
      return { status: 'invalid', user: null, token: null };
    }
    return { status: 'valid', user, token: mapTokenRow(matched) };
  }

  ensureConversation(conversationId = this.defaultConversationId, memberUserIds = [], title = null, now = Date.now()) {
    return this._runInTransaction(() => {
      this._stmts.upsertConversation.run(conversationId, 'direct', title, now);
      for (const uid of memberUserIds) {
        this._stmts.addConversationMember.run(conversationId, uid, now);
      }
      return {
        id: conversationId,
        members: this._stmts.getConversationMembers.all(conversationId).map(mapUserRow)
      };
    });
  }

  getDirectPeer(userId, conversationId = this.defaultConversationId) {
    const members = this._stmts.getConversationMembers.all(conversationId).map(mapUserRow);
    const inConv = members.some((m) => m.id === userId);
    if (inConv) {
      const peer = members.find((m) => m.id !== userId);
      if (peer) return peer;
    }
    const users = this.listUsers();
    return users.find((u) => u.id !== userId) || null;
  }

  insertMessageIdempotent({
    conversationId = this.defaultConversationId,
    clientMsgId,
    senderId,
    recipientId,
    body,
    now = Date.now()
  }) {
    if (typeof clientMsgId !== 'string' || !clientMsgId.trim()) {
      throw new Error('clientMsgId is required');
    }
    if (typeof body !== 'string') {
      throw new Error('Message body must be a string');
    }
    const cleanBody = body.replace(/\0/g, '').trim();
    if (!cleanBody || cleanBody.length > this.maxMessageLength) {
      throw new Error(`Message body must be 1..${this.maxMessageLength} characters`);
    }

    return this._runInTransaction(() => {
      this._stmts.upsertConversation.run(conversationId, 'direct', null, now);

      const existing = this._stmts.findMessageByClientId.get(senderId, clientMsgId);
      if (existing) {
        return { created: false, message: mapMessageRow(existing) };
      }

      const id = `msg_${crypto.randomUUID()}`;
      const info = this._stmts.insertMessage.run(
        id,
        conversationId,
        clientMsgId,
        senderId,
        recipientId,
        cleanBody,
        now
      );
      const inserted = this._stmts.getMessageBySeq.get(info.lastInsertRowid);
      return { created: true, message: mapMessageRow(inserted) };
    });
  }

  getLatestSeq(conversationId = this.defaultConversationId) {
    const row = this._stmts.getLatestSeq.get(conversationId);
    return row ? Number(row.latest_seq) : 0;
  }

  fetchMessagesAfterSeq({
    conversationId = this.defaultConversationId,
    afterSeq = 0,
    limit = 100
  }) {
    const safeAfter = Math.max(0, Number(afterSeq) || 0);
    const safeLimit = Math.max(1, Math.min(500, Number(limit) || 100));
    const rows = this._stmts.fetchMessagesAfterSeq.all(conversationId, safeAfter, safeLimit + 1);
    const hasMore = rows.length > safeLimit;
    const sliced = hasMore ? rows.slice(0, safeLimit) : rows;
    return {
      messages: sliced.map(mapMessageRow),
      hasMore
    };
  }

  fetchHistoryBeforeSeq({
    conversationId = this.defaultConversationId,
    beforeSeq,
    limit = 50
  }) {
    const cursor = beforeSeq === undefined || beforeSeq === null
      ? Number.MAX_SAFE_INTEGER
      : Math.max(0, Number(beforeSeq) || 0);
    const safeLimit = Math.max(1, Math.min(100, Number(limit) || 50));
    const rows = this._stmts.fetchHistoryBeforeSeq.all(conversationId, cursor, safeLimit + 1);
    const hasMore = rows.length > safeLimit;
    const sliced = hasMore ? rows.slice(0, safeLimit) : rows;
    return {
      messages: sliced.reverse().map(mapMessageRow),
      hasMore
    };
  }

  markDelivered({ seq, recipientId, now = Date.now() }) {
    const res = this._stmts.markDelivered.run(now, seq, recipientId);
    const message = mapMessageRow(this._stmts.getMessageBySeq.get(seq));
    return {
      updated: res.changes > 0,
      message
    };
  }

  markRead({ seq, recipientId, now = Date.now() }) {
    const res = this._stmts.markRead.run(now, now, seq, recipientId);
    const message = mapMessageRow(this._stmts.getMessageBySeq.get(seq));
    return {
      updated: res.changes > 0,
      message
    };
  }

  upsertSyncCursor({ userId, deviceId = 'default', lastAckedSeq, now = Date.now() }) {
    if (!Number.isFinite(lastAckedSeq) || lastAckedSeq < 0) return;
    this._stmts.upsertSyncCursor.run(userId, deviceId || 'default', Math.floor(lastAckedSeq), now);
  }

  getSyncCursor(userId, deviceId = 'default') {
    const row = this._stmts.getSyncCursor.get(userId, deviceId || 'default');
    return row ? Number(row.last_acked_seq) : 0;
  }

  async backupTo(destinationPath) {
    fs.mkdirSync(path.dirname(path.resolve(destinationPath)), { recursive: true });
    return backup(this.db, destinationPath);
  }

  close() {
    if (this.db) {
      this.db.close();
    }
  }
}

module.exports = { ChatDatabase, mapMessageRow };
