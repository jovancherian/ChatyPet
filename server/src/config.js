const path = require('path');

function parseIntEnv(value, fallback, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) {
  if (value === undefined || value === null || value === '') return fallback;
  const parsed = Number.parseInt(String(value), 10);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) {
    throw new Error(`Invalid integer configuration value: "${value}"`);
  }
  return parsed;
}

function loadConfig(overrides = {}, env = process.env) {
  const defaultDbPath = path.resolve(__dirname, '..', 'data', 'chatypet.db');

  const config = {
    host: overrides.host ?? env.HOST ?? '127.0.0.1',
    port: overrides.port !== undefined
      ? overrides.port
      : parseIntEnv(env.PORT, 3847, { min: 0, max: 65535 }),
    wsPath: overrides.wsPath ?? env.WS_PATH ?? '/ws',
    healthPath: overrides.healthPath ?? env.HEALTH_PATH ?? '/healthz',
    dbPath: overrides.dbPath ?? env.DB_PATH ?? defaultDbPath,
    conversationId: overrides.conversationId ?? env.CONVERSATION_ID ?? 'conv_default',
    maxMessageLength: overrides.maxMessageLength ?? parseIntEnv(env.MAX_MESSAGE_LENGTH, 2000, { min: 1, max: 10000 }),
    maxPayloadBytes: overrides.maxPayloadBytes ?? parseIntEnv(env.MAX_PAYLOAD_BYTES, 16384, { min: 1024, max: 1048576 }),
    authTimeoutMs: overrides.authTimeoutMs ?? parseIntEnv(env.AUTH_TIMEOUT_MS, 5000, { min: 250, max: 60000 }),
    heartbeatIntervalMs: overrides.heartbeatIntervalMs ?? parseIntEnv(env.HEARTBEAT_INTERVAL_MS, 25000, { min: 500, max: 120000 }),
    typingTtlMs: overrides.typingTtlMs ?? parseIntEnv(env.TYPING_TTL_MS, 5000, { min: 500, max: 30000 }),
    rateLimitWindowMs: overrides.rateLimitWindowMs ?? parseIntEnv(env.RATE_LIMIT_WINDOW_MS, 10000, { min: 1000, max: 60000 }),
    rateLimitMaxMsgs: overrides.rateLimitMaxMsgs ?? parseIntEnv(env.RATE_LIMIT_MAX_MSGS, 30, { min: 1, max: 1000 }),
    historyDefaultLimit: overrides.historyDefaultLimit ?? parseIntEnv(env.HISTORY_DEFAULT_LIMIT, 50, { min: 1, max: 200 }),
    historyMaxLimit: overrides.historyMaxLimit ?? parseIntEnv(env.HISTORY_MAX_LIMIT, 100, { min: 1, max: 500 })
  };

  if (!config.wsPath.startsWith('/')) {
    config.wsPath = `/${config.wsPath}`;
  }
  if (!config.healthPath.startsWith('/')) {
    config.healthPath = `/${config.healthPath}`;
  }

  return config;
}

module.exports = { loadConfig, parseIntEnv };
