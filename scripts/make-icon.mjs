/**
 * Generator ikony aplikacji.
 *
 * Rysuje znak PARADOX: jedna linia czasu, ktora rozdziela sie na dwie —
 * przebieg rzeczywisty i alternatywny. Zapisuje PNG (dla macOS i Linuksa)
 * oraz ICO z zagniezdzonymi obrazami PNG (dla Windows).
 *
 * Bez zadnych zaleznosci zewnetrznych — wlasny koder PNG na module zlib.
 */

import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const outDir = path.join(root, 'assets');
mkdirSync(outDir, { recursive: true });

const BG = [0x12, 0x12, 0x14];
const LINE = [0x9a, 0x9b, 0x98];
const ACCENT = [0xc4, 0x55, 0x2d];

/** Rysuje obraz RGBA o zadanym boku. */
function draw(size) {
  const px = new Uint8Array(size * size * 4);
  const set = (x, y, rgb, alpha = 1) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    const i = (y * size + x) * 4;
    const a = Math.max(0, Math.min(1, alpha));
    px[i] = Math.round(px[i] * (1 - a) + rgb[0] * a);
    px[i + 1] = Math.round(px[i + 1] * (1 - a) + rgb[1] * a);
    px[i + 2] = Math.round(px[i + 2] * (1 - a) + rgb[2] * a);
    px[i + 3] = 255;
  };

  // Tlo
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) set(x, y, BG);

  const s = size / 256;
  const thick = Math.max(1.2, 9 * s);

  /** Odcinek z wygladzeniem krawedzi. */
  const line = (x0, y0, x1, y1, rgb, w) => {
    const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 3);
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const cx = x0 + (x1 - x0) * t;
      const cy = y0 + (y1 - y0) * t;
      const r = w / 2;
      for (let dy = -Math.ceil(r) - 1; dy <= Math.ceil(r) + 1; dy++) {
        for (let dx = -Math.ceil(r) - 1; dx <= Math.ceil(r) + 1; dx++) {
          const d = Math.hypot(dx, dy);
          if (d <= r + 0.7) set(Math.round(cx) + dx, Math.round(cy) + dy, rgb, Math.min(1, r + 0.7 - d));
        }
      }
    }
  };

  /** Krzywa Beziera drugiego stopnia. */
  const curve = (p0, p1, p2, rgb, w) => {
    const steps = Math.ceil(120 * s);
    let prev = p0;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const u = 1 - t;
      const x = u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0];
      const y = u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1];
      line(prev[0], prev[1], x, y, rgb, w);
      prev = [x, y];
    }
  };

  const mid = size / 2;
  const left = 38 * s;
  const fork = 112 * s;
  const right = size - 34 * s;

  // Wspolna przeszlosc
  line(left, mid, fork, mid, LINE, thick);
  // Galaz pozostajaca na kursie
  curve([fork, mid], [fork + 55 * s, mid], [right, mid + 56 * s], LINE, thick);
  // Galaz alternatywna
  curve([fork, mid], [fork + 55 * s, mid], [right, mid - 56 * s], ACCENT, thick);

  // Punkt rozgalezienia
  const r = 13 * s;
  for (let dy = -Math.ceil(r) - 1; dy <= Math.ceil(r) + 1; dy++) {
    for (let dx = -Math.ceil(r) - 1; dx <= Math.ceil(r) + 1; dx++) {
      const d = Math.hypot(dx, dy);
      if (d <= r + 0.7) set(Math.round(fork) + dx, Math.round(mid) + dy, [0xe7, 0xe7, 0xe5], Math.min(1, r + 0.7 - d));
    }
  }

  return px;
}

function crc32(buf) {
  let c;
  const table = crc32.table ?? (crc32.table = (() => {
    const t = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
      c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c;
    }
    return t;
  })());
  let crc = -1;
  for (let i = 0; i < buf.length; i++) crc = (crc >>> 8) ^ table[(crc ^ buf[i]) & 0xff];
  return (crc ^ -1) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function encodePng(size, rgba) {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0; // filtr: brak
    rgba.subarray(y * size * 4, (y + 1) * size * 4).forEach((v, i) => {
      raw[y * (size * 4 + 1) + 1 + i] = v;
    });
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // glebia bitowa
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** ICO z zagniezdzonymi obrazami PNG (obslugiwane od Windows Vista). */
function encodeIco(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2); // typ: ikona
  header.writeUInt16LE(images.length, 4);

  const entries = [];
  let offset = 6 + images.length * 16;
  for (const { size, png } of images) {
    const e = Buffer.alloc(16);
    e[0] = size >= 256 ? 0 : size;
    e[1] = size >= 256 ? 0 : size;
    e[2] = 0; // paleta
    e[3] = 0;
    e.writeUInt16LE(1, 4); // plaszczyzny
    e.writeUInt16LE(32, 6); // bity na piksel
    e.writeUInt32BE(0, 8);
    e.writeUInt32LE(png.length, 8);
    e.writeUInt32LE(offset, 12);
    entries.push(e);
    offset += png.length;
  }
  return Buffer.concat([header, ...entries, ...images.map((i) => i.png)]);
}

const sizes = [16, 24, 32, 48, 64, 128, 256];
const images = sizes.map((size) => ({ size, png: encodePng(size, draw(size)) }));

writeFileSync(path.join(outDir, 'icon.ico'), encodeIco(images));
writeFileSync(path.join(outDir, 'icon.png'), images[images.length - 1].png);

console.log(`Ikona zapisana: assets/icon.ico (${sizes.join(', ')} px) oraz assets/icon.png (256 px).`);
