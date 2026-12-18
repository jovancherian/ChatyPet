const { loadConfig } = require('./config');
const { createChatServer } = require('./wsServer');

async function main() {
  const config = loadConfig();
  const app = createChatServer(config);
  const info = await app.start();

  console.log(`[chatypet-server] listening on ${info.host}:${info.port} (ws=${config.wsPath}, health=${config.healthPath})`);
  console.log(`[chatypet-server] sqlite db=${config.dbPath}`);

  let shuttingDown = false;
  const shutdown = async (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[chatypet-server] received ${signal}, shutting down...`);
    try {
      await app.stop();
      process.exit(0);
    } catch (err) {
      console.error('[chatypet-server] shutdown error:', err);
      process.exit(1);
    }
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

if (require.main === module) {
  main().catch((err) => {
    console.error('[chatypet-server] fatal startup error:', err);
    process.exit(1);
  });
}

module.exports = { main };
