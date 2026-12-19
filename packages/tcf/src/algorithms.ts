import type { Comparator } from "./index.js";

/** Common in-place and aggregate algorithms for ordinary arrays and iterables. */
export class CollectionAlgorithms {
  static binarySearch<T>(values: readonly T[], target: T, compare: Comparator<T>): number {
    let low = 0, high = values.length - 1;
    while (low <= high) {
      const mid = low + Math.floor((high - low) / 2);
      const order = compare(values[mid]!, target);
      if (order === 0) return mid;
      if (order < 0) low = mid + 1; else high = mid - 1;
    }
    return -(low + 1);
  }
  static reverse<T>(values: T[]): T[] { values.reverse(); return values; }
  static rotate<T>(values: T[], distance: number): T[] {
    if (!Number.isInteger(distance)) throw new RangeError("Rotation distance must be an integer");
    if (!values.length) return values;
    const shift = ((distance % values.length) + values.length) % values.length;
    if (shift) values.unshift(...values.splice(values.length - shift, shift));
    return values;
  }
  static shuffle<T>(values: T[], random: () => number = Math.random): T[] {
    for (let i = values.length - 1; i > 0; i--) {
      const sample = random();
      if (!(sample >= 0 && sample < 1)) throw new RangeError("Random source must return a value in [0, 1)");
      const j = Math.floor(sample * (i + 1));
      [values[i], values[j]] = [values[j]!, values[i]!];
    }
    return values;
  }
  static frequency<T>(values: Iterable<T>, target: T): number {
    let count = 0;
    for (const value of values) if (Object.is(value, target) || value === target) count++;
    return count;
  }
  static min<T>(values: Iterable<T>, compare: Comparator<T>): T | undefined {
    let result: T | undefined;
    let found = false;
    for (const value of values) if (!found || compare(value, result as T) < 0) { result = value; found = true; }
    return result;
  }
  static max<T>(values: Iterable<T>, compare: Comparator<T>): T | undefined {
    let result: T | undefined;
    let found = false;
    for (const value of values) if (!found || compare(value, result as T) > 0) { result = value; found = true; }
    return result;
  }
}

describe("TCF collection algorithms", () => {
  it("implements binary search insertion points and common mutations", async () => {
    const { CollectionAlgorithms } = await import("../src/index.js");
    expect(CollectionAlgorithms.binarySearch([1, 3, 5, 7], 5, (a, b) => a - b)).toBe(2);
    expect(CollectionAlgorithms.binarySearch([1, 3, 5, 7], 4, (a, b) => a - b)).toBe(-3);
    expect(CollectionAlgorithms.reverse([1, 2, 3])).toEqual([3, 2, 1]);
    expect(CollectionAlgorithms.rotate([1, 2, 3, 4], 1)).toEqual([4, 1, 2, 3]);
    expect(CollectionAlgorithms.rotate([1, 2, 3, 4], -1)).toEqual([2, 3, 4, 1]);
  });
  it("supports deterministic shuffle and aggregate queries", async () => {
    const { CollectionAlgorithms } = await import("../src/index.js");
    expect(CollectionAlgorithms.shuffle([1, 2, 3], () => 0)).toEqual([2, 3, 1]);
    expect(CollectionAlgorithms.frequency([1, 2, 1, 3], 1)).toBe(2);
    expect(CollectionAlgorithms.min([4, 2, 9], (a, b) => a - b)).toBe(2);
    expect(CollectionAlgorithms.max([4, 2, 9], (a, b) => a - b)).toBe(9);
  });
});
