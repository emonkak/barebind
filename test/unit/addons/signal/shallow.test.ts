import { describe, expect, it, vi } from 'vitest';
import { Cursor } from '@/addons/signal/cursor.js';
import { Shallow } from '@/addons/signal/shallow.js';
import { Signal } from '@/addons/signal/signal.js';

describe('Shallow', () => {
  describe('get value()', () => {
    it('returns the current value without commit', () => {
      const initialState = { count: 0 };
      const state$ = Cursor.of(initialState);
      const shallowState$ = new Shallow(state$);

      state$.get('count').value = 5;
      expect(shallowState$.value).toBe(initialState);

      state$.value;
      expect(shallowState$.value).toStrictEqual({ count: 5 });
      expect(shallowState$.value).not.toBe(initialState);
    });

    it('returns the assigned value without cloning', () => {
      const state$ = Cursor.of({ count: 0 });
      const shallowState$ = new Shallow(state$);
      const nextState = { count: 10 };
      state$.value = nextState;
      expect(shallowState$.value).toBe(nextState);
    });
  });

  describe('get version()', () => {
    it('delegates to the underlying signal', () => {
      const state$ = Cursor.of({ count: 0 });
      const shallowState$ = new Shallow(state$);

      let version = shallowState$.version;
      state$.value = { count: 1 };
      expect(shallowState$.version).toBeGreaterThan(version);

      version = shallowState$.version;
      state$.value = { count: 1 };
      state$.get('count').value = 2;
      expect(shallowState$.version).toBeGreaterThan(version);
    });
  });

  describe('subscribe()', () => {
    it('notifies on root value assignment', () => {
      const state$ = Cursor.of({ count: 0 });
      const shallowState$ = new Shallow(state$);
      const callback = vi.fn();

      shallowState$.subscribe(callback);
      state$.value = { count: 1 };
      expect(callback).toHaveBeenCalledOnce();
      expect(callback).toHaveBeenCalledWith({
        source: expect.any(Signal),
        path: null,
        oldValue: { count: 0 },
        newValue: { count: 1 },
      });
    });

    it('does not notify on nested property changes', () => {
      const state$ = Cursor.of({ nested: { value: 1 } });
      const shallowState$ = new Shallow(state$);
      const callback = vi.fn();

      shallowState$.subscribe(callback);
      state$.get('nested').get('value').value = 2;
      expect(callback).not.toHaveBeenCalled();
    });

    it('does not notify after unsubscribing', () => {
      const state$ = Cursor.of({ count: 0 });
      const shallowState$ = new Shallow(state$);
      const callback = vi.fn();
      const unsubscribe = shallowState$.subscribe(callback);

      unsubscribe();
      state$.value = { count: 1 };
      expect(callback).not.toHaveBeenCalled();
    });
  });
});
