const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { PALETTE } = require('../src/renderer/pet/palette');
const { GRID_W, GRID_H, composeSprite } = require('../src/renderer/pet/sprites');

function hexToRgba(hex) {
  if (!hex) return [0, 0, 0, 0];
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
    255
  ];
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
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc(height * (stride + 1));
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter None
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }

  const compressed = zlib.deflateSync(raw);
  return Buffer.concat([
    sig,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0))
  ]);
}

function renderSpritePngBuffer(size) {
  const matrix = composeSprite({ state: 'idle', frame: 0, isBlinking: false });
  const rgba = Buffer.alloc(size * size * 4, 0);

  const scale = Math.max(1, Math.floor((size * 0.86) / Math.max(GRID_W, GRID_H)));
  const drawW = GRID_W * scale;
  const drawH = GRID_H * scale;
  const ox = Math.floor((size - drawW) / 2);
  const oy = Math.floor((size - drawH) / 2);

  for (let gy = 0; gy < GRID_H; gy++) {
    for (let gx = 0; gx < GRID_W; gx++) {
      const hex = PALETTE[matrix[gy][gx]];
      if (!hex) continue;
      const [r, g, b, a] = hexToRgba(hex);
      for (let sy = 0; sy < scale; sy++) {
        for (let sx = 0; sx < scale; sx++) {
          const px = ox + gx * scale + sx;
          const py = oy + gy * scale + sy;
          if (px < 0 || py < 0 || px >= size || py >= size) continue;
          const idx = (py * size + px) * 4;
          rgba[idx] = r;
          rgba[idx + 1] = g;
          rgba[idx + 2] = b;
          rgba[idx + 3] = a;
        }
      }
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
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // ICO type
  header.writeUInt16LE(pngs.length, 4);

  let offset = 6 + pngs.length * 16;
  const entries = pngs.map(({ size, buf }) => {
    const entry = Buffer.alloc(16);
    entry[0] = size >= 256 ? 0 : size;
    entry[1] = size >= 256 ? 0 : size;
    entry[2] = 0;
    entry[3] = 0;
    entry.writeUInt16LE(1, 4); // planes
    entry.writeUInt16LE(32, 6); // bpp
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
