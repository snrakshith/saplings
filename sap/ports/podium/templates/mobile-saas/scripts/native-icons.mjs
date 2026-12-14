import { deflateSync } from 'node:zlib';
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

function crc32(data) {
  let crc = 0xffffffff;
  for (const byte of data) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const name = Buffer.from(type);
  const header = Buffer.alloc(4);
  header.writeUInt32BE(data.length);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(Buffer.concat([name, data])));
  return Buffer.concat([header, name, data, checksum]);
}

/** Opaque RGB PNG: original green sapling mark, no external asset downloads. */
export function icon(size) {
  if (!Number.isInteger(size) || size < 16 || size > 1024) throw Error('Invalid icon size');
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const stem = Math.abs(u - 0.5) < 0.035 && v > 0.37 && v < 0.78;
      const left = ((u - 0.35) / 0.19) ** 2 + ((v - 0.36) / 0.11) ** 2 < 1;
      const right = ((u - 0.65) / 0.19) ** 2 + ((v - 0.28) / 0.11) ** 2 < 1;
      const rgb = stem || left || right ? [186, 247, 208] : [12, 70, 53];
      const offset = y * (size * 3 + 1) + 1 + x * 3;
      raw.set(rgb, offset);
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 2;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

export function installIcons(project) {
  const res = join(project, 'android/app/src/main/res');
  for (const [density, size] of Object.entries({
    mdpi: 48,
    hdpi: 72,
    xhdpi: 96,
    xxhdpi: 144,
    xxxhdpi: 192,
  })) {
    const dir = join(res, 'mipmap-' + density);
    mkdirSync(dir, { recursive: true });
    for (const file of ['ic_launcher.png', 'ic_launcher_round.png'])
      writeFileSync(join(dir, file), icon(size));
  }
  for (const dir of readdirSync(res).filter((name) => name.startsWith('mipmap-anydpi'))) {
    for (const file of ['ic_launcher.xml', 'ic_launcher_round.xml'])
      rmSync(join(res, dir, file), { force: true });
  }
  const ios = join(project, 'ios/SaplingsMobile/Images.xcassets/AppIcon.appiconset');
  if (!existsSync(ios)) throw Error('Unexpected iOS icon catalog path');
  writeFileSync(join(ios, 'SaplingsIcon.png'), icon(1024));
  writeFileSync(
    join(ios, 'Contents.json'),
    JSON.stringify(
      {
        images: [
          { filename: 'SaplingsIcon.png', idiom: 'universal', platform: 'ios', size: '1024x1024' },
        ],
        info: { author: 'xcode', version: 1 },
      },
      null,
      2,
    ) + '\n',
  );
}
