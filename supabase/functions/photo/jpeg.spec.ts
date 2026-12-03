// node --test supabase/functions/photo/jpeg.spec.ts (Node 22+, types retirés à la volée)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sanitizeJpeg } from './jpeg.ts';

const fixture = (name: string) => new Uint8Array(readFileSync(new URL(`./fixtures/${name}`, import.meta.url)));
const has = (b: Uint8Array, text: string) => Buffer.from(b).includes(Buffer.from(text, 'latin1'));

test('une photo avec position GPS et commentaire ressort sans EXIF ni commentaire', () => {
  const src = fixture('gps.jpg');
  assert.ok(has(src, 'Exif') && has(src, 'iPhone 15 Pro') && has(src, 'secret comment'));
  const r = sanitizeJpeg(src);
  assert.ok(r.ok);
  assert.equal(r.width, 96);
  assert.equal(r.height, 120);
  assert.ok(!has(r.bytes, 'Exif') && !has(r.bytes, 'iPhone') && !has(r.bytes, 'secret comment'));
  assert.deepEqual(r.removed.sort(), ['comment', 'exif']);
  assert.deepEqual([...r.bytes.subarray(0, 2)], [0xff, 0xd8]);
  assert.deepEqual([...r.bytes.subarray(-2)], [0xff, 0xd9]);
});

test('un JPEG progressif passe', () => {
  const r = sanitizeJpeg(fixture('progressive.jpg'));
  assert.ok(r.ok);
});

test('un fichier caché collé derrière l’image est retiré', () => {
  const src = fixture('progressive.jpg');
  const poly = Buffer.concat([src, Buffer.from('<html><script>alert(1)</script></html>PK\u0003\u0004')]);
  const r = sanitizeJpeg(new Uint8Array(poly));
  assert.ok(r.ok);
  assert.ok(!has(r.bytes, '<html>') && !has(r.bytes, 'PK'));
  assert.ok(r.removed.some((x) => x.startsWith('trailing:')));
});

test('une page HTML, un SVG ou un PNG déguisés en .jpg sont refusés', () => {
  for (const body of ['<html><body><script>alert(1)</script></body></html>', '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>']) {
    assert.deepEqual(sanitizeJpeg(new Uint8Array(Buffer.from(body))), { ok: false, code: 'not_jpeg' });
  }
  assert.deepEqual(sanitizeJpeg(fixture('image.png')), { ok: false, code: 'not_jpeg' });
});

test('un JPEG tronqué ou bricolé est refusé', () => {
  const src = fixture('gps.jpg');
  assert.equal(sanitizeJpeg(src.subarray(0, Math.floor(src.length / 2))).ok, false);
  assert.equal(sanitizeJpeg(new Uint8Array([0xff, 0xd8, 0xff, 0xd9])).ok, false);
  assert.equal(sanitizeJpeg(new Uint8Array([0xff, 0xd8, 0x00, 0x00, 0x00])).ok, false);
});

test('dimensions absurdes refusées', () => {
  const src = Buffer.from(fixture('progressive.jpg'));
  // Réécrit la hauteur et la largeur du segment SOF en 9000 × 9000.
  for (let i = 2; i < src.length - 9; i++) {
    if (src[i] === 0xff && (src[i + 1] === 0xc0 || src[i + 1] === 0xc2)) { src.writeUInt16BE(9000, i + 5); src.writeUInt16BE(9000, i + 7); break; }
  }
  assert.deepEqual(sanitizeJpeg(new Uint8Array(src)), { ok: false, code: 'bad_dimensions' });
});

test('trop lourd refusé', () => {
  assert.deepEqual(sanitizeJpeg(new Uint8Array(5 * 1024 * 1024 + 1)), { ok: false, code: 'too_large' });
});
