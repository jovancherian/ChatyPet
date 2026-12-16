const test = require('node:test');
const assert = require('node:assert/strict');
const { PetStateMachine, VALID_STATES } = require('../src/renderer/pet/stateMachine');
const { GRID_W, GRID_H, composeSprite } = require('../src/renderer/pet/sprites');
const { PALETTE } = require('../src/renderer/pet/palette');

test('state machine transitions through hover, poke, and back to hover/idle', () => {
  let clock = 1000;
  const sm = new PetStateMachine({ nowFn: () => clock });
  assert.equal(sm.step(clock).state, 'idle');

  sm.onHoverEnter();
  assert.equal(sm.step(clock).state, 'hover');

  sm.onPoke();
  assert.equal(sm.step(clock).state, 'poke');

  // After poke timer (950ms), returns to hover while still hovered
  clock += 1000;
  assert.equal(sm.step(clock).state, 'hover');

  sm.onHoverLeave();
  assert.equal(sm.step(clock).state, 'idle');
});

test('dragging a large distance triggers dizzy -> walking -> idle sequence', () => {
  let clock = 5000;
  const sm = new PetStateMachine({ nowFn: () => clock });

  sm.onDragStart();
  sm.onDragMove(-12);
  let snap = sm.step(clock);
  assert.equal(snap.state, 'dragging');
  assert.equal(snap.facing, -1);

  sm.onDragEnd(48);
  assert.equal(sm.step(clock).state, 'dizzy');

  clock += 850;
  assert.equal(sm.step(clock).state, 'walking');

  clock += 1300;
  assert.equal(sm.step(clock).state, 'idle');
});

test('composing, sending, friend typing, and incoming reply states behave cleanly', () => {
  let clock = 10000;
  const sm = new PetStateMachine({ nowFn: () => clock });

  sm.setComposing(true);
  assert.equal(sm.step(clock).state, 'typing');

  sm.onMessageSent(1500);
  assert.equal(sm.step(clock).state, 'working');

  clock += 1600;
  assert.equal(sm.step(clock).state, 'idle');

  sm.setFriendTyping(true);
  assert.equal(sm.step(clock).state, 'working');

  sm.onMessageReceived(2000);
  assert.equal(sm.step(clock).state, 'celebrate');

  clock += 2100;
  assert.equal(sm.step(clock).state, 'idle');
});

test('all mascot states compose valid 36x40 sprite grids using defined palette keys', () => {
  for (const state of VALID_STATES) {
    for (const frame of [0, 1, 2, 3]) {
      const grid = composeSprite({ state, frame, isBlinking: false });
      assert.equal(grid.length, GRID_H, `height mismatch for ${state}`);
      let painted = 0;
      for (const row of grid) {
        assert.equal(row.length, GRID_W, `width mismatch for ${state}`);
        for (const ch of row) {
          assert.ok(Object.prototype.hasOwnProperty.call(PALETTE, ch), `unknown palette key ${ch}`);
          if (ch !== '.') painted += 1;
        }
      }
      assert.ok(painted > 150, `sprite unexpectedly sparse for ${state}`);
    }
  }
});
