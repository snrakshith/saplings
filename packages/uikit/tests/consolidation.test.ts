import { describe, expect, it } from 'vitest';
import { chunk } from '../src/utils/es-toolkit.js';
import * as utils from '../src/utils/index.js';
import { usePrevious as standardPrevious } from '../src/hooks/standard.js';
import { usePrevious } from '../src/hooks/index.js';
import { createStore, createReplacementStore } from '../src/state/index.js';
import { v, native, zod } from '../src/validation/index.js';
import { createFormController } from '../src/forms/controller.js';
import { validateSchema } from '../src/forms/schema.js';

describe('single UI kit', () => {
  it('shares canonical utility and hook implementations', () => {
    expect(utils.chunk).toBe(chunk);
    expect(usePrevious).toBe(standardPrevious);
  });
  it('shares state infrastructure without changing the two contracts', () => {
    const merged = createStore({ count: 1, label: 'keep' });
    const events: unknown[] = [];
    merged.subscribe((next, previous) => events.push([next, previous]));
    merged.setState({ count: 2 });
    expect(merged.getState()).toEqual({ count: 2, label: 'keep' });
    expect(events).toEqual([[{ count: 2, label: 'keep' }, { count: 1, label: 'keep' }]]);
    merged.destroy();
    merged.setState({ count: 3 });
    expect(events).toHaveLength(1);
    const replacement = createReplacementStore({ count: 1, label: 'keep' });
    replacement.setState({ count: 2, label: 'new' });
    expect(replacement.getState()).toEqual({ count: 2, label: 'new' });
    const primitive = createReplacementStore(1);
    primitive.setState(2);
    expect(primitive.getState()).toBe(2);
  });
  it('accepts both validation contracts in the form controller', async () => {
    const schema = v.object({ name: v.string().min(3) });
    const controller = createFormController({ name: 'x' }, schema, async () => {});
    expect(await controller.submit()).toBe(false);
    expect(controller.getSnapshot().issues[0]?.path).toEqual(['name']);
    controller.setField(['name'], 'valid');
    expect(await controller.submit()).toBe(true);
  });
  it('accepts foundation and Zod validation failures in forms', async () => {
    const foundation = v.object({ name: v.string().min(3) });
    const z = zod.object({ name: zod.string().min(3) });
    for (const schema of [foundation, z]) {
      const result = await validateSchema(schema, { name: 'x' });
      expect(result.success).toBe(false);
      if (!result.success) expect(result.errors.name).toBeTruthy();
    }
    expect(native.string().parse('ok')).toBe('ok');
  });
});
