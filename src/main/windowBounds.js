/**
 * Clamps a transparent mascot overlay window against display bounds using
 * the mascot silhouette's inset rect rather than the outer transparent frame,
 * so the mascot can move freely into all 4 screen corners and across monitors.
 */

const DEFAULT_EDGE_TUCK = 4;

function getDisplayRect(display) {
  return (display && (display.bounds || display.workArea)) || null;
}

function selectTargetDisplay(petCx, petCy, displays) {
  if (!Array.isArray(displays) || displays.length === 0) return null;

  let bestDisplay = null;
  let bestDistSq = Infinity;

  for (let i = 0; i < displays.length; i++) {
    const rect = getDisplayRect(displays[i]);
    if (!rect) continue;

    if (
      petCx >= rect.x &&
      petCx <= rect.x + rect.width &&
      petCy >= rect.y &&
      petCy <= rect.y + rect.height
    ) {
      return rect;
    }

    const dx = Math.max(rect.x - petCx, 0, petCx - (rect.x + rect.width));
    const dy = Math.max(rect.y - petCy, 0, petCy - (rect.y + rect.height));
    const distSq = dx * dx + dy * dy;
    if (distSq < bestDistSq) {
      bestDistSq = distSq;
      bestDisplay = rect;
    }
  }

  return bestDisplay;
}

function clampWindowToMascotBounds(
  winX,
  winY,
  winW,
  winH,
  mascotInset,
  displays,
  edgeTuck = DEFAULT_EDGE_TUCK
) {
  if (!Array.isArray(displays) || displays.length === 0) {
    return { x: Math.round(winX), y: Math.round(winY) };
  }

  const inset = mascotInset || { left: 0, right: 0, top: 0, bottom: 0 };
  const petW = Math.max(1, winW - inset.left - inset.right);
  const petH = Math.max(1, winH - inset.top - inset.bottom);
  const petCx = winX + inset.left + petW / 2;
  const petCy = winY + inset.top + petH / 2;

  const target = selectTargetDisplay(petCx, petCy, displays);
  if (!target) {
    return { x: Math.round(winX), y: Math.round(winY) };
  }

  const minX = target.x - inset.left - edgeTuck;
  const maxX = target.x + target.width - (winW - inset.right) + edgeTuck;
  const minY = target.y - inset.top - edgeTuck;
  const maxY = target.y + target.height - (winH - inset.bottom) + edgeTuck;

  const clampedX = minX <= maxX ? Math.min(Math.max(winX, minX), maxX) : (minX + maxX) / 2;
  const clampedY = minY <= maxY ? Math.min(Math.max(winY, minY), maxY) : (minY + maxY) / 2;

  return {
    x: Math.round(clampedX),
    y: Math.round(clampedY)
  };
}

module.exports = {
  DEFAULT_EDGE_TUCK,
  selectTargetDisplay,
  clampWindowToMascotBounds
};
