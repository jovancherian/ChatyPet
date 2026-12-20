(function (root, factory) {
  const exported = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  } else {
    root.PetStateMachine = exported;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const VALID_STATES = new Set([
    'idle',
    'hover',
    'poke',
    'dragging',
    'dizzy',
    'walking',
    'typing',
    'working',
    'celebrate',
    'failed'
  ]);

  class PetStateMachine {
    constructor(options = {}) {
      this.nowFn = options.nowFn || (() => Date.now());
      this.state = 'idle';
      this.stateEnteredAt = this.nowFn();
      this.hoverAnimStartAt = this.stateEnteredAt - 10000;
      this.stateUntil = 0; // 0 = indefinite
      this.isHovered = false;
      this.isComposing = false;
      this.isFriendTyping = false;
      this.facing = 1;
      this.pokeTimestamps = [];
      this.frameTick = 0;
      this.lastTickAt = this.stateEnteredAt;
      this.lastStepAt = this.stateEnteredAt;
      this.walkPhase = 0;
      this.lastDragMoveAt = 0;
      this.blinkUntil = 0;
      this.nextBlinkAt = this.stateEnteredAt + 2800;
    }

    _setState(nextState, durationMs = 0) {
      if (!VALID_STATES.has(nextState)) {
        throw new Error(`Invalid pet state: ${nextState}`);
      }
      const now = this.nowFn();
      this.state = nextState;
      this.stateEnteredAt = now;
      this.stateUntil = durationMs > 0 ? now + durationMs : 0;
    }

    onHoverEnter() {
      const wasHovered = this.isHovered;
      this.isHovered = true;
      if (this.state === 'idle') {
        if (!wasHovered) {
          this.hoverAnimStartAt = this.nowFn();
        }
        this._setState('hover');
      }
    }

    onHoverLeave() {
      this.isHovered = false;
      if (this.state === 'hover') {
        this._setState(this.isComposing ? 'typing' : 'idle');
      }
    }

    onPoke() {
      if (this.state === 'dragging') return;
      const now = this.nowFn();
      this.pokeTimestamps = this.pokeTimestamps.filter((ts) => now - ts < 1600);
      this.pokeTimestamps.push(now);
      // Match reaction_to_touch.mp4: tapping triggers startled spark squint
      this._setState('poke', 950);
    }

    onDragStart() {
      this.lastDragMoveAt = 0;
      this._setState('dragging');
    }

    onDragMove(dx) {
      if (this.state !== 'dragging') return;
      if (Math.abs(dx) > 1) {
        this.facing = dx >= 0 ? 1 : -1;
      }
      if (Math.abs(dx) > 0.5) {
        this.lastDragMoveAt = this.nowFn();
      }
    }

    onDragEnd(movedDistance = 0) {
      if (this.state !== 'dragging') return;
      if (movedDistance >= 10) {
        // Match reaction_to_moving_around.mp4: dizzy blink -> brief walk -> idle
        this._setState('dizzy', 800);
      } else {
        this._setState(this.isComposing ? 'typing' : (this.isHovered ? 'hover' : 'idle'));
      }
    }

    setComposing(active) {
      this.isComposing = Boolean(active);
      if (this.state === 'dragging') return;
      if (this.isComposing) {
        this._setState('typing');
      } else if (this.state === 'typing') {
        this._setState(this.isHovered ? 'hover' : 'idle');
      }
    }

    onUserInputTyping() {
      if (!this.isComposing) {
        this.setComposing(true);
      }
    }

    onMessageSent(workingDurationMs = 1500) {
      this.isComposing = false;
      this._setState('working', workingDurationMs);
    }

    setFriendTyping(active) {
      this.isFriendTyping = Boolean(active);
      if (this.isFriendTyping && (this.state === 'idle' || this.state === 'hover')) {
        this._setState('working');
      } else if (!this.isFriendTyping && this.state === 'working' && this.stateUntil === 0) {
        this._setState(this.isComposing ? 'typing' : (this.isHovered ? 'hover' : 'idle'));
      }
    }

    onMessageReceived(celebrateDurationMs = 1400) {
      this.isFriendTyping = false;
      this._setState('celebrate', celebrateDurationMs);
    }

    onFailed(failedDurationMs = 1220) {
      if (this.state === 'dragging') return;
      this._setState('failed', failedDurationMs);
    }

    step(now = this.nowFn()) {
      const dtMs = Math.max(0, Math.min(80, now - this.lastStepAt));
      this.lastStepAt = now;

      // Advance animation frame roughly every 140ms (~7fps pixel anim cadence)
      if (now - this.lastTickAt >= 140) {
        const steps = Math.max(1, Math.floor((now - this.lastTickAt) / 140));
        this.frameTick += steps;
        this.lastTickAt = now;
      }

      // Handle timed state transitions
      if (this.stateUntil > 0 && now >= this.stateUntil) {
        if (this.state === 'dizzy') {
          this._setState('walking', 1250);
        } else if (this.state === 'walking' || this.state === 'poke' || this.state === 'working' || this.state === 'celebrate' || this.state === 'failed') {
          if (this.isFriendTyping) {
            this._setState('working');
          } else if (this.isComposing) {
            this._setState('typing');
          } else if (this.isHovered) {
            this._setState('hover');
          } else {
            this._setState('idle');
          }
        }
      }

      // Natural blinking cadence in non-special states
      let isBlinking = false;
      if (now >= this.nextBlinkAt) {
        this.blinkUntil = now + 260;
        this.nextBlinkAt = now + 3200 + ((this.frameTick * 173) % 1400);
      }
      if (now < this.blinkUntil && (this.state === 'idle' || this.state === 'hover' || this.state === 'typing')) {
        isBlinking = true;
      }

      // Smooth vertical bobbing float (suppressed during active hover jump burst and 3D walk gait)
      const elapsed = Math.max(0, now - this.stateEnteredAt);
      const hoverElapsedMs = Math.max(0, now - this.hoverAnimStartAt);
      let floatOffsetY = 0;
      let strideAmp = 0;
      if (this.state === 'idle' || (this.state === 'hover' && hoverElapsedMs >= 620)) {
        floatOffsetY = Math.sin(now / 380) * 1.1;
      } else if (this.state === 'celebrate') {
        floatOffsetY = -Math.abs(Math.sin(elapsed / 160)) * 2.2;
      } else if (this.state === 'walking') {
        strideAmp = 1.0;
        this.walkPhase = (elapsed / 680) * Math.PI * 2;
      } else if (this.state === 'dragging') {
        if (this.lastDragMoveAt > 0) {
          const idleSinceMove = Math.max(0, now - this.lastDragMoveAt);
          strideAmp =
            idleSinceMove < 110
              ? 1.0
              : Math.max(0, 1 - (idleSinceMove - 110) / 180);
          if (strideAmp > 0.01) {
            this.walkPhase += (dtMs / 680) * Math.PI * 2 * Math.max(0.25, strideAmp);
          }
        }
      }

      return {
        state: this.state,
        frame: this.frameTick,
        stateElapsedMs: elapsed,
        hoverElapsedMs,
        walkPhase: this.walkPhase,
        strideAmp,
        isBlinking,
        headOffsetY: floatOffsetY,
        shadowScale: 1 - (floatOffsetY * -0.06),
        facing: this.facing,
        pokeCombo: this.pokeTimestamps.length
      };
    }
  }

  return { PetStateMachine, VALID_STATES };
});
