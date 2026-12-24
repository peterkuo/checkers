// Original Checkers icon artwork (2x2 checkerboard + crowned checker disc).
import { deflateSync, crc32 } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

function number(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
}
function chunk(type, data) {
  const input = Buffer.concat([Buffer.from(type), data]);
  return Buffer.concat([number(data.length), input, number(crc32(input))]);
}

mkdirSync('icons', { recursive: true });
for (const n of [180, 192, 512]) {
  const data = Buffer.alloc((n * 3 + 1) * n);
  const cx1 = n * 0.28, cy1 = n * 0.72, r1 = n * 0.17; // dark piece on bottom-left dark square
  const cx2 = n * 0.72, cy2 = n * 0.28, r2 = n * 0.17; // ivory piece on top-right dark square
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const qx = x < n / 2 ? 0 : 1;
      const qy = y < n / 2 ? 0 : 1;
      // Dark squares at (0,1) and (1,0)
      let rgb = ((qx + qy) % 2 === 1) ? 0x38574a : 0xf4f1e8;

      const d1 = Math.hypot(x + 0.5 - cx1, y + 0.5 - cy1);
      if (d1 < r1) {
        rgb = d1 > r1 * 0.78 ? 0x1d1b18 : (d1 > r1 * 0.62 ? 0x35322d : 0x24221e);
        if (d1 < r1 * 0.36) rgb = 0xd9a84e; // gold crown ring
        if (d1 < r1 * 0.20) rgb = 0x24221e;
      }

      const d2 = Math.hypot(x + 0.5 - cx2, y + 0.5 - cy2);
      if (d2 < r2) {
        rgb = d2 > r2 * 0.78 ? 0xc2b7a0 : (d2 > r2 * 0.62 ? 0xfaf7ef : 0xede6d5);
        if (d2 < r2 * 0.36) rgb = 0x9c6f26; // crown emblem
        if (d2 < r2 * 0.20) rgb = 0xede6d5;
      }

      data.writeUIntBE(rgb, y * (n * 3 + 1) + 1 + x * 3, 3);
    }
  }
  const png = Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', Buffer.concat([number(n), number(n), Buffer.from([8, 2, 0, 0, 0])])),
    chunk('IDAT', deflateSync(data)),
    chunk('IEND', Buffer.alloc(0))
  ]);
  writeFileSync('icons/app-' + n + '.png', png);
}
