import { describe, expect, it } from 'vitest';
import * as originalUtils from '@saplings/utils/es-toolkit';
import * as sharedUtils from '../src/utils/es-toolkit.js';
import { usePrevious as standardPrevious } from '@saplings/hooks';
import { usePrevious } from '../src/hooks/index.js';
import { createStore, createReplacementStore } from '../src/state/index.js';
import { v } from '../src/validation/index.js';

describe('consolidated UI kit', () => {
  it('reuses canonical utility and hook implementations', () => {
    expect(sharedUtils.chunk).toBe(originalUtils.chunk);
    expect(usePrevious).toBe(standardPrevious);
  });
  it('keeps partial merge and replacement contracts distinct', () => {
    const merged = createStore({ count: 1, label: 'keep' });
    merged.setState({ count: 2 });
    expect(merged.getState()).toEqual({ count: 2, label: 'keep' });
    const replacement = createReplacementStore({ count: 1 });
    replacement.setState({ count: 2 });
    expect(replacement.getState()).toEqual({ count: 2 });
  });
  it('retains the foundation issue result', () => {
    const result = v.string().min(3).safeParse('x');
    expect(result.success).toBe(false);
    if (!result.success) expect(result.issues.length).toBeGreaterThan(0);
  });
});
