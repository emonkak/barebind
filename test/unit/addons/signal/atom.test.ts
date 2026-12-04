import { describe, expect, it, vi } from 'vitest';
import { Atom } from '@/addons/signal/atom.js';
import type { InvalidationEvent, Signal } from '@/addons/signal/signal.js';

describe('Atom', () => {
  describe('set value()', () => {
    it('increments the version on update', () => {
      const atom = new Atom('a');

      expect(atom.value).toBe('a');
      expect(atom.version).toBe(0);

      atom.value = 'b';

      expect(atom.value).toBe('b');
      expect(atom.version).toBe(1);
    });
  });

  describe('invalidate()', () => {
    it('increments the version and then notifies subscribers', () => {
      const atom = new Atom('a');
      const event: InvalidationEvent = {
        type: 'set',
        source: atom as Signal<unknown>,
        path: [],
        oldValue: 'b',
        newValue: 'a',
      };
      const subscriber = vi.fn();

      atom.subscribe(subscriber);
      atom.invalidate(event);

      expect(subscriber).toHaveBeenCalledOnce();
      expect(subscriber).toHaveBeenCalledWith(event);
      expect(atom.value).toBe('a');
      expect(atom.version).toBe(1);
    });
  });

  describe('write()', () => {
    it('writes the value without events', () => {
      const atom = new Atom('a');
      const subscriber = vi.fn();

      atom.subscribe(subscriber);
      atom.write('b');

      expect(subscriber).not.toHaveBeenCalled();
      expect(atom.value).toBe('b');
    });
  });

  describe('subscribe()', () => {
    it('invokes the subscriber on update', () => {
      const atom = new Atom('a');
      const subscriber = vi.fn();

      atom.subscribe(subscriber);
      expect(subscriber).toHaveBeenCalledTimes(0);

      atom.value = 'b';
      expect(subscriber).toHaveBeenCalledTimes(1);
      expect(subscriber).toHaveBeenLastCalledWith({
        type: 'set',
        source: atom,
        path: [],
        oldValue: 'a',
        newValue: 'b',
      });
    });

    it('does not invoke invalidated subscribers', () => {
      const atom = new Atom('a');
      const subscriber = vi.fn();

      atom.subscribe(subscriber)();
      expect(subscriber).not.toHaveBeenCalled();

      atom.value = 'b';
      expect(subscriber).not.toHaveBeenCalled();
      expect(atom.value).toBe('b');
    });
  });
});
