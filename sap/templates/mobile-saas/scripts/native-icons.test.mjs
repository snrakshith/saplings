import { test } from 'node:test';
import assert from 'node:assert/strict';
import { icon } from './native-icons.mjs';

test('launcher icons are deterministic opaque RGB PNGs at native resolutions', () => {
  for (const size of [48, 72, 96, 144, 192, 1024]) {
    const image = icon(size);
    assert.deepEqual([...image.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
    assert.equal(image.readUInt32BE(16), size);
    assert.equal(image.readUInt32BE(20), size);
    assert.equal(image[25], 2);
    assert.deepEqual(image, icon(size));
  }
  assert.throws(() => icon(0));
});
