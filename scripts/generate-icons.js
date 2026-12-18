const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { PALETTE } = require('../src/renderer/pet/palette');
const { HEAD_START, HEAD_CURVES, TORSO_BOUNDS, VISOR_BASE } = require('../src/renderer/pet/sprites');

function parseColor(hex) {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
    255
  ];
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerpColor(a, b, t) {
  const k = clamp(t, 0, 1);
  return [
    a[0] + (b[0] - a[0]) * k,
    a[1] + (b[1] - a[1]) * k,
    a[2] + (b[2] - a[2]) * k,
    a[3] + (b[3] - a[3]) * k
  ];
}

function alphaOver(dst, src, cov) {
  const a = (src[3] / 255) * clamp(cov, 0, 1);
  if (a <= 0) return dst;
  const da = dst[3] / 255;
  const outA = a + da * (1 - a);
  if (outA <= 0) return [0, 0, 0, 0];
  return [
    (src[0] * a + dst[0] * da * (1 - a)) / outA,
    (src[1] * a + dst[1] * da * (1 - a)) / outA,
    (src[2] * a + dst[2] * da * (1 - a)) / outA,
    outA * 255
  ];
}

function sampleCubic(p0, c1, c2, p1, steps = 16) {
  const pts = [];
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    const x =
      u * u * u * p0[0] +
      3 * u * u * t * c1[0] +
      3 * u * t * t * c2[0] +
      t * t * t * p1[0];
    const y =
      u * u * u * p0[1] +
      3 * u * u * t * c1[1] +
      3 * u * t * t * c2[1] +
      t * t * t * p1[1];
    pts.push([x, y]);
  }
  return pts;
}

function sampleQuad(p0, cp, p1, steps = 12) {
  const pts = [];
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    pts.push([
      u * u * p0[0] + 2 * u * t * cp[0] + t * t * p1[0],
      u * u * p0[1] + 2 * u * t * cp[1] + t * t * p1[1]
    ]);
  }
  return pts;
}

function buildHeadPoly() {
  const pts = [[HEAD_START[0], HEAD_START[1]]];
  let cur = HEAD_START;
  for (const c of HEAD_CURVES) {
    const end = [c[4], c[5]];
    pts.push(...sampleCubic(cur, [c[0], c[1]], [c[2], c[3]], end, 14));
    cur = end;
  }
  return pts;
}

function buildTorsoPoly() {
  const t = TORSO_BOUNDS;
  const cx = t.x + t.w / 2;
  const right = t.x + t.w;
  const bottom = t.y + t.h;
  const pts = [[t.x + 6.5, t.y + 3.0]];
  pts.push(...sampleQuad([t.x + 6.5, t.y + 3.0], [cx, t.y - 0.8], [right - 6.0, t.y + 3.0]));
  pts.push(...sampleCubic([right - 6.0, t.y + 3.0], [right + 1.8, t.y + 9.5], [right + 1.5, bottom - 8.5], [right - 4.8, bottom - 2.6]));
  pts.push(...sampleCubic([right - 4.8, bottom - 2.6], [right - 10.5, bottom + 1.4], [cx + 2.2, bottom + 1.0], [cx - 3.6, bottom - 0.8]));
  pts.push(...sampleQuad([cx - 3.6, bottom - 0.8], [t.x + 10.5, bottom - 2.4], [t.x + 3.8, bottom - 2.0]));
  pts.push(...sampleCubic([t.x + 3.8, bottom - 2.0], [t.x - 1.2, bottom - 7.5], [t.x - 0.8, t.y + 9.5], [t.x + 6.5, t.y + 3.0]));
  return pts;
}

function buildTransformedArmPoly(sx, sy, angle, side) {
  const dir = side === 'left' ? -1 : 1;
  const L = 22.8 * 1.08;
  const bow = 8.4 * (side === 'left' ? 1.04 : 1.02);
  const raw = [[dir * -2.6, 1.4]];
  raw.push(...sampleQuad([dir * -2.6, 1.4], [dir * 0.4, -2.0], [dir * 3.4, 1.2]));
  raw.push(...sampleCubic([dir * 3.4, 1.2], [dir * bow * 0.82, L * 0.24], [dir * bow * 1.18, L * 0.62], [dir * bow * 0.62, L * 0.90]));
  raw.push(...sampleCubic([dir * bow * 0.62, L * 0.90], [dir * bow * 0.28, L * 1.05], [dir * -bow * 0.34, L * 1.03], [dir * -bow * 0.46, L * 0.80]));
  raw.push(...sampleCubic([dir * -bow * 0.46, L * 0.80], [dir * -bow * 0.38, L * 0.62], [dir * -bow * 0.42, L * 0.30], [dir * -2.6, 1.4]));
  const ca = Math.cos(angle);
  const sa = Math.sin(angle);
  return raw.map(([px, py]) => [sx + px * ca - py * sa, sy + px * sa + py * ca]);
}

function buildLegPoly(hx, hy, side) {
  const dir = side === 'left' ? -1 : 1;
  const raw = [];
  if (dir < 0) {
    raw.push([-6.8, -2.6], [5.6, -2.2]);
    raw.push(...sampleCubic([5.6, -2.2], [7.4, 3.2], [7.6, 9.2], [4.4, 12.2]));
    raw.push(...sampleQuad([4.4, 12.2], [0.2, 13.2], [-4.4, 12.1]));
    raw.push(...sampleCubic([-4.4, 12.1], [-7.2, 9.6], [-7.6, 3.2], [-6.8, -2.6]));
  } else {
    raw.push([-5.8, -2.4], [6.6, -2.6]);
    raw.push(...sampleCubic([6.6, -2.6], [7.6, 3.2], [7.2, 9.6], [4.4, 12.1]));
    raw.push(...sampleQuad([4.4, 12.1], [-0.2, 13.2], [-4.6, 12.2]));
    raw.push(...sampleCubic([-4.6, 12.2], [-7.6, 9.2], [-7.4, 3.2], [-5.8, -2.4]));
  }
  return raw.map(([px, py]) => [hx + px, hy + py]);
}

function distToSeg(px, py, ax, ay, bx, by) {
  const vx = bx - ax;
  const vy = by - ay;
  const lenSq = vx * vx + vy * vy;
  const t = lenSq > 0 ? clamp(((px - ax) * vx + (py - ay) * vy) / lenSq, 0, 1) : 0;
  return Math.hypot(px - (ax + vx * t), py - (ay + vy * t));
}

function polySignedDist(px, py, poly) {
  let inside = false;
  let minD2 = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0];
    const yi = poly[i][1];
    const xj = poly[j][0];
    const yj = poly[j][1];
    if (((yi > py) !== (yj > py)) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
    const d = distToSeg(px, py, xi, yi, xj, yj);
    if (d * d < minD2) minD2 = d * d;
  }
  return (inside ? -1 : 1) * Math.sqrt(minD2);
}

function roundedRectSignedDist(px, py, x, y, w, h, r) {
  const cx = x + w / 2;
  const cy = y + h / 2;
  const qx = Math.abs(px - cx) - (w / 2 - r);
  const qy = Math.abs(py - cy) - (h / 2 - r);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const stride = width * 4;
  const raw = Buffer.alloc(height * (stride + 1));
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const compressed = zlib.deflateSync(raw);
  return Buffer.concat([sig, makeChunk('IHDR', ihdr), makeChunk('IDAT', compressed), makeChunk('IEND', Buffer.alloc(0))]);
}

function renderSpritePngBuffer(size) {
  const rgba = Buffer.alloc(size * size * 4, 0);
  const headPoly = buildHeadPoly();
  const torsoPoly = buildTorsoPoly();
  const leftArmPoly = buildTransformedArmPoly(27.6, 85.2, 0.24, 'left');
  const rightArmPoly = buildTransformedArmPoly(78.6, 85.2, -0.18, 'right');
  const leftLegPoly = buildLegPoly(39.5, 109.2, 'left');
  const rightLegPoly = buildLegPoly(63.4, 109.5, 'right');

  const vx = VISOR_BASE.cx - VISOR_BASE.w / 2;
  const vy = VISOR_BASE.cy - VISOR_BASE.h / 2;

  const colOutline = parseColor(PALETTE.outline);
  const colHeadEdge = [58, 96, 212, 255];
  const colRim = parseColor(PALETTE.cloudRimBright);
  const colHeadTop = parseColor(PALETTE.cloudTopLight);
  const colHeadMid = parseColor(PALETTE.cloudMid);
  const colHeadDark = parseColor(PALETTE.cloudDeepShadow);
  const colTorsoLight = parseColor(PALETTE.torsoTopLight);
  const colTorsoMid = parseColor(PALETTE.torsoMid);
  const colTorsoDark = parseColor(PALETTE.torsoEdgeShadow);
  const colLegToe = parseColor(PALETTE.legToeHighlight);
  const colVisorTop = parseColor(PALETTE.visorTop);
  const colVisorBot = parseColor(PALETTE.visorBottom);
  const colBezel = parseColor(PALETTE.visorBezel);
  const colCyan = parseColor(PALETTE.eyeCyan);
  const colCyanCore = parseColor(PALETTE.eyeCyanCore);
  const colChest = parseColor(PALETTE.chestGlyph);

  // Map 105x126 body area cleanly centered in [size x size] icon
  const refW = 108;
  const refH = 128;
  const scale = (size * 0.88) / Math.max(refW, refH);
  const ox = (size - 105 * scale) / 2;
  const oy = (size - 124 * scale) / 2;
  const aa = Math.max(0.85, 1.0 / scale);

  const eyeSegs = [
    [40.5, 45.4, 48.8, 52.4],
    [48.8, 52.4, 40.5, 59.4],
    [65.0, 57.8, 72.0, 58.3],
    [72.0, 58.3, 77.6, 56.6]
  ];
  const chestSegs = [
    [49.2, 91.6, 54.4, 95.4],
    [54.4, 95.4, 49.2, 99.2],
    [61.2, 95.8, 67.8, 95.8]
  ];

  for (let py = 0; py < size; py++) {
    const ry = (py + 0.5 - oy) / scale;
    for (let px = 0; px < size; px++) {
      const rx = (px + 0.5 - ox) / scale;
      let col = [0, 0, 0, 0];

      // 1) Far left arm (behind torso wall)
      const dLeftArm = polySignedDist(rx, ry, leftArmPoly);
      if (dLeftArm < aa + 1.5) {
        const armOut = clamp((1.5 - dLeftArm) / aa + 0.5, 0, 1);
        col = alphaOver(col, colOutline, armOut);
        if (dLeftArm < aa) {
          const armFill = clamp(-dLeftArm / aa + 0.5, 0, 1);
          const armShade = lerpColor(colTorsoLight, colTorsoDark, clamp((ry - 86) / 28, 0, 0.85));
          col = alphaOver(col, armShade, armFill);
        }
      }

      // 2) Lob-like legs first so torso + curved hip crease separate clearly above thighs
      const dLeg = Math.min(polySignedDist(rx, ry, leftLegPoly), polySignedDist(rx, ry, rightLegPoly));
      if (dLeg < aa + 1.5) {
        const legOut = clamp((1.5 - dLeg) / aa + 0.5, 0, 1);
        col = alphaOver(col, colOutline, legOut);
        if (dLeg < aa) {
          const legFill = clamp(-dLeg / aa + 0.5, 0, 1);
          let legShade = lerpColor(colTorsoDark, colLegToe, clamp((ry - 108) / 11, 0, 1));
          if (ry < 112) {
            legShade = lerpColor(colOutline, legShade, clamp((ry - 107) / 5, 0, 1));
          }
          col = alphaOver(col, legShade, legFill);
        }
      }

      // 3) Torso belly layered over top of thighs with curved hip outline crease
      const dTorso = polySignedDist(rx, ry, torsoPoly);
      if (dTorso < aa + 1.5) {
        const outCov = clamp((1.5 - dTorso) / aa + 0.5, 0, 1);
        col = alphaOver(col, colOutline, outCov);
        if (dTorso < aa) {
          const fillCov = clamp(-dTorso / aa + 0.5, 0, 1);
          let bodyShade = lerpColor(colTorsoLight, colTorsoMid, clamp(Math.hypot(rx - 55, ry - 94) / 23, 0, 1));
          const sideT = clamp((Math.abs(rx - 53.5) - 10) / 14, 0, 1);
          bodyShade = lerpColor(bodyShade, colTorsoDark, sideT * 0.48);
          if (ry < 88) {
            bodyShade = lerpColor(colOutline, bodyShade, clamp((ry - 81) / 7, 0, 1));
          }
          col = alphaOver(col, bodyShade, fillCov);
        }
      }

      // 4) Foreground right arm with curved chest seam
      const dRightArm = polySignedDist(rx, ry, rightArmPoly);
      if (dRightArm < aa + 1.5) {
        const armOut = clamp((1.5 - dRightArm) / aa + 0.5, 0, 1);
        col = alphaOver(col, colOutline, armOut);
        if (dRightArm < aa) {
          const armFill = clamp(-dRightArm / aa + 0.5, 0, 1);
          const armShade = lerpColor(colTorsoLight, colTorsoDark, clamp((ry - 86) / 28, 0, 0.85));
          col = alphaOver(col, armShade, armFill);
        }
      }

      // Chest "> -" emblem on torso
      if (dTorso < 0) {
        let minChest = Infinity;
        for (const s of chestSegs) minChest = Math.min(minChest, distToSeg(rx, ry, s[0], s[1], s[2], s[3]));
        if (minChest < 1.15 + aa) {
          col = alphaOver(col, colChest, clamp((1.15 - minChest) / aa + 0.5, 0, 1));
        }
      }

      // 3) Cloud head (soft sky-blue upper rim outline tapering into deeper cheek/chin ink)
      const dHead = polySignedDist(rx, ry, headPoly);
      if (dHead < aa + 1.45) {
        const headOut = clamp((1.45 - dHead) / aa + 0.5, 0, 1);
        const outlineT = clamp((ry - 12) / 56, 0, 1);
        const edgeCol = lerpColor(colHeadEdge, colOutline, outlineT);
        col = alphaOver(col, edgeCol, headOut);
        if (dHead < aa) {
          const headFill = clamp(-dHead / aa + 0.5, 0, 1);
          const rad = clamp(Math.hypot(rx - 48, ry - 28) / 58, 0, 1);
          let hShade = lerpColor(colHeadTop, colHeadMid, clamp(rad * 1.4, 0, 1));
          if (rad > 0.65) hShade = lerpColor(hShade, colHeadDark, (rad - 0.65) / 0.35);
          const crestFade = clamp(1 - (ry - 8) / 16, 0, 1) * clamp(1 + dHead / 4.2, 0, 1);
          if (crestFade > 0) hShade = lerpColor(hShade, colRim, crestFade);
          col = alphaOver(col, hShade, headFill);
        }
      }

      // 4) Visor squircle + cyan ">_" eyes
      const dVisor = roundedRectSignedDist(rx, ry, vx, vy, VISOR_BASE.w, VISOR_BASE.h, VISOR_BASE.r);
      if (dVisor < aa + 1.55) {
        const vOut = clamp((1.55 - dVisor) / aa + 0.5, 0, 1);
        col = alphaOver(col, colBezel, vOut);
        if (dVisor < aa) {
          const vFill = clamp(-dVisor / aa + 0.5, 0, 1);
          const vShade = lerpColor(colVisorTop, colVisorBot, clamp((ry - vy) / VISOR_BASE.h, 0, 1));
          col = alphaOver(col, vShade, vFill);

          let minEye = Infinity;
          for (const s of eyeSegs) minEye = Math.min(minEye, distToSeg(rx, ry, s[0], s[1], s[2], s[3]));
          if (minEye < 2.2 + aa) {
            col = alphaOver(col, colCyan, clamp((2.1 - minEye) / aa + 0.5, 0, 1));
          }
          if (minEye < 1.1 + aa) {
            col = alphaOver(col, colCyanCore, clamp((1.0 - minEye) / aa + 0.5, 0, 1));
          }
        }
      }

      const idx = (py * size + px) * 4;
      rgba[idx] = clamp(Math.round(col[0]), 0, 255);
      rgba[idx + 1] = clamp(Math.round(col[1]), 0, 255);
      rgba[idx + 2] = clamp(Math.round(col[2]), 0, 255);
      rgba[idx + 3] = clamp(Math.round(col[3]), 0, 255);
    }
  }

  return encodePng(size, size, rgba);
}

function renderSpritePng(outPath, size) {
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, renderSpritePngBuffer(size));
}

function encodeIco(sizes) {
  const pngs = sizes.map((size) => ({ size, buf: renderSpritePngBuffer(size) }));
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(pngs.length, 4);

  let offset = 6 + pngs.length * 16;
  const entries = pngs.map(({ size, buf }) => {
    const entry = Buffer.alloc(16);
    entry[0] = size >= 256 ? 0 : size;
    entry[1] = size >= 256 ? 0 : size;
    entry[2] = 0;
    entry[3] = 0;
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(buf.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += buf.length;
    return entry;
  });

  return Buffer.concat([header, ...entries, ...pngs.map((p) => p.buf)]);
}

if (require.main === module) {
  const rootDir = path.resolve(__dirname, '..');
  renderSpritePng(path.join(rootDir, 'assets', 'icon.png'), 256);
  renderSpritePng(path.join(rootDir, 'assets', 'tray.png'), 32);
  fs.writeFileSync(path.join(rootDir, 'assets', 'icon.ico'), encodeIco([16, 32, 48, 64, 256]));
  console.log('Generated assets/icon.png, assets/tray.png, and assets/icon.ico');
}

module.exports = { renderSpritePng, renderSpritePngBuffer, encodePng, encodeIco };
