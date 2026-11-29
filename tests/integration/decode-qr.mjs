import { PNG } from 'pngjs';
import jsQR from 'jsqr';
import assert from 'node:assert/strict';

export function decodeQr(base64) {
  const png = PNG.sync.read(Buffer.from(base64, 'base64'));
  const qr = jsQR(Uint8ClampedArray.from(png.data), png.width, png.height);
  assert.ok(qr, 'QR image must be independently decodable');
  return qr.data;
}
