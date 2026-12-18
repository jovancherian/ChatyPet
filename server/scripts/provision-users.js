#!/usr/bin/env node
const { loadConfig } = require('../src/config');
const { generateToken } = require('../src/auth');
const { ChatDatabase } = require('../src/db');

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const item = argv[i];
    if (!item.startsWith('--')) continue;
    const eqIdx = item.indexOf('=');
    if (eqIdx !== -1) {
      args[item.slice(2, eqIdx)] = item.slice(eqIdx + 1);
    } else {
      const next = argv[i + 1];
      if (next && !next.startsWith('--')) {
        args[item.slice(2)] = next;
        i += 1;
      } else {
        args[item.slice(2)] = true;
      }
    }
  }
  return args;
}

function printHelp() {
  console.log(`ChatyPet Server User & Token Provisioning CLI

Usage:
  node scripts/provision-users.js --seed-pair [--user-a id --name-a name --user-b id --name-b name]
  node scripts/provision-users.js --seed-local
  node scripts/provision-users.js --add-user <userId> --name <displayName> [--issue-token] [--label <label>]
  node scripts/provision-users.js --issue-token <userId> [--label <label>] [--revoke-existing]
  node scripts/provision-users.js --revoke-token <tokenId>
  node scripts/provision-users.js --list
  node scripts/provision-users.js --backup <destPath>

Options:
  --db <path>   Override DB_PATH (defaults to config DB_PATH)
`);
}

async function run() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || args.h || Object.keys(args).length === 0) {
    printHelp();
    return;
  }

  const config = loadConfig(args.db ? { dbPath: args.db } : {});
  const db = new ChatDatabase(config.dbPath, {
    maxMessageLength: config.maxMessageLength,
    conversationId: config.conversationId
  });

  try {
    if (args['seed-local'] || args['seed-pair']) {
      const userAId = args['user-a'] || 'user_a';
      const userAName = args['name-a'] || 'User A';
      const userBId = args['user-b'] || 'user_b';
      const userBName = args['name-b'] || 'User B';

      db.upsertUser({ id: userAId, displayName: userAName });
      db.upsertUser({ id: userBId, displayName: userBName });
      db.ensureConversation(config.conversationId, [userAId, userBId]);

      if (args['revoke-existing']) {
        db.revokeAllTokensForUser(userAId);
        db.revokeAllTokensForUser(userBId);
      }

      const tokenA = generateToken();
      const tokenB = generateToken();
      const recA = db.issueToken({ userId: userAId, rawToken: tokenA, label: args.label || 'primary' });
      const recB = db.issueToken({ userId: userBId, rawToken: tokenB, label: args.label || 'primary' });

      console.log(`Database: ${config.dbPath}`);
      console.log(`Conversation: ${config.conversationId}`);
      console.log('');
      console.log(`[${userAId}] (${userAName})`);
      console.log(`  tokenId: ${recA.id}`);
      console.log(`  token:   ${tokenA}`);
      console.log('');
      console.log(`[${userBId}] (${userBName})`);
      console.log(`  tokenId: ${recB.id}`);
      console.log(`  token:   ${tokenB}`);
      console.log('');
      console.log('Store these bearer tokens safely in each ChatyPet Settings window (only SHA-256 hashes are stored in SQLite).');
      return;
    }

    if (args['add-user']) {
      const userId = String(args['add-user']);
      const displayName = args.name ? String(args.name) : userId;
      const user = db.upsertUser({ id: userId, displayName });
      const users = db.listUsers().map((u) => u.id);
      db.ensureConversation(config.conversationId, users);
      console.log(`Upserted user: ${user.id} (${user.displayName})`);
      if (args['issue-token']) {
        const raw = generateToken();
        const rec = db.issueToken({ userId: user.id, rawToken: raw, label: args.label || 'primary' });
        console.log(`  tokenId: ${rec.id}`);
        console.log(`  token:   ${raw}`);
      }
      return;
    }

    if (args['issue-token']) {
      const userId = String(args['issue-token']);
      const user = db.getUser(userId);
      if (!user) {
        console.error(`User not found: ${userId}`);
        process.exitCode = 1;
        return;
      }
      if (args['revoke-existing']) {
        const revokedCount = db.revokeAllTokensForUser(userId);
        console.log(`Revoked ${revokedCount} prior token(s) for ${userId}`);
      }
      const raw = generateToken();
      const rec = db.issueToken({ userId, rawToken: raw, label: args.label || 'rotated' });
      console.log(`Issued new token for ${user.id} (${user.displayName}):`);
      console.log(`  tokenId: ${rec.id}`);
      console.log(`  token:   ${raw}`);
      return;
    }

    if (args['revoke-token']) {
      const tokenId = String(args['revoke-token']);
      const res = db.revokeToken(tokenId);
      if (!res.token) {
        console.error(`Token ID not found: ${tokenId}`);
        process.exitCode = 1;
        return;
      }
      console.log(res.revoked
        ? `Revoked token ${tokenId} for user ${res.token.userId}`
        : `Token ${tokenId} was already revoked at ${new Date(res.token.revokedAt).toISOString()}`);
      return;
    }

    if (args.list) {
      const users = db.listUsers();
      console.log(`Database: ${config.dbPath}`);
      if (users.length === 0) {
        console.log('No users provisioned.');
        return;
      }
      for (const u of users) {
        console.log(`- ${u.id} (${u.displayName}) lastSeen=${u.lastSeenAt ? new Date(u.lastSeenAt).toISOString() : 'never'}`);
        const tokens = db.listUserTokens(u.id);
        for (const t of tokens) {
          const state = t.revokedAt ? `REVOKED (${new Date(t.revokedAt).toISOString()})` : 'ACTIVE';
          console.log(`    token ${t.id} [${t.label}] -> ${state}`);
        }
      }
      return;
    }

    if (args.backup) {
      const dest = String(args.backup);
      const pages = await db.backupTo(dest);
      console.log(`SQLite backup complete (${pages} pages) -> ${dest}`);
      return;
    }

    printHelp();
  } finally {
    db.close();
  }
}

run().catch((err) => {
  console.error('Provisioning failed:', err);
  process.exit(1);
});
