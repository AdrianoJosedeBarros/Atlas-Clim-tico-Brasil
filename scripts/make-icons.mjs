// Gera os ícones PNG do PWA (sem dependências): sol, pingos e colinas.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const OUT = path.resolve(import.meta.dirname, '..', 'public', 'icons');

// ---------- PNG encoder (RGBA 8 bits, filtro 0) ----------
const crcTable = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};
function encodePng(width, height, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const mix = (a, b, t) => a + (b - a) * t;
const clamp = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

function pixel(u, v, { maskable = false } = {}) {
  const t = clamp((u + v) / 2);
  let r = mix(0x0f, 0x0f, t), g = mix(0x7f, 0x9d, t), b = mix(0xb5, 0x76, t);
  const S = maskable ? 0.8 : 1;
  const cu = 0.5 + (u - 0.5) / S;
  const cv = 0.5 + (v - 0.5) / S;
  // sol
  const sd = Math.hypot(cu - 0.70, cv - 0.28);
  const sunR = 0.17;
  if (sd < sunR) {
    const k = clamp((sunR - sd) / 0.012);
    r = mix(r, 0xf7, k); g = mix(g, 0xb4, k); b = mix(b, 0x1e, k);
  }
  // colina de trás
  const h1 = 0.66 - 0.16 * Math.exp(-(((cu - 0.30) / 0.30) ** 2)) - 0.05 * Math.exp(-(((cu - 0.85) / 0.25) ** 2));
  if (cv > h1) {
    const k = clamp((cv - h1) / 0.012);
    r = mix(r, 0x0b, k); g = mix(g, 0x6e, k); b = mix(b, 0x52, k);
  }
  // colina da frente
  const h2 = 0.78 - 0.14 * Math.exp(-(((cu - 0.65) / 0.32) ** 2)) - 0.04 * Math.exp(-(((cu - 0.08) / 0.2) ** 2));
  if (cv > h2) {
    const k = clamp((cv - h2) / 0.012);
    r = mix(r, 0x10, k); g = mix(g, 0x9d, k); b = mix(b, 0x76, k);
  }
  // pingos de chuva
  for (const [dx, dy, dr] of [[0.52, 0.50, 0.040], [0.66, 0.58, 0.048], [0.78, 0.50, 0.036]]) {
    const dd = Math.hypot(cu - dx, cv - dy);
    if (dd < dr) {
      const k = clamp((dr - dd) / 0.010);
      r = mix(r, 0xff, k); g = mix(g, 0xff, k); b = mix(b, 0xff, k);
    }
  }
  return [r, g, b, 255];
}

function render(size, opts = {}) {
  const buf = Buffer.alloc(size * size * 4);
  const ss = 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const p = pixel((x + (sx + 0.5) / ss) / size, (y + (sy + 0.5) / ss) / size, opts);
          r += p[0]; g += p[1]; b += p[2];
        }
      }
      const n = ss * ss;
      const o = (y * size + x) * 4;
      buf[o] = Math.round(r / n); buf[o + 1] = Math.round(g / n); buf[o + 2] = Math.round(b / n); buf[o + 3] = 255;
    }
  }
  return encodePng(size, size, buf);
}

fs.mkdirSync(OUT, { recursive: true });
const jobs = [
  ['icon-192.png', 192, {}],
  ['icon-512.png', 512, {}],
  ['icon-maskable-512.png', 512, { maskable: true }],
  ['apple-touch-icon.png', 180, {}],
  ['favicon-32.png', 32, {}],
];
for (const [file, size, opts] of jobs) {
  fs.writeFileSync(path.join(OUT, file), render(size, opts));
  console.log('ícone', file, `${size}px`);
}
