const crypto = require('crypto');

const TOKEN_PREFIX = 'cp_live_';

function generateToken(prefix = TOKEN_PREFIX) {
  return `${prefix}${crypto.randomBytes(32).toString('base64url')}`;
}

function hashToken(rawToken) {
  if (typeof rawToken !== 'string' || rawToken.length === 0) {
    return '';
  }
  return crypto.createHash('sha256').update(rawToken, 'utf8').digest('hex');
}

function constantTimeHexEqual(hexA, hexB) {
  if (typeof hexA !== 'string' || typeof hexB !== 'string') return false;
  if (hexA.length === 0 || hexA.length !== hexB.length) return false;
  const bufA = Buffer.from(hexA, 'hex');
  const bufB = Buffer.from(hexB, 'hex');
  if (bufA.length === 0 || bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

module.exports = {
  TOKEN_PREFIX,
  generateToken,
  hashToken,
  constantTimeHexEqual
};
