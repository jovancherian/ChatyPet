const { EventEmitter } = require('events');

const DEMO_REPLIES = [
  'Yo! Got your ping on my mascot too 👀',
  'Nice, looks super clean while coding.',
  'Ping me when you are ready to wire up Tailscale + WebSockets!',
  'Coffee break in 5? ☕'
];

class MockTransport extends EventEmitter {
  constructor(options = {}) {
    super();
    this.autoDemoReply = Boolean(options.autoDemoReply);
    this.replyDelayMs = options.replyDelayMs ?? 1700;
    this.maxLength = options.maxLength ?? 2000;
    this._seq = 0;
    this._timers = new Set();
  }

  connect() {
    this.emit('status', { connected: false, mode: 'offline-preview' });
  }

  disconnect() {
    for (const timer of this._timers) {
      clearTimeout(timer);
    }
    this._timers.clear();
  }

  setAutoDemoReply(enabled) {
    this.autoDemoReply = Boolean(enabled);
    this.emit('config', { autoDemoReply: this.autoDemoReply });
  }

  sendTyping(isTyping) {
    // No-op in local offline UI preview mode
    this.emit('localTyping', Boolean(isTyping));
  }

  sendMessage(rawText) {
    const text = typeof rawText === 'string' ? rawText.trim() : '';
    if (!text) {
      return { ok: false, error: 'Message cannot be empty.' };
    }
    if (text.length > this.maxLength) {
      return { ok: false, error: `Message exceeds ${this.maxLength} characters.` };
    }

    this._seq += 1;
    const message = {
      id: `local-${this._seq}`,
      from: 'you',
      text,
      timestamp: Date.now()
    };

    // Offline preview: message intentionally goes nowhere over the network
    this.emit('sent', message);

    if (this.autoDemoReply) {
      const typingTimer = setTimeout(() => {
        this._timers.delete(typingTimer);
        this.simulateFriendTyping(true);
      }, 450);
      this._timers.add(typingTimer);

      const replyTimer = setTimeout(() => {
        this._timers.delete(replyTimer);
        this.simulateFriendTyping(false);
        const replyText = DEMO_REPLIES[(this._seq - 1) % DEMO_REPLIES.length];
        this.simulateReply(replyText);
      }, this.replyDelayMs);
      this._timers.add(replyTimer);
    }

    return { ok: true, message };
  }

  simulateFriendTyping(isTyping) {
    this.emit('typing', { from: 'friend', isTyping: Boolean(isTyping) });
  }

  simulateReply(text = 'Hey! Just testing the mascot reply card.') {
    this._seq += 1;
    this.emit('message', {
      id: `demo-${this._seq}`,
      from: 'friend',
      text: String(text),
      timestamp: Date.now()
    });
  }
}

module.exports = { MockTransport, DEMO_REPLIES };
