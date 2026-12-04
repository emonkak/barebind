import { describe, expect, it, vi } from 'vitest';
import { Atom } from '@/addons/signal/atom.js';
import { Derived } from '@/addons/signal/derived.js';

describe('Derived', () => {
  describe('value', () => {
    it('computes a memoized value by dependent signals', () => {
      const first = new Atom(1);
      const second = new Atom(2);
      const derived = new Derived(
        (first, second) => ({
          first,
          second,
        }),
        [first, second],
      );

      expect(derived.value).toStrictEqual({ first: 1, second: 2 });
      expect(derived.value).toBe(derived.value);
      expect(derived.version).toBe(0);
    });
  });

  describe('version', () => {
    it('increments the version when the dependent signal changes', () => {
      const first = new Atom(1);
      const second = new Atom(2);
      const derived = new Derived(
        (first, second) => ({
          first,
          second,
        }),
        [first, second],
      );

      first.value++;
      expect(derived.value).toStrictEqual({ first: 2, second: 2 });
      expect(derived.version).toBe(1);

      second.value++;
      expect(derived.value).toStrictEqual({ first: 2, second: 3 });
      expect(derived.version).toBe(2);
    });
  });

  describe('subscribe()', () => {
    it('invokes the subscriber when any dependent signals have been updated', () => {
      const first = new Atom(1);
      const second = new Atom(2);
      const derived = new Derived(
        (first, second) => ({ first, second }),
        [first, second],
      );
      const subscriber = vi.fn();

      derived.subscribe(subscriber);

      first.value++;
      expect(subscriber).toHaveBeenCalledTimes(1);
      expect(subscriber).toHaveBeenLastCalledWith({
        type: 'set',
        source: first,
        path: [],
        oldValue: 1,
        newValue: 2,
      });

      second.value++;
      expect(subscriber).toHaveBeenCalledTimes(2);
      expect(subscriber).toHaveBeenLastCalledWith({
        type: 'set',
        source: second,
        path: [],
        oldValue: 2,
        newValue: 3,
      });
    });

    it('does not invoke the invalidated subscriber', () => {
      const first = new Atom(1);
      const second = new Atom(2);
      const signal = new Derived(
        (first, second) => ({
          first,
          second,
        }),
        [first, second],
      );
      const subscriber = vi.fn();

      signal.subscribe(subscriber)();
      first.value++;
      second.value++;

      expect(subscriber).not.toHaveBeenCalled();
    });
  });
});
