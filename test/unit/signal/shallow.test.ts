import { describe, expect, it, vi } from 'vitest';
import { Shallow } from '@/signal/shallow.js';
import { Signal } from '@/signal/signal.js';
import { Slice } from '@/signal/slice.js';

describe('Shallow', () => {
  describe('get value()', () => {
    it('returns the current value without commit', () => {
      const initialState = { count: 0 };
      const state$ = Slice.from(initialState);
      const shallowState$ = new Shallow(state$);

      state$.get('count').value = 5;
      expect(shallowState$.value).toBe(initialState);

      state$.value;
      expect(shallowState$.value).toStrictEqual({ count: 5 });
      expect(shallowState$.value).not.toBe(initialState);
    });

    it('returns the assigned value without cloning', () => {
      const state$ = Slice.from({ count: 0 });
      const shallowState$ = new Shallow(state$);
      const nextState = { count: 10 };
      state$.value = nextState;
      expect(shallowState$.value).toBe(nextState);
    });
  });

  describe('get version()', () => {
    it('delegates to the underlying signal', () => {
      const state$ = Slice.from({ count: 0 });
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
      const state$ = Slice.from({ count: 0 });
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
      const state$ = Slice.from({ nested: { value: 1 } });
      const shallowState$ = new Shallow(state$);
      const callback = vi.fn();

      shallowState$.subscribe(callback);
      state$.get('nested').get('value').value = 2;
      expect(callback).not.toHaveBeenCalled();
    });

    it('does not notify after unsubscribing', () => {
      const state$ = Slice.from({ count: 0 });
      const shallowState$ = new Shallow(state$);
      const callback = vi.fn();
      const unsubscribe = shallowState$.subscribe(callback);

      unsubscribe();
      state$.value = { count: 1 };
      expect(callback).not.toHaveBeenCalled();
    });
  });
});
