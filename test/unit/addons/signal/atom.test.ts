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
    it('increments the version and then notifies callbacks', () => {
      const atom = new Atom('a');
      const event: InvalidationEvent = {
        type: 'set',
        source: atom as Signal<unknown>,
        path: [],
        oldValue: 'b',
        newValue: 'a',
      };
      const callback = vi.fn();

      atom.subscribe(callback);
      atom.invalidate(event);

      expect(callback).toHaveBeenCalledOnce();
      expect(callback).toHaveBeenCalledWith(event);
      expect(atom.value).toBe('a');
      expect(atom.version).toBe(1);
    });
  });

  describe('write()', () => {
    it('writes the value without events', () => {
      const atom = new Atom('a');
      const callback = vi.fn();

      atom.subscribe(callback);
      atom.write('b');

      expect(callback).not.toHaveBeenCalled();
      expect(atom.value).toBe('b');
    });
  });

  describe('subscribe()', () => {
    it('invokes the callback on update', () => {
      const atom = new Atom('a');
      const callback = vi.fn();

      atom.subscribe(callback);
      expect(callback).toHaveBeenCalledTimes(0);

      atom.value = 'b';
      expect(callback).toHaveBeenCalledTimes(1);
      expect(callback).toHaveBeenLastCalledWith({
        type: 'set',
        source: atom,
        path: [],
        oldValue: 'a',
        newValue: 'b',
      });
    });

    it('does not invoke unsubscribed callbacks', () => {
      const atom = new Atom('a');
      const callback = vi.fn();

      atom.subscribe(callback)();
      expect(callback).not.toHaveBeenCalled();

      atom.value = 'b';
      expect(callback).not.toHaveBeenCalled();
      expect(atom.value).toBe('b');
    });
  });
});
