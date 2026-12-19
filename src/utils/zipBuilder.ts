export interface ZipFile { name: string; data: Uint8Array }
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let crc = n;
  for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xEDB88320 : 0);
  crcTable[n] = crc >>> 0;
}
export function crc32(bytes: Uint8Array): number {
  let crc = 0xFFFFFFFF;
  for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 0xFF];
  return (crc ^ 0xFFFFFFFF) >>> 0;
}
/** Classic PKZIP, STORE (0), UTF-8 bit 11. No ZIP64 or compression dependencies. */
export function buildZip(files: ZipFile[], date = new Date()): Blob {
  if (files.length > 0xFFFF) throw new Error('ZIP 文件数量超出限制');
  const encoder = new TextEncoder();
  const localParts: BlobPart[] = [], centralParts: BlobPart[] = [];
  const names = new Set<string>();
  const year = Math.max(1980, Math.min(2107, date.getFullYear()));
  const dosDate = ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  const dosTime = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1);
  let offset = 0, centralSize = 0;
  for (const file of files) {
    const name = encoder.encode(file.name);
    if (!name.length || name.length > 0xFFFF || names.has(file.name) || /[\\\x00]/.test(file.name) || file.name.startsWith('/') || file.name.split('/').includes('..')) {
      throw new Error('ZIP 文件名无效或重复');
    }
    names.add(file.name);
    if (file.data.byteLength > 0xFFFFFFFF || offset + 30 + name.length + file.data.length > 0xFFFFFFFF) throw new Error('ZIP 文件过大');
    const crc = crc32(file.data);
    const local = new Uint8Array(30 + name.length), lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034B50, true); lv.setUint16(4, 20, true); lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, 0, true); lv.setUint16(10, dosTime, true); lv.setUint16(12, dosDate, true);
    lv.setUint32(14, crc, true); lv.setUint32(18, file.data.length, true); lv.setUint32(22, file.data.length, true);
    lv.setUint16(26, name.length, true); local.set(name, 30);
    const central = new Uint8Array(46 + name.length), cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014B50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true); cv.setUint16(10, 0, true); cv.setUint16(12, dosTime, true); cv.setUint16(14, dosDate, true);
    cv.setUint32(16, crc, true); cv.setUint32(20, file.data.length, true); cv.setUint32(24, file.data.length, true);
    cv.setUint16(28, name.length, true); cv.setUint32(42, offset, true); central.set(name, 46);
    localParts.push(local, new Uint8Array(file.data)); centralParts.push(central);
    offset += local.length + file.data.length; centralSize += central.length;
  }
  if (offset + centralSize > 0xFFFFFFFF) throw new Error('ZIP 文件过大');
  const end = new Uint8Array(22), ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054B50, true); ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true); ev.setUint32(16, offset, true);
  return new Blob([...localParts, ...centralParts, end], { type: 'application/zip' });
}
