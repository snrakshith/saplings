import { describe, expect, it } from 'vitest';
import { CollectionAlgorithms } from '../src/index.js';

describe('TCF collection algorithms', () => {
  it('implements binary search insertion points and common mutations', () => {
    expect(CollectionAlgorithms.binarySearch([1, 3, 5, 7], 5, (a, b) => a - b)).toBe(2);
    expect(CollectionAlgorithms.binarySearch([1, 3, 5, 7], 4, (a, b) => a - b)).toBe(-3);
    expect(CollectionAlgorithms.reverse([1, 2, 3])).toEqual([3, 2, 1]);
    expect(CollectionAlgorithms.rotate([1, 2, 3, 4], 1)).toEqual([4, 1, 2, 3]);
    expect(CollectionAlgorithms.rotate([1, 2, 3, 4], -1)).toEqual([2, 3, 4, 1]);
  });

  it('supports deterministic shuffle and aggregate queries', () => {
    expect(CollectionAlgorithms.shuffle([1, 2, 3], () => 0)).toEqual([2, 3, 1]);
    expect(CollectionAlgorithms.frequency([1, 2, 1, 3], 1)).toBe(2);
    expect(CollectionAlgorithms.min([4, 2, 9], (a, b) => a - b)).toBe(2);
    expect(CollectionAlgorithms.max([4, 2, 9], (a, b) => a - b)).toBe(9);
  });
});
