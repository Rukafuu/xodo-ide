const zlib = require('zlib');
const fs   = require('fs');

function crc32(buf) {
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++)
      crc = (crc & 1) ? (0xEDB88320 ^ (crc >>> 1)) : (crc >>> 1);
  }
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

function chunk(type, data) {
  const t = Buffer.from(type, 'ascii');
  const l = Buffer.alloc(4); l.writeUInt32BE(data.length);
  const c = Buffer.alloc(4); c.writeUInt32BE(crc32(Buffer.concat([t, data])));
  return Buffer.concat([l, t, data, c]);
}

function makePNG(W, H, R, G, B) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc(H * (1 + W * 3));
  for (let y = 0; y < H; y++) {
    raw[y * (1 + W * 3)] = 0;
    for (let x = 0; x < W; x++) {
      const i = y * (1 + W * 3) + 1 + x * 3;
      raw[i] = R; raw[i+1] = G; raw[i+2] = B;
    }
  }
  return Buffer.concat([
    Buffer.from([137,80,78,71,13,10,26,10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ICO moderno: container ICO com PNG embutido (suportado desde Vista)
function makeICO(pngBuf) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(1, 4);
  const entry = Buffer.alloc(16);
  entry[0] = 0; entry[1] = 0; entry[2] = 0; entry[3] = 0;
  entry.writeUInt16LE(1,  4);
  entry.writeUInt16LE(32, 6);
  entry.writeUInt32LE(pngBuf.length, 8);
  entry.writeUInt32LE(6 + 16, 12);
  return Buffer.concat([header, entry, pngBuf]);
}

fs.mkdirSync('src-tauri/icons', { recursive: true });

const R = 0xFF, G = 0x6B, B = 0x9D;

const png32  = makePNG(32,  32,  R, G, B);
const png128 = makePNG(128, 128, R, G, B);
const png256 = makePNG(256, 256, R, G, B);

fs.writeFileSync('src-tauri/icons/32x32.png',      png32);
fs.writeFileSync('src-tauri/icons/128x128.png',    png128);
fs.writeFileSync('src-tauri/icons/128x128@2x.png', png256);
fs.writeFileSync('src-tauri/icons/icon.icns',      png256);
fs.writeFileSync('src-tauri/icons/icon.ico',       makeICO(png256));
fs.writeFileSync('src-tauri/icons/source.png',     png256);

console.log('✓ Todos os ícones gerados em src-tauri/icons/');
