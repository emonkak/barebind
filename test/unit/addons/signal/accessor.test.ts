import { describe, expect, it, vi } from 'vitest';
import { Accessor } from '@/addons/signal/accessor.js';
import { globalVersion } from '@/addons/signal/signal.js';

describe('Accessor', () => {
  describe('get value()', () => {
    it('returns the value from the getter', () => {
      let value = 'a';
      const accessor = new Accessor(
        () => value,
        (newValue) => {
          value = newValue;
        },
      );

      expect(accessor.value).toBe('a');
    });
  });

  describe('set value()', () => {
    it('increments the version on update', () => {
      let value = 'a';
      const accessor = new Accessor(
        () => value,
        (newValue) => {
          value = newValue;
        },
      );
      const version = accessor.version;

      accessor.value = 'b';

      expect(accessor.value).toBe('b');
      expect(accessor.version).toBeGreaterThan(version);
    });

    it('calls the setter function', () => {
      let value = 'a';
      const accessor = new Accessor(
        () => value,
        (newValue) => {
          value = newValue;
        },
      );

      accessor.value = 'b';

      expect(value).toBe('b');
    });

    it('calls the setter function with the context', () => {
      const context = { value: 'a' };
      const accessor = new Accessor(
        function (this: typeof context) {
          return this.value;
        },
        function (this: typeof context, value) {
          this.value = value;
        },
        context,
      );

      accessor.value = 'b';

      expect(context.value).toBe('b');
    });

    it('does nothing when the value is the same', () => {
      let value = 'a';
      const accessor = new Accessor(
        () => value,
        (newValue: string) => {
          value = newValue;
        },
      );
      const version = accessor.version;

      accessor.value = 'a';

      expect(accessor.version).toBe(version);
    });
  });

  describe('get version()', () => {
    it('starts the global version at first', () => {
      let value = 'a';
      const accessor = new Accessor(
        () => value,
        (newValue) => {
          value = newValue;
        },
      );
      expect(accessor.version).toBe(globalVersion);
    });
  });

  describe('write()', () => {
    it('writes the value without events', () => {
      let value = 'a';
      const accessor = new Accessor(
        () => value,
        (newValue) => {
          value = newValue;
        },
      );
      const callback = vi.fn();

      accessor.subscribe(callback);
      accessor.write('b');

      expect(callback).not.toHaveBeenCalled();
    });
  });
});
