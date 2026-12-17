const test = require('node:test');
const assert = require('node:assert/strict');
const { clampWindowToMascotBounds, selectTargetDisplay } = require('../src/main/windowBounds');

const WIN_W = 376;
const WIN_H = 364;
const INSET = { left: 147, right: 147, top: 143, bottom: 110 };

const PRIMARY = {
  bounds: { x: 0, y: 0, width: 1536, height: 864 },
  workArea: { x: 0, y: 0, width: 1536, height: 816 }
};

test('mascot silhouette reaches all 4 screen corners with zero invisible barriers', () => {
  const petW = WIN_W - INSET.left - INSET.right;
  const petH = WIN_H - INSET.top - INSET.bottom;

  // Extreme top-left drag
  const tl = clampWindowToMascotBounds(-500, -500, WIN_W, WIN_H, INSET, [PRIMARY]);
  assert.ok(tl.x + INSET.left <= 0, `expected left corner <= 0, got ${tl.x + INSET.left}`);
  assert.ok(tl.y + INSET.top <= 0, `expected top corner <= 0, got ${tl.y + INSET.top}`);

  // Extreme top-right drag
  const tr = clampWindowToMascotBounds(2000, -500, WIN_W, WIN_H, INSET, [PRIMARY]);
  assert.ok(tr.x + INSET.left + petW >= 1536, `expected right corner >= 1536, got ${tr.x + INSET.left + petW}`);
  assert.ok(tr.y + INSET.top <= 0, `expected top corner <= 0, got ${tr.y + INSET.top}`);

  // Extreme bottom-left drag (should pass taskbar height into display bottom corner)
  const bl = clampWindowToMascotBounds(-500, 1200, WIN_W, WIN_H, INSET, [PRIMARY]);
  assert.ok(bl.x + INSET.left <= 0);
  assert.ok(bl.y + INSET.top + petH >= 864, `expected bottom corner >= 864, got ${bl.y + INSET.top + petH}`);

  // Extreme bottom-right drag
  const br = clampWindowToMascotBounds(2000, 1200, WIN_W, WIN_H, INSET, [PRIMARY]);
  assert.ok(br.x + INSET.left + petW >= 1536);
  assert.ok(br.y + INSET.top + petH >= 864);
});

test('multi-monitor clamping transfers cleanly across displays without staggered dead zones', () => {
  const SECONDARY = {
    bounds: { x: 1536, y: 120, width: 1280, height: 720 },
    workArea: { x: 1536, y: 120, width: 1280, height: 680 }
  };
  const displays = [PRIMARY, SECONDARY];

  // Mascot center just inside secondary display at top edge (x=1800, y=50 above secondary y=120)
  const target = selectTargetDisplay(1800, 50, displays);
  assert.deepEqual(target, SECONDARY.bounds);

  const clamped = clampWindowToMascotBounds(1800 - 188, -120, WIN_W, WIN_H, INSET, displays);
  assert.equal(clamped.y + INSET.top, SECONDARY.bounds.y - 4);
});
