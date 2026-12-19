import assert from 'node:assert/strict';
import { test } from 'node:test';
import { build } from 'esbuild';
const bundled = await build({ entryPoints: ['src/utils/zipBuilder.ts'], bundle: true, write: false, platform: 'node', format: 'esm' });
const { buildZip, crc32 } = await import(`data:text/javascript;base64,${Buffer.from(bundled.outputFiles[0].text).toString('base64')}`);
const encoder = new TextEncoder();

test('CRC32 matches independent standard vectors and unsigned representation', () => {
  assert.equal(crc32(encoder.encode('123456789')), 0xCBF43926);
  assert.equal(crc32(new Uint8Array()), 0);
  assert.equal(crc32(encoder.encode('hello')), 0x3610A686);
});

test('PKZIP STORE headers, central directory and UTF-8 Chinese filenames preserve multi-file payloads', async () => {
  const files = [
    { name: '初三数学班-林子轩-2026-12-11.png', data: new Uint8Array([137, 80, 78, 71, 0, 255]) },
    { name: '初三数学班-李小雨-2026-12-11.png', data: encoder.encode('第二份图片数据：你好 🌱') },
    { name: 'empty.txt', data: new Uint8Array() },
  ];
  const blob = buildZip(files, new Date(2026, 11, 11, 13, 14, 16));
  assert.equal(blob.type, 'application/zip');
  const bytes = new Uint8Array(await blob.arrayBuffer()), view = new DataView(bytes.buffer);
  const end = bytes.length - 22;
  assert.equal(view.getUint32(end, true), 0x06054B50);
  assert.equal(view.getUint16(end + 8, true), 3);
  assert.equal(view.getUint16(end + 10, true), 3);
  let central = view.getUint32(end + 16, true), offset = 0;
  assert.equal(central + view.getUint32(end + 12, true), end);
  for (const file of files) {
    assert.equal(view.getUint32(offset, true), 0x04034B50);
    assert.equal(view.getUint16(offset + 6, true), 0x0800);
    assert.equal(view.getUint16(offset + 8, true), 0);
    assert.equal(view.getUint32(offset + 14, true), crc32(file.data));
    assert.equal(view.getUint32(offset + 18, true), file.data.length);
    assert.equal(view.getUint32(offset + 22, true), file.data.length);
    const nameLength = view.getUint16(offset + 26, true);
    assert.equal(nameLength, encoder.encode(file.name).length);
    assert.equal(new TextDecoder('utf-8', { fatal: true }).decode(bytes.slice(offset + 30, offset + 30 + nameLength)), file.name);
    assert.deepEqual(bytes.slice(offset + 30 + nameLength, offset + 30 + nameLength + file.data.length), file.data);
    assert.equal(view.getUint32(central, true), 0x02014B50);
    assert.equal(view.getUint16(central + 8, true), 0x0800);
    assert.equal(view.getUint16(central + 10, true), 0);
    assert.equal(view.getUint32(central + 16, true), crc32(file.data));
    assert.equal(view.getUint32(central + 42, true), offset);
    assert.deepEqual(bytes.slice(central + 46, central + 46 + nameLength), encoder.encode(file.name));
    offset += 30 + nameLength + file.data.length;
    central += 46 + nameLength;
  }
  assert.equal(central, end);
  assert.equal(offset, view.getUint32(end + 16, true));
});

test('empty archive is valid and data subarray boundaries are respected', async () => {
  assert.equal((await buildZip([]).arrayBuffer()).byteLength, 22);
  const data = new Uint8Array([99, 1, 2, 88]).subarray(1, 3);
  const bytes = new Uint8Array(await buildZip([{ name: 'a', data }]).arrayBuffer());
  assert.deepEqual([...bytes.slice(31, 33)], [1, 2]);
});

test('ZIP rejects unsafe, duplicate or overflowing filenames rather than silently corrupting archives', () => {
  for (const name of ['', '../bad', '/absolute', 'back\\slash', 'zero\0name', '中'.repeat(22000)]) {
    assert.throws(() => buildZip([{ name, data: new Uint8Array() }]));
  }
  assert.throws(() => buildZip([{ name: 'a', data: new Uint8Array() }, { name: 'a', data: new Uint8Array() }]));
});
