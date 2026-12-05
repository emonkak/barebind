import { describe, expect, it, vi } from 'vitest';
import { Atom } from '@/addons/signal/atom.js';
import {
  globalVersion,
  type InvalidationEvent,
  type Signal,
} from '@/addons/signal/signal.js';

describe('Atom', () => {
  describe('get value()', () => {
    it('returns the initial value at first', () => {
      const value = {};
      const atom = new Atom(value);
      expect(atom.value).toBe(value);
    });
  });

  describe('set value()', () => {
    it('increments the version on update', () => {
      const atom = new Atom('a');
      const version = atom.version;

      atom.value = 'b';

      expect(atom.value).toBe('b');
      expect(atom.version).toBeGreaterThan(version);
    });
  });

  describe('get version()', () => {
    it('starts the global version at first', () => {
      const atom = new Atom('a');
      expect(atom.version).toBe(globalVersion);
    });
  });

  describe('invalidate()', () => {
    it('increments the version and then notifies callbacks', () => {
      const atom = new Atom('a');
      const version = atom.version;
      const event: InvalidationEvent = {
        source: atom as Signal<unknown>,
        path: null,
        oldValue: 'b',
        newValue: 'a',
      };
      const callback = vi.fn();

      atom.subscribe(callback);
      atom.invalidate(event);

      expect(callback).toHaveBeenCalledOnce();
      expect(callback).toHaveBeenCalledWith(event);
      expect(atom.value).toBe('a');
      expect(atom.version).toBeGreaterThan(version);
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
        source: atom,
        path: null,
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
