(function (root, factory) {
  const exported = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  } else {
    root.PetSpriteAtlas = exported;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const SHEET_URL = './assets/codex-spritesheet-v4.webp';
  const CELL_W = 192;
  const CELL_H = 208;
  const COLUMNS = 8;
  const ROWS = 9;
  const SHEET_W = COLUMNS * CELL_W; // 1536
  const SHEET_H = ROWS * CELL_H; // 1872

  // Provided 8x1 typing-bend sprite sheet (928x130, 116x130 cells matching typing-bend.webp)
  const TYPING_SHEET_URL = './assets/typing-sprite-sheet.png';
  const TYPING_CELL_W = 116;
  const TYPING_CELL_H = 130;
  const TYPING_COLUMNS = 8;
  // Skip redundant upright cols 0-1 (already standing in Row 1 idle & avoids col 0 edge speckles)
  // Snappy 230ms one-shot entry holding col 7 (< ⌣) cleanly while composing.
  const TYPING_TRACK = {
    cols: [2, 3, 4, 5, 6, 7],
    durations: [40, 40, 50, 50, 50],
    // Measured bottom-opaque alpha Y per col (alpha >= 40) so feet stay firmly grounded on y=111.43
    // while the head genuinely bends downward toward the compose box instead of lifting upward.
    colMaxY: { 2: 126, 3: 126, 4: 121, 5: 120, 6: 120, 7: 119 },
    // Calibrated to codex-spritesheet-v4.webp Row 1 idle (70.50x83.23 stage px, cx=55.76, feet y=111.43)
    drawW: 78.5,
    drawH: 88.0,
    drawX: 14.1,
    feetBaselineY: 111.43
  };

  // Official row definitions and frame durations (ms) from important_github_renders/model.rs
  // Row numbers noted as 0-based index (1-based line in sheet).
  const ATLAS_ROWS = {
    idle: { row: 0, count: 6, durations: [1680, 660, 660, 840, 840, 1920], loop: true }, // Row 1
    runningRight: { row: 1, count: 8, durations: [120, 120, 120, 120, 120, 120, 120, 220], loop: true }, // Row 2
    runningLeft: { row: 2, count: 8, durations: [120, 120, 120, 120, 120, 120, 120, 220], loop: true }, // Row 3
    waving: { row: 3, count: 4, durations: [140, 140, 140, 280], loop: true }, // Row 4 (incoming / celebrate)
    jumping: { row: 4, count: 5, durations: [140, 140, 140, 140, 280], loop: false }, // Row 5 (hover hop)
    failed: { row: 5, count: 8, durations: [140, 140, 140, 140, 140, 140, 140, 240], loop: false }, // Row 6 (server down / error)
    waiting: { row: 6, count: 6, durations: [150, 150, 150, 150, 150, 260], loop: true }, // Row 7 (cataloged, unused)
    running: { row: 7, count: 6, durations: [120, 120, 120, 120, 120, 220], loop: true }, // Row 8 (sending / working laptop)
    review: { row: 8, count: 6, durations: [150, 150, 150, 150, 150, 200], loop: false } // Row 9 (poke happy ^ ^ jump; last trimmed 280->200 to fit 950ms timer)
  };

  function totalDurationMs(spec) {
    let sum = 0;
    for (let i = 0; i < spec.durations.length; i++) {
      sum += spec.durations[i];
    }
    return sum;
  }

  function pickColForElapsed(spec, elapsedMs) {
    const safeElapsed = Math.max(0, elapsedMs);
    const total = totalDurationMs(spec);
    if (total <= 0) return 0;

    if (!spec.loop && safeElapsed >= total) {
      return spec.count - 1;
    }

    let t = spec.loop ? safeElapsed % total : safeElapsed;
    for (let i = 0; i < spec.durations.length; i++) {
      if (t < spec.durations[i]) return i;
      t -= spec.durations[i];
    }
    return spec.count - 1;
  }

  function cellRect(row, col) {
    const r = Math.max(0, Math.min(ROWS - 1, row));
    const c = Math.max(0, Math.min(COLUMNS - 1, col));
    return {
      sheet: 'main',
      row: r,
      col: c,
      sx: c * CELL_W,
      sy: r * CELL_H,
      sw: CELL_W,
      sh: CELL_H
    };
  }

  function resolveTypingFrame(elapsedMs) {
    const safeElapsed = Math.max(0, elapsedMs);
    let t = safeElapsed;
    let col = TYPING_TRACK.cols[TYPING_TRACK.cols.length - 1];
    for (let i = 0; i < TYPING_TRACK.durations.length; i++) {
      if (t < TYPING_TRACK.durations[i]) {
        col = TYPING_TRACK.cols[i];
        break;
      }
      t -= TYPING_TRACK.durations[i];
    }
    const clampedCol = Math.max(0, Math.min(TYPING_COLUMNS - 1, col));
    const maxY = TYPING_TRACK.colMaxY[clampedCol] ?? 126;
    const groundedDrawY = TYPING_TRACK.feetBaselineY - maxY * (TYPING_TRACK.drawH / TYPING_CELL_H);
    return {
      sheet: 'typing',
      row: 0,
      col: clampedCol,
      sx: clampedCol * TYPING_CELL_W,
      sy: 0,
      sw: TYPING_CELL_W,
      sh: TYPING_CELL_H,
      drawW: TYPING_TRACK.drawW,
      drawH: TYPING_TRACK.drawH,
      drawX: TYPING_TRACK.drawX,
      drawY: groundedDrawY,
      shadowScale: clampedCol >= 4 ? 0.96 : 1.0,
      track: 'typing'
    };
  }

  /**
   * Maps a PetStateMachine snapshot to an official codex-spritesheet-v4.webp frame cell,
   * or to the dedicated typing-sprite-sheet.png frame for 'typing'.
   */
  function resolveSpriteFrame(snap, nowMs = 0) {
    if (!snap) {
      return null;
    }

    const elapsed = Math.max(0, snap.stateElapsedMs || 0);
    if (snap.state === 'typing') {
      return resolveTypingFrame(elapsed);
    }

    const hoverElapsed = Math.max(0, snap.hoverElapsedMs || 0);
    const facing = snap.facing < 0 ? -1 : 1;

    switch (snap.state) {
      case 'idle': {
        const spec = ATLAS_ROWS.idle;
        const col = pickColForElapsed(spec, nowMs);
        return { ...cellRect(spec.row, col), shadowScale: 1.0, track: 'idle' };
      }

      case 'hover': {
        const jumpSpec = ATLAS_ROWS.jumping;
        const jumpTotal = totalDurationMs(jumpSpec); // 840ms
        if (hoverElapsed < jumpTotal) {
          const col = pickColForElapsed(jumpSpec, hoverElapsed);
          const jumpShadows = [0.92, 0.80, 0.62, 0.86, 1.0];
          return {
            ...cellRect(jumpSpec.row, col),
            shadowScale: jumpShadows[col] ?? 1.0,
            track: 'jumping'
          };
        }
        // Calm idle loop while cursor stays hovered after the greeting hop
        const idleSpec = ATLAS_ROWS.idle;
        const col = pickColForElapsed(idleSpec, nowMs);
        return { ...cellRect(idleSpec.row, col), shadowScale: 1.0, track: 'idle' };
      }

      case 'walking': {
        const spec = facing < 0 ? ATLAS_ROWS.runningLeft : ATLAS_ROWS.runningRight;
        const col = pickColForElapsed(spec, elapsed);
        return { ...cellRect(spec.row, col), shadowScale: 0.96, track: facing < 0 ? 'runningLeft' : 'runningRight' };
      }

      case 'dragging': {
        const spec = facing < 0 ? ATLAS_ROWS.runningLeft : ATLAS_ROWS.runningRight;
        const amp = typeof snap.strideAmp === 'number' ? snap.strideAmp : 1.0;
        if (amp <= 0.05) {
          // Hold calm standing frame when cursor pauses mid-drag
          return { ...cellRect(spec.row, 0), shadowScale: 1.0, track: facing < 0 ? 'runningLeft' : 'runningRight' };
        }
        const phase = typeof snap.walkPhase === 'number' ? snap.walkPhase : (elapsed / 1060) * Math.PI * 2;
        const norm = (((phase % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2);
        const col = Math.min(spec.count - 1, Math.floor(norm * spec.count));
        return { ...cellRect(spec.row, col), shadowScale: 0.94, track: facing < 0 ? 'runningLeft' : 'runningRight' };
      }

      case 'celebrate': {
        // Row 4 (index 3, waving) for incoming messages
        const spec = ATLAS_ROWS.waving;
        const col = pickColForElapsed(spec, elapsed);
        return { ...cellRect(spec.row, col), shadowScale: 1.0, track: 'waving' };
      }

      case 'poke': {
        // Row 9 (index 8, review happy ^ ^ jump) for single-click / poke
        const spec = ATLAS_ROWS.review;
        const col = pickColForElapsed(spec, elapsed);
        const pokeShadows = [0.95, 0.88, 0.62, 0.92, 1.0, 0.98];
        return { ...cellRect(spec.row, col), shadowScale: pokeShadows[col] ?? 1.0, track: 'review' };
      }

      case 'working': {
        // Row 8 (index 7, running laptop) for sending / friend typing
        const spec = ATLAS_ROWS.running;
        const col = pickColForElapsed(spec, elapsed);
        return { ...cellRect(spec.row, col), shadowScale: 1.02, track: 'running' };
      }

      case 'failed': {
        // Row 6 (index 5, failed) for server down on startup (once) & send errors
        const spec = ATLAS_ROWS.failed;
        const col = pickColForElapsed(spec, elapsed);
        return { ...cellRect(spec.row, col), shadowScale: 1.0, track: 'failed' };
      }

      case 'dizzy': {
        // Reuse Row 6 frames 2 (x x) and 3 (~ ~) during post-drag dizzy beat
        const spec = ATLAS_ROWS.failed;
        const col = Math.floor(elapsed / 200) % 2 === 0 ? 2 : 3;
        return { ...cellRect(spec.row, col), shadowScale: 0.96, track: 'dizzy' };
      }

      default: {
        const spec = ATLAS_ROWS.idle;
        const col = pickColForElapsed(spec, nowMs);
        return { ...cellRect(spec.row, col), shadowScale: 1.0, track: 'idle' };
      }
    }
  }

  return {
    SHEET_URL,
    TYPING_SHEET_URL,
    CELL_W,
    CELL_H,
    TYPING_CELL_W,
    TYPING_CELL_H,
    COLUMNS,
    ROWS,
    TYPING_COLUMNS,
    SHEET_W,
    SHEET_H,
    ATLAS_ROWS,
    TYPING_TRACK,
    totalDurationMs,
    pickColForElapsed,
    resolveTypingFrame,
    resolveSpriteFrame
  };
});
