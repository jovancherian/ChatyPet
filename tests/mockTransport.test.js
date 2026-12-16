const test = require('node:test');
const assert = require('node:assert/strict');
const { MockTransport } = require('../src/main/transport/mockTransport');

test('MockTransport rejects empty or oversized messages', () => {
  const transport = new MockTransport();
  assert.equal(transport.sendMessage('').ok, false);
  assert.equal(transport.sendMessage('   \n\t  ').ok, false);
  assert.equal(transport.sendMessage('x'.repeat(2001)).ok, false);
});

test('MockTransport sends messages to nowhere by default without auto-reply', async () => {
  const transport = new MockTransport({ autoDemoReply: false, replyDelayMs: 20 });
  const received = [];
  const sent = [];
  transport.on('sent', (m) => sent.push(m));
  transport.on('message', (m) => received.push(m));

  const res = transport.sendMessage('  hello friend  ');
  assert.equal(res.ok, true);
  assert.equal(res.message.text, 'hello friend');
  assert.equal(sent.length, 1);

  await new Promise((r) => setTimeout(r, 50));
  assert.equal(received.length, 0);
  transport.disconnect();
});

test('MockTransport supports simulated typing, manual reply, and auto-demo mode', async () => {
  const transport = new MockTransport({ autoDemoReply: true, replyDelayMs: 30 });
  const events = [];
  transport.on('typing', (t) => events.push({ kind: 'typing', ...t }));
  transport.on('message', (m) => events.push({ kind: 'message', ...m }));

  transport.simulateReply('manual test');
  assert.equal(events.filter((e) => e.kind === 'message').length, 1);

  const res = transport.sendMessage('ping');
  assert.equal(res.ok, true);

  await new Promise((r) => setTimeout(r, 80));
  const messages = events.filter((e) => e.kind === 'message');
  assert.equal(messages.length, 2);
  transport.disconnect();
});
