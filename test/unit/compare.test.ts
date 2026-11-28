import { describe, expect, it } from 'vitest';
import {
  areDependenciesChanged,
  areInjectionsEqual,
  coalesceInjection,
  isObject,
  sequentialEqual,
  shallowEqual,
} from '@/compare.js';

describe('areDependenciesChanged()', () => {
  it('returns true when next is null', () => {
    expect(areDependenciesChanged(null, [1, 2])).toBe(true);
  });

  it('returns true when prev is null', () => {
    expect(areDependenciesChanged([1, 2], null)).toBe(true);
  });

  it('returns true when both are null', () => {
    expect(areDependenciesChanged(null, null)).toBe(true);
  });

  it('returns false when arrays are equal', () => {
    expect(areDependenciesChanged([1, 2], [1, 2])).toBe(false);
  });

  it('returns true when arrays differ', () => {
    expect(areDependenciesChanged([1, 2], [1, 3])).toBe(true);
  });

  it('returns false for the same reference', () => {
    const deps = [1, 2];
    expect(areDependenciesChanged(deps, deps)).toBe(false);
  });
});

describe('areInjectionsEqual()', () => {
  it('returns true when both injections are null', () => {
    expect(areInjectionsEqual(null, null)).toBe(true);
  });

  it('returns false when one injection is null and the other is not', () => {
    const a = null;
    const b = { instance: {}, next: null };
    expect(areInjectionsEqual(a, b)).toBe(false);
    expect(areInjectionsEqual(b, a)).toBe(false);
  });

  it('returns true when injection lists are identical', () => {
    const a = { instance: {}, next: null };
    expect(areInjectionsEqual(a, a)).toBe(true);
  });

  it('returns false when an instance differs', () => {
    const a = { instance: {}, next: null };
    const b = { instance: {}, next: null };
    expect(areInjectionsEqual(a, b)).toBe(false);
  });

  it('returns true when all injections are equal', () => {
    const instance1 = {};
    const instance2 = {};
    const a = {
      instance: instance1,
      next: { instance: instance2, next: null },
    };
    const b = {
      instance: instance1,
      next: { instance: instance2, next: null },
    };
    expect(areInjectionsEqual(a, b)).toBe(true);
  });
});

describe('coalesceInjection()', () => {
  it('returns the old injection when injections are equal', () => {
    const instance = {};
    const a = { instance, next: null };
    const b = { instance, next: null };
    expect(coalesceInjection(a, b)).toBe(a);
    expect(coalesceInjection(b, a)).toBe(b);
  });

  it('returns the new injection when an instance differs', () => {
    const a = { instance: {}, next: null };
    const b = { instance: {}, next: null };
    expect(coalesceInjection(a, b)).toBe(b);
    expect(coalesceInjection(b, a)).toBe(a);
  });
});

describe('isObject()', () => {
  it('returns true if the value is an object', () => {
    expect(isObject([])).toBe(true);
    expect(isObject({})).toBe(true);
    expect(isObject(() => {})).toBe(false);
    expect(isObject('foo')).toBe(false);
    expect(isObject(123)).toBe(false);
    expect(isObject(true)).toBe(false);
    expect(isObject(false)).toBe(false);
    expect(isObject(BigInt(123))).toBe(false);
    expect(isObject(Symbol())).toBe(false);
    expect(isObject(null)).toBe(false);
    expect(isObject(undefined)).toBe(false);
  });
});

describe('sequentialEqual()', () => {
  it('returns true for the same reference', () => {
    const xs = [1, 2, 3];
    expect(sequentialEqual(xs, xs)).toBe(true);
  });

  it('returns false when lengths differ', () => {
    expect(sequentialEqual([1, 2], [1, 2, 3])).toBe(false);
  });

  it('returns true for element-wise equal arrays', () => {
    expect(sequentialEqual([1, 2, 3], [1, 2, 3])).toBe(true);
  });

  it('returns false when an element differs', () => {
    expect(sequentialEqual([1, 2, 3], [1, 2, 4])).toBe(false);
  });

  it('returns true for empty arrays', () => {
    expect(sequentialEqual([], [])).toBe(true);
  });

  it('uses a custom equals function when provided', () => {
    const caseInsensitive = (x: string, y: string) =>
      x.toLowerCase() === y.toLowerCase();
    expect(sequentialEqual(['A', 'B'], ['a', 'b'], caseInsensitive)).toBe(true);
    expect(sequentialEqual(['A', 'B'], ['a', 'c'], caseInsensitive)).toBe(
      false,
    );
  });
});

describe('shallowEqual()', () => {
  it('returns true for the same reference', () => {
    const obj = { a: 1 };
    expect(shallowEqual(obj, obj)).toBe(true);
  });

  it('returns false when key counts differ', () => {
    expect(shallowEqual({ a: 1 }, { a: 1, b: 2 })).toBe(false);
  });

  it('returns true for objects with equal values', () => {
    expect(shallowEqual({ a: 1, b: 'x' }, { a: 1, b: 'x' })).toBe(true);
  });

  it('returns false when a value differs', () => {
    expect(shallowEqual({ a: 1, b: 2 }, { a: 1, b: 3 })).toBe(false);
  });

  it('returns false when ys is missing a key from xs', () => {
    expect(shallowEqual({ a: 1, b: 2 }, { a: 1, c: 2 })).toBe(false);
  });

  it('returns true for empty objects', () => {
    expect(shallowEqual({}, {})).toBe(true);
  });

  it('uses a custom equals function when provided', () => {
    // biome-ignore lint/suspicious/noDoubleEquals: intentional use for test
    const loose = (x: unknown, y: unknown) => x == y;
    expect(shallowEqual({ a: 1 }, { a: '1' } as any, loose)).toBe(true);
    expect(shallowEqual({ a: 1 }, { a: '2' } as any, loose)).toBe(false);
  });

  it('does not compare inherited properties', () => {
    const xs = Object.create({ inherited: 1 });
    const ys = Object.create({ inherited: 2 });
    expect(shallowEqual(xs, ys)).toBe(true);
  });
});
