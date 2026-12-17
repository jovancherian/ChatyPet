const test = require('node:test');
const assert = require('node:assert/strict');
const { PetStateMachine, VALID_STATES } = require('../src/renderer/pet/stateMachine');
const sprites = require('../src/renderer/pet/sprites');
const { STAGE_W, STAGE_H, solvePose } = sprites;
const { PALETTE } = require('../src/renderer/pet/palette');
const { PetCanvasRenderer } = require('../src/renderer/pet/renderer');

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

test('all mascot states solve articulated vector poses with continuous Canvas2D rendering', () => {
  assert.ok(STAGE_W >= 100 && STAGE_H >= 120);
  assert.ok(PALETTE.outline && PALETTE.eyeCyan && PALETTE.cloudMid);

  for (const state of VALID_STATES) {
    for (const frame of [0, 1, 2, 3]) {
      const pose = solvePose({ state, frame, isBlinking: false });
      assert.equal(pose.state, state);
      assert.ok(Array.isArray(pose.head.curves) && pose.head.curves.length >= 10);
      assert.ok(Number.isFinite(pose.visor.w) && pose.visor.w > 40);
      assert.ok(Number.isFinite(pose.leftArm.angle) && Number.isFinite(pose.rightArm.angle));
      assert.ok(Number.isFinite(pose.leftLeg.hx) && Number.isFinite(pose.rightLeg.hx));
      assert.ok(pose.shadow.rx > 5 && pose.shadow.ry > 1);
    }
  }

  // Verify Canvas2D renderer draws continuous Bezier/ellipse paths with zero pixel-tile mosaics
  const calls = [];
  const fakeGrad = { addColorStop() {} };
  const fakeCtx = {
    imageSmoothingEnabled: false,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    save() {},
    restore() {},
    setTransform() {},
    clearRect() {},
    translate() {},
    scale() {},
    rotate() {},
    clip() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    bezierCurveTo() { calls.push('bezierCurveTo'); },
    quadraticCurveTo() { calls.push('quadraticCurveTo'); },
    ellipse() { calls.push('ellipse'); },
    arc() {},
    fill() { calls.push('fill'); },
    stroke() { calls.push('stroke'); },
    fillRect(x, y, w, h) { calls.push(['fillRect', w, h]); },
    createLinearGradient() { return fakeGrad; },
    createRadialGradient() { return fakeGrad; }
  };

  const fakeCanvas = {
    width: 0,
    height: 0,
    style: {},
    getContext() { return fakeCtx; }
  };

  const sm = new PetStateMachine();
  const renderer = new PetCanvasRenderer(fakeCanvas, sm, { palette: PALETTE, sprites });
  for (const state of VALID_STATES) {
    sm._setState(state);
    renderer.renderFrame(Date.now());
  }

  const beziers = calls.filter((c) => c === 'bezierCurveTo').length;
  const smallTileRects = calls.filter((c) => Array.isArray(c) && c[0] === 'fillRect' && c[1] <= 4 && c[2] <= 4).length;
  assert.ok(beziers >= 20, `expected smooth bezier vector curves, got ${beziers}`);
  assert.equal(smallTileRects, 0, 'renderer must not draw individual pixel-tile rects');
});

test('hover transition performs crouch -> both-arms-up hop -> calm settle sequence', () => {
  let clock = 2000;
  const sm = new PetStateMachine({ nowFn: () => clock });
  sm.onHoverEnter();

  // Crouch anticipation around 160ms
  clock = 2160;
  let snap = sm.step(clock);
  let pose = solvePose(snap);
  assert.ok(pose.bodyShiftY > 5, `expected downward crouch, got ${pose.bodyShiftY}`);
  assert.ok(pose.leftLeg.scaleY < 0.9 && pose.rightLeg.scaleY < 0.9);

  // Jump apex around 335ms: mascot leaps up with both arms raised
  clock = 2335;
  snap = sm.step(clock);
  pose = solvePose(snap);
  assert.ok(pose.bodyShiftY < -12, `expected jump apex < -12, got ${pose.bodyShiftY}`);
  assert.ok(pose.leftArm.angle > 1.4 && pose.rightArm.angle < -1.2, 'expected both arms raised');
  assert.equal(pose.showForegroundArms, true);

  // Settled hover >= 620ms: arms back at resting sides
  clock = 2700;
  snap = sm.step(clock);
  pose = solvePose(snap);
  assert.ok(pose.leftArm.angle < 0.4 && pose.rightArm.angle > -0.4);
});
