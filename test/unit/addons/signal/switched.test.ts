import { describe, expect, it, vi } from 'vitest';
import { Atom } from '@/addons/signal/atom.js';
import { Derived } from '@/addons/signal/derived.js';
import type { Signal } from '@/addons/signal/signal.js';
import { Switched } from '@/addons/signal/switched.js';

describe('Switched', () => {
  describe('get version()', () => {
    it('increments when the current inner signal changes', () => {
      const inner = new Atom(1);
      const outer = new Atom<Signal<number>>(inner);
      const switched = new Switched(outer);
      const version = switched.version;

      inner.value = 2;
      expect(switched.version).toBeGreaterThan(version);
    });

    it('increments when the outer signal switches to another signal', () => {
      const first = new Atom(1);
      const second = new Atom(2);
      const outer = new Atom<Signal<number>>(first);
      const switched = new Switched(outer);
      const version = switched.version;

      outer.value = second;
      expect(switched.value).toBe(2);
      expect(switched.version).toBeGreaterThan(version);
    });

    it('tracks the version of the newly selected signal', () => {
      const first = new Atom(1);
      const second = new Atom(2);
      const outer = new Atom<Signal<number>>(first);
      const switched = new Switched(outer);

      let version = switched.version;
      outer.value = second;
      expect(switched.version).toBeGreaterThan(version);

      version = switched.version;
      second.value = 3;
      expect(switched.version).toBeGreaterThan(version);

      version = switched.version;
      first.value = 100;
      expect(switched.version).toBe(version);
    });
  });

  describe('get value()', () => {
    it('tracks the value of the current inner signal', () => {
      const inner = new Atom(1);
      const outer = new Atom<Signal<number>>(inner);
      const switched = new Switched(outer);

      expect(switched.value).toBe(1);

      inner.value = 2;
      expect(switched.value).toBe(2);
    });

    it('switches to the next inner signal when the outer signal changes', () => {
      const first = new Atom(1);
      const second = new Atom(2);
      const outer = new Atom<Signal<number>>(first);
      const switched = new Switched(outer);

      expect(switched.value).toBe(1);

      outer.value = second;
      expect(switched.value).toBe(2);
    });

    it('follows the selected signal through a mapped signal', () => {
      const a$ = new Atom(true);
      const b$ = new Atom(1);
      const c$ = new Atom(2);
      const d$ = new Switched(new Derived((a) => (a ? b$ : c$), [a$]));

      expect(d$.value).toBe(1);

      b$.value = 10;
      expect(d$.value).toBe(10);

      a$.value = false;
      expect(d$.value).toBe(2);

      c$.value = 5;
      expect(d$.value).toBe(5);

      b$.value = 100;
      expect(d$.value).toBe(5);

      a$.value = true;
      expect(d$.value).toBe(100);
    });
  });

  describe('subscribe()', () => {
    it('invokes the callback when the current inner signal changes', () => {
      const inner = new Atom(1);
      const outer = new Atom<Signal<number>>(inner);
      const switched = new Switched(outer);
      const callback = vi.fn();

      switched.subscribe(callback);
      inner.value = 2;

      expect(callback).toHaveBeenCalledOnce();
      expect(callback).toHaveBeenLastCalledWith({
        source: inner,
        path: null,
        oldValue: 1,
        newValue: 2,
      });
    });

    it('invokes the callback when the outer signal switches', () => {
      const first = new Atom(1);
      const second = new Atom(2);
      const outer = new Atom<Signal<number>>(first);
      const switched = new Switched(outer);
      const callback = vi.fn();

      switched.subscribe(callback);
      outer.value = second;

      expect(callback).toHaveBeenCalledOnce();
      expect(callback).toHaveBeenLastCalledWith({
        source: outer,
        path: null,
        oldValue: first,
        newValue: second,
      });
    });

    it('follows the newly selected signal after switching', () => {
      const first = new Atom(1);
      const second = new Atom(2);
      const outer = new Atom<Signal<number>>(first);
      const switched = new Switched(outer);
      const callback = vi.fn();

      switched.subscribe(callback);
      outer.value = second;
      second.value = 3;

      expect(callback).toHaveBeenCalledTimes(2);
      expect(callback).toHaveBeenLastCalledWith({
        source: second,
        path: null,
        oldValue: 2,
        newValue: 3,
      });
    });

    it('does not invoke the callback from the previously selected signal', () => {
      const first = new Atom(1);
      const second = new Atom(2);
      const outer = new Atom<Signal<number>>(first);
      const switched = new Switched(outer);
      const callback = vi.fn();

      switched.subscribe(callback);
      outer.value = second;
      first.value = 10;

      expect(callback).toHaveBeenCalledOnce();
    });

    it('stops invoking the callback after unsubscribe', () => {
      const first = new Atom(1);
      const second = new Atom(2);
      const outer = new Atom<Signal<number>>(first);
      const switched = new Switched(outer);
      const callback = vi.fn();

      switched.subscribe(callback)();
      first.value = 10;
      outer.value = second;
      second.value = 20;

      expect(callback).not.toHaveBeenCalled();
    });
  });
});
