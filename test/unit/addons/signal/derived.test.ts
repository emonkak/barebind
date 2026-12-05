import { describe, expect, it, vi } from 'vitest';
import { Atom } from '@/addons/signal/atom.js';
import { Derived } from '@/addons/signal/derived.js';
import { globalVersion } from '@/addons/signal/signal.js';

describe('Derived', () => {
  describe('get value()', () => {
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
    });
  });

  describe('get version()', () => {
    it('returns the global version at first', () => {
      const derived = new Derived(() => 0, []);
      expect(derived.version).toBe(globalVersion);
    });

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
      expect(derived.version).toBe(first.version);

      second.value++;
      expect(derived.value).toStrictEqual({ first: 2, second: 3 });
      expect(derived.version).toBe(second.version);
    });
  });

  describe('subscribe()', () => {
    it('invokes the callback when any dependent signals have been updated', () => {
      const first = new Atom(1);
      const second = new Atom(2);
      const derived = new Derived(
        (first, second) => ({ first, second }),
        [first, second],
      );
      const callback = vi.fn();

      derived.subscribe(callback);

      first.value++;
      expect(callback).toHaveBeenCalledTimes(1);
      expect(callback).toHaveBeenLastCalledWith({
        source: first,
        path: null,
        oldValue: 1,
        newValue: 2,
      });

      second.value++;
      expect(callback).toHaveBeenCalledTimes(2);
      expect(callback).toHaveBeenLastCalledWith({
        source: second,
        path: null,
        oldValue: 2,
        newValue: 3,
      });
    });

    it('does not invoke the unsubscribed callback', () => {
      const first = new Atom(1);
      const second = new Atom(2);
      const signal = new Derived(
        (first, second) => ({
          first,
          second,
        }),
        [first, second],
      );
      const callback = vi.fn();

      signal.subscribe(callback)();
      first.value++;
      second.value++;

      expect(callback).not.toHaveBeenCalled();
    });
  });
});
