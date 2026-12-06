import { describe, expect, it, vi } from 'vitest';
import { Cursor, unwrap } from '@/addons/signal/cursor.js';
import { Signal } from '@/addons/signal/signal.js';

describe('Cursor', () => {
  describe('static from()', () => {
    it('creates a Cursor from the value', () => {
      const value = { count: 0 };
      const state$ = Cursor.of(value);
      expect(state$.value).toStrictEqual({ count: 0 });
    });
  });

  describe('get value()', () => {
    it('returns the initial state at first', () => {
      const intialState = {};
      const state$ = Cursor.of(intialState);
      expect(state$.value).toBe(intialState);
    });

    it('returns the same reference if no changes were made', () => {
      const state$ = Cursor.of({ count: 0 });
      expect(state$.value).toBe(state$.value);
    });

    it('reflects pending property changes after reading', () => {
      const state$ = Cursor.of({ count: 0 });
      const count$ = state$.get('count');

      count$.value = 5;
      expect(state$.value).toStrictEqual({ count: 5 });
    });
  });

  describe('set value()', () => {
    it('replaces the entire value', () => {
      const state$ = Cursor.of({ count: 0 });
      const nextState = { count: 10 };

      state$.value = nextState;
      expect(state$.value).toBe(nextState);
    });

    it('notifies callbacks', () => {
      const state$ = Cursor.of({ count: 0 });
      const callback = vi.fn();

      state$.subscribe(callback);
      state$.value = { count: 1 };

      expect(callback).toHaveBeenCalledOnce();
      expect(callback).toHaveBeenLastCalledWith({
        source: expect.any(Signal),
        path: null,
        oldValue: { count: 0 },
        newValue: { count: 1 },
      });
    });

    it('propagates to ancestors when a deep property value changes', () => {
      const state$ = Cursor.of({ nested: { value: 1 } });
      const callback = vi.fn();

      state$.subscribe(callback);
      state$.get('nested').get('value').value = 2;

      expect(callback).toHaveBeenCalledOnce();
      expect(callback).toHaveBeenCalledWith({
        source: expect.any(Signal),
        path: { head: 'nested', tail: { head: 'value', tail: null } },
        oldValue: 1,
        newValue: 2,
      });
    });

    it('does not propagate to the parent when a deep property value is unchanged', () => {
      const state$ = Cursor.of({ nested: { value: 1 } });
      const callback = vi.fn();
      const version = state$.version;

      state$.subscribe(callback);
      state$.get('nested').get('value').value = 1;

      expect(callback).not.toHaveBeenCalled();
      expect(state$.version).toBe(version);
      expect(state$.value).toStrictEqual({ nested: { value: 1 } });
    });
  });

  describe('get version()', () => {
    it('increments on root value assignment', () => {
      const state$ = Cursor.of({ count: 0 });

      let version = state$.version;
      state$.value = { count: 1 };
      expect(state$.version).toBeGreaterThan(version);

      version = state$.version;
      state$.value = { count: 2 };
      expect(state$.version).toBeGreaterThan(version);
    });

    it('increments on property assignment', () => {
      const state$ = Cursor.of({ count: 0 });
      const version = state$.version;

      state$.get('count').value = 5;
      expect(state$.version).toBeGreaterThan(version);
    });

    it('increments on property assignment in scope', () => {
      const state$ = Cursor.of({ count: 0 });
      const version = state$.version;

      state$.scope((state) => {
        state.count++;
      });
      expect(state$.version).toBeGreaterThan(version);
    });

    it('increments on property deletion', () => {
      const state$ = Cursor.of({ a: 0, b: 1 } as Record<string, number>);
      const version = state$.version;

      state$.get('a').delete();
      expect(state$.version).toBeGreaterThan(version);
    });

    it('increments on property deletion in scope', () => {
      const state$ = Cursor.of({ a: 0, b: 1 } as Record<string, number>);
      const version = state$.version;

      state$.scope((state) => {
        delete state['a'];
      });
      expect(state$.version).toBeGreaterThan(version);
    });
  });

  describe('get()', () => {
    it('returns a Cursor for a writable property', () => {
      const state$ = Cursor.of({ value: 123 });
      const value$ = state$.get('value');
      expect(value$.value).toBe(123);
    });

    it('returns a Cursor for a read-only accessor', () => {
      const state = {
        get value() {
          return 123;
        },
      };
      const state$ = Cursor.of(state);
      const value$ = state$.get('value');
      expect(value$.value).toBe(123);
    });

    it('returns a Cursor for a read-only accessor returning a reference to other property', () => {
      const state = {
        internalCounter: { count: 0 },
        get counter(): { count: number } {
          return this.internalCounter;
        },
      };
      const state$ = Cursor.of(state);
      const internalCounter$ = state$.get('internalCounter');
      const counter$ = state$.get('counter');
      expect(counter$.value).toStrictEqual(internalCounter$.value);
    });

    it('returns a Cursor for a write-only accessor', () => {
      const state = {
        internalValue: 0,
        set value(value: number) {
          this.internalValue = value;
        },
      };
      const state$ = Cursor.of(state);
      const value$ = state$.get('value');
      expect(value$.value).toBe(undefined);
    });

    it('returns a Cursor for a read-write accessor', () => {
      const state = {
        internalValue: 123,
        get value(): number {
          return this.internalValue;
        },
        set value(value: number) {
          this.internalValue = value;
        },
      };
      const state$ = Cursor.of(state);
      const value$ = state$.get('value');
      expect(value$.value).toBe(123);
    });

    it('returns a Cursor for a read-write accessor returning a reference to other property', () => {
      const state = {
        internalCounter: { count: 0 },
        get counter(): { count: number } {
          return this.internalCounter;
        },
        set counter(counter: { count: number }) {
          this.internalCounter = counter;
        },
      };
      const state$ = Cursor.of(state);
      const internalCounter$ = state$.get('internalCounter');
      const counter$ = state$.get('counter');
      expect(counter$.value).toBe(internalCounter$.value);
    });

    it('returns a Cursor for an array index', () => {
      const state$ = Cursor.of([1, 2, 3]);
      const item$ = state$.get(0);
      expect(item$.value).toBe(1);
    });

    it('returns the same Cursor instance for the same property', () => {
      const state$ = Cursor.of({ count: 0 });
      const count$ = state$.get('count');
      expect(state$.get('count')).toBe(count$);
    });

    it('returns undefined for primitives', () => {
      const state$ = Cursor.of(123);
      expect(state$.get('toString')).toBe(undefined);
    });

    it('returns undefined for missing keys', () => {
      const state$ = Cursor.of({});
      expect(state$.get('foo' as string).value).toBe(undefined);
    });

    it('reflects mutations for a writable property', () => {
      const state$ = Cursor.of({ count: 0 });
      const count$ = state$.get('count');

      count$.value = 10;
      expect(state$.value).toStrictEqual({ count: 10 });
      expect(count$.value).toBe(10);
    });

    it('reflects mutations for a read-only accessor', () => {
      const State = {
        count: 0,
        get doubledCount(): number {
          return this.count * 2;
        },
      };
      const state$ = Cursor.of(State);
      const count$ = state$.get('count');
      const doubledCount$ = state$.get('doubledCount');

      count$.value++;
      expect(state$.value).toStrictEqual({ count: 1, doubledCount: 2 });
      expect(doubledCount$.value).toBe(2);
    });

    it('reflects mutations for a read-only accessor returning an object', () => {
      const state = {
        counter: { count: 0 },
        get doubledCounter(): { count: number } {
          return { count: this.counter.count * 2 };
        },
      };
      const state$ = Cursor.of(state);
      const count$ = state$.get('counter').get('count');
      const doubledCounter$ = state$.get('doubledCounter');
      const doubledCount$ = doubledCounter$.get('count');

      count$.value++;
      expect(state$.value).toStrictEqual({
        counter: { count: 1 },
        doubledCounter: { count: 2 },
      });
      expect(doubledCounter$.value).toStrictEqual({ count: 2 });
      expect(doubledCount$.value).toBe(0);
    });

    it('reflects mutations for a write-only accessor', () => {
      const state = {
        internalValue: 0,
        set value(value: number) {
          this.internalValue = value;
        },
      };
      const state$ = Cursor.of(state);
      const value$ = state$.get('value');

      value$.value = 10;
      expect(state$.value).toStrictEqual({
        internalValue: 10,
        value: undefined,
      });
    });

    it('reflects mutations for a read-write accessor', () => {
      const state = {
        internalCount: 0,
        get count(): number {
          return this.internalCount;
        },
        set count(count: number) {
          this.internalCount = count;
        },
      };
      const state$ = Cursor.of(state);
      const count$ = state$.get('count');

      count$.value++;
      expect(state$.value).toStrictEqual({ internalCount: 1, count: 1 });
      expect(count$.value).toBe(1);
    });

    it('reflects mutations for a read-write accessor returning an object', () => {
      const state = {
        internalCounter: { count: 0 },
        get counter(): { count: number } {
          return this.internalCounter;
        },
        set counter(counter: { count: number }) {
          this.internalCounter = counter;
        },
      };
      const state$ = Cursor.of(state);
      const internalCounter$ = state$.get('internalCounter');
      const counter$ = state$.get('counter');

      internalCounter$.value = { count: 1 };
      expect(state$.value).toStrictEqual({
        internalCounter: { count: 1 },
        counter: { count: 1 },
      });
      expect(internalCounter$.value).toStrictEqual({ count: 1 });
      expect(counter$.value).toStrictEqual({ count: 1 });
    });

    it('reflects mutations for an array', () => {
      const state$ = Cursor.of([1, 2, 3]);

      state$.get(0).value = 10;
      expect(state$.value).toStrictEqual([10, 2, 3]);
    });

    it('reflects mutations to read-only property it depends on', () => {
      const state = {
        internalCounter: { count: 0 },
        get counter(): { count: number } {
          return this.internalCounter;
        },
      };
      const state$ = Cursor.of(state);
      const internalCounter$ = state$.get('internalCounter');
      const counter$ = state$.get('counter');
      const count$ = internalCounter$.get('count');

      count$.value++;
      expect(internalCounter$.value).toStrictEqual({ count: 1 });
      expect(counter$.value).toBe(internalCounter$.value);
    });

    it('reflects setter mutations on the backing property', () => {
      const state = {
        _counter: { count: 0 },
        get counter(): { count: number } {
          return this._counter;
        },
        set counter(counter: { count: number }) {
          this._counter = counter;
        },
      };
      const state$ = Cursor.of(state);
      const privateCounter$ = state$.get('_counter');
      const counter$ = state$.get('counter');

      counter$.value = { count: 1 };
      expect(counter$.value).toStrictEqual(privateCounter$.value);
    });

    it('ignores stale property mutations after property reassignment', () => {
      const state$ = Cursor.of({ nested: { value: 0 } });
      const nested$ = state$.get('nested');
      const value$ = nested$.get('value');

      nested$.value = { value: 1 };
      value$.value = 2;
      expect(state$.value).toStrictEqual({ nested: { value: 1 } });
    });

    it('ignores stale property mutations after owner is set to null', () => {
      const state$ = Cursor.of({ nested: { value: 0 } } as {
        nested: { value: number } | null;
      });
      const nested$ = state$.get('nested');
      const value$ = nested$.get('value');

      nested$.value = null;
      value$!.value = 2;
      expect(state$.value).toStrictEqual({ nested: null });
    });

    it('throws when trying to set a read-only property', () => {
      class State {
        get id() {
          return 1;
        }
      }
      const state$ = Cursor.of(new State());
      const id$ = state$.get('id');
      expect(() => {
        (id$ as any).value = 2;
      }).toThrow("Cannot assign to read only property 'id'");
    });

    it('throws when committing a nested mutation through a read-only accessor', () => {
      const state = {
        _counter: { count: 0 },
        get counter() {
          return this._counter;
        },
      };
      const state$ = Cursor.of(state);
      const counter$ = state$.get('counter');
      const count$ = counter$.get('count');

      count$.value++;
      expect(() => {
        state$.value;
      }).toThrow("Cannot assign to read only property 'counter'");
    });
  });

  describe('delete()', () => {
    it('deletes a property of the owner', () => {
      const state$ = Cursor.of({ a: 0, b: 1 } as Record<string, number>);

      state$.get('a').delete();
      expect(state$.value).toStrictEqual({ b: 1 });
    });

    it('notifies when a property is deleted', () => {
      const state$ = Cursor.of({ a: 0, b: 1 } as Record<string, number>);
      const callback = vi.fn();

      state$.subscribe(callback);
      state$.get('a').delete();

      expect(callback).toHaveBeenCalledOnce();
      expect(callback).toHaveBeenCalledWith({
        source: expect.any(Signal),
        path: { head: 'a', tail: null },
        oldValue: 0,
        newValue: undefined,
      });
    });

    it('throws when trying to delete the root', () => {
      const state$ = Cursor.of({ a: 0, b: 1 } as Record<string, number>);

      expect(() => {
        state$.delete();
      }).toThrow("Cannot delete property 'null'");
    });
  });

  describe('scope()', () => {
    it('returns the same primitive value of the state', () => {
      const state$ = Cursor.of(123);
      const state = state$.scope((state) => state);
      expect(state).toBe(123);
    });

    it('returns the same primitive value for properties', () => {
      const state$ = Cursor.of({ value: 123 });
      const state = state$.scope((state) => state.value);
      expect(state).toBe(123);
    });

    it('returns a new primitive value when changed', () => {
      const state$ = Cursor.of({ count: 0 });
      const count = state$.scope((state) => ++state.count);
      expect(count).toBe(1);
    });

    it('returns the same object reference of the state', () => {
      const state$ = Cursor.of({ value: 123 });
      const state = state$.scope((state) => unwrap(state));
      expect(state).toBe(state$.value);
    });

    it('returns the same object reference for properties', () => {
      const state$ = Cursor.of({ nested: { value: 123 } });
      const state = state$.scope((state) => unwrap(state.nested));
      expect(state).toBe(state$.value.nested);
    });

    it('returns the same object even when the object is modified', () => {
      const state = { count: 0 };
      const state$ = Cursor.of(state);
      expect(
        state$.scope((state) => {
          state.count++;
          return state;
        }),
      ).toBe(state);
    });

    it('returns a computed value via getter', () => {
      const state$ = Cursor.of({
        count: 0,
        get doubledCount() {
          return this.count * 2;
        },
      });
      const doubledCount = state$.scope((state) => {
        state.count++;
        return state.doubledCount;
      });
      expect(doubledCount).toStrictEqual(2);
    });

    it('returns a computed value via getter returning object', () => {
      const state$ = Cursor.of({
        counter: { count: 0 },
        get doubledCounter() {
          return { count: this.counter.count * 2 };
        },
      });
      const doubledCount = state$.scope((state) => {
        state.counter.count++;
        return state.doubledCounter.count;
      });
      expect(doubledCount).toStrictEqual(2);
    });

    it('returns object keys via proxy', () => {
      const state$ = Cursor.of({ a: 0, b: 1 });
      expect(state$.scope(Object.keys)).toStrictEqual(['a', 'b']);
    });

    it('returns array keys via proxy', () => {
      const state$ = Cursor.of([] as number[]);

      state$.get(0).value = 0;
      state$.get(1).value = 2;

      expect(state$.scope(Object.keys)).toStrictEqual(['0', '1']);
    });

    it('returns the unwrapped state when the proxy is returned', () => {
      const state$ = Cursor.of({});
      expect(state$.scope((state) => state)).toStrictEqual({});
    });

    it('returns the unwrapped nested state when a nested proxy is returned', () => {
      const state$ = Cursor.of({ nested: {} });
      expect(state$.scope((state) => state.nested)).toStrictEqual({});
    });

    it('unwraps proxied values contained in the returned value', () => {
      const state$ = Cursor.of({});
      expect(
        state$.scope((state) => ({
          state,
        })),
      ).toStrictEqual({ state: {} });
    });

    it('swaps nested object properties via proxies', () => {
      const state$ = Cursor.of({ a: { id: 'a' }, b: { id: 'b' } });

      state$.scope((state) => {
        const tmp = state.a;
        state.a = state.b;
        state.b = tmp;
        return state;
      });
      expect(state$.value).toStrictEqual({ a: { id: 'b' }, b: { id: 'a' } });
    });

    it('mutates a class instance via methods', () => {
      class Counter {
        count = 0;
        increment() {
          this.count++;
        }
      }
      const state$ = Cursor.of(new Counter());

      state$.scope((state) => {
        state.increment();
      });

      expect(state$.value.count).toBe(1);
    });

    it('mutates an object via setter', () => {
      const state$ = Cursor.of({
        _count: 0,
        get count() {
          return this._count;
        },
        set count(count) {
          this._count = count;
        },
      });

      state$.scope((state) => {
        state.count++;
      });

      expect(state$.value).toStrictEqual({ _count: 1, count: 1 });
    });

    it('mutates an array', () => {
      const state$ = Cursor.of([] as number[]);

      state$.scope((state) => {
        state.push(0);
        state.push(1);
        state.push(2);
        state.splice(1, 1);
      });

      expect(state$.value).toStrictEqual([0, 2]);
    });

    it('filters a primitive array', () => {
      const state$ = Cursor.of({ items: [0, 1, 2, 3] });

      state$.scope((state) => {
        state.items = state.items.filter((n) => n % 2 === 0);
      });

      expect(state$.value).toStrictEqual({ items: [0, 2] });
    });

    it('filters an object array', () => {
      const state$ = Cursor.of({
        items: [{ value: 0 }, { value: 1 }, { value: 2 }, { value: 3 }],
      });

      state$.scope((state) => {
        state.items = state.items.filter((item) => item.value % 2 === 0);
      });

      expect(state$.value).toStrictEqual({
        items: [{ value: 0 }, { value: 2 }],
      });
    });

    it('adds a dynamic property', () => {
      const state$ = Cursor.of({} as Record<string, number>);

      state$.scope((state) => {
        state['a'] = 0;
        state['b'] = 1;
        expect(state['a']).toBe(0);
        expect(state['b']).toBe(1);
        expect('a' in state).toBe(true);
        expect('b' in state).toBe(true);
        expect(Object.hasOwn(state, 'a')).toBe(true);
        expect(Object.hasOwn(state, 'b')).toBe(true);
        expect(Object.keys(state)).toStrictEqual(['a', 'b']);
      });

      expect(state$.value).toStrictEqual({ a: 0, b: 1 });
    });

    it('deletes a property', () => {
      const state$ = Cursor.of({ a: 0, b: 1 } as Record<string, number>);

      state$.scope((state) => {
        delete state['a'];
        expect(state['a']).toBe(undefined);
        expect(state['b']).toBe(1);
        expect('a' in state).toBe(false);
        expect('b' in state).toBe(true);
        expect(Object.hasOwn(state, 'a')).toBe(false);
        expect(Object.hasOwn(state, 'b')).toBe(true);
        expect(Object.keys(state)).toStrictEqual(['b']);
      });

      expect(state$.value).toStrictEqual({ b: 1 });
    });

    it('resets a deleted property', () => {
      const state$ = Cursor.of({ a: 0 } as Record<string, number>);

      state$.scope((state) => {
        delete state['a'];
        state['a'] = 1;
      });

      expect(state$.value).toStrictEqual({ a: 1 });
    });

    it('revokes the proxy after call', () => {
      const state$ = Cursor.of({});

      let leakedProxy: {};
      state$.scope((state) => {
        leakedProxy = state;
      });
      expect(() => Object.getPrototypeOf(leakedProxy)).toThrow(
        "Cannot perform 'getPrototypeOf' on a proxy that has been revoked",
      );
    });

    it('revokes the nested proxy after call', () => {
      const state$ = Cursor.of({ nested: {} });

      let leakedProxy: {};
      state$.scope((state) => {
        leakedProxy = state.nested;
      });
      expect(() => Object.getPrototypeOf(leakedProxy)).toThrow(
        "Cannot perform 'getPrototypeOf' on a proxy that has been revoked",
      );
    });

    it('throws when trying to set a read-only property', () => {
      const state$ = Cursor.of({
        count: 0,
        get doubledCount() {
          return this.count * 2;
        },
      });
      expect(() =>
        state$.scope((state) => {
          (state as any).doubledCount = 11;
        }),
      ).toThrow("Cannot assign to read only property 'doubledCount'");
    });

    it('throws when trying to set a frozen property', () => {
      const state$ = Cursor.of(Object.freeze({ count: 0 }));
      expect(() =>
        state$.scope((state: any) => {
          state.count++;
        }),
      ).toThrow("Cannot assign to read only property 'count'");
    });

    it('throws when trying to delete a frozen property', () => {
      const state$ = Cursor.of(Object.freeze({ count: 0 }));
      expect(() =>
        state$.scope((state: any) => {
          delete state.count;
        }),
      ).toThrow("Cannot delete property 'count'");
    });
  });

  describe('subscribe()', () => {
    it('notifies on root value change', () => {
      const state$ = Cursor.of({ count: 0 });
      const callback = vi.fn();

      state$.subscribe(callback);
      state$.value = { count: 1 };

      expect(callback).toHaveBeenCalledOnce();
      expect(callback).toHaveBeenCalledWith({
        source: expect.any(Signal),
        path: null,
        oldValue: { count: 0 },
        newValue: { count: 1 },
      });
    });

    it('notifies on property change', () => {
      const state$ = Cursor.of({ items: [{ id: 1 }] });
      const callback = vi.fn();

      state$.subscribe(callback);
      const item$ = state$.get('items').get(0);
      item$.get('id')!.value = 2;

      expect(callback).toHaveBeenCalledOnce();
      expect(callback).toHaveBeenCalledWith({
        source: expect.any(Signal),
        path: {
          head: 'items',
          tail: { head: '0', tail: { head: 'id', tail: null } },
        },
        oldValue: 1,
        newValue: 2,
      });
    });

    it('notifies on nested property change', () => {
      const state$ = Cursor.of({ nested: { value: 1 } });
      const callback = vi.fn();

      state$.subscribe(callback);
      state$.get('nested').subscribe(callback);
      state$.get('nested').get('value').subscribe(callback);
      state$.get('nested').get('value').value = 2;

      expect(callback).toHaveBeenCalledTimes(3);
      expect(callback).toHaveBeenCalledWith({
        source: expect.any(Signal),
        path: null,
        oldValue: 1,
        newValue: 2,
      });
      expect(callback).toHaveBeenCalledWith({
        source: expect.any(Signal),
        path: { head: 'value', tail: null },
        oldValue: 1,
        newValue: 2,
      });
      expect(callback).toHaveBeenCalledWith({
        source: expect.any(Signal),
        path: { head: 'nested', tail: { head: 'value', tail: null } },
        oldValue: 1,
        newValue: 2,
      });
    });

    it('notifies when nested property is deleted', () => {
      const state$ = Cursor.of({
        nested: { a: 1, b: 2 } as Record<string, number>,
      });
      const callback = vi.fn();

      state$.subscribe(callback);
      state$.get('nested').subscribe(callback);
      state$.get('nested').scope((nested) => {
        delete nested['a'];
      });

      expect(callback).toHaveBeenCalledTimes(2);
      expect(callback).toHaveBeenCalledWith({
        source: expect.any(Signal),
        path: { head: 'a', tail: null },
        oldValue: 1,
        newValue: undefined,
      });
      expect(callback).toHaveBeenCalledWith({
        source: expect.any(Signal),
        path: { head: 'nested', tail: { head: 'a', tail: null } },
        oldValue: 1,
        newValue: undefined,
      });
    });

    it('does not invoke unsubscribed callback', () => {
      const state$ = Cursor.of({ count: 0 });
      const callback = vi.fn();
      const unsubscribe = state$.subscribe(callback);

      unsubscribe();
      state$.value = { count: 1 };

      expect(callback).not.toHaveBeenCalled();
    });
  });
});

describe('Cursor.asAutoTracked()', () => {
  describe('get value()', () => {
    it('reflects mutations to the tracked value', () => {
      const state = {
        count: 0,
      };
      const state$ = Cursor.of(state);
      const count$ = state$.get('count');
      const trackedCount$ = count$.asAutoTracked();

      const version = count$.version;
      count$.value++;
      expect(trackedCount$.value).toBe(1);
      expect(trackedCount$.version).toBeGreaterThan(version);
    });

    it('reflects nested mutations through the tracked cursor', () => {
      const state = {
        counter: { count: 0 },
      };
      const state$ = Cursor.of(state);
      const counter$ = state$.get('counter');
      const count$ = counter$.get('count');
      const trackedCounter$ = counter$.asAutoTracked();

      const version = trackedCounter$.version;
      count$.value++;
      expect(counter$.value).toStrictEqual({ count: 1 });
      expect(trackedCounter$.value).toStrictEqual({ count: 1 });
      expect(trackedCounter$.version).toBeGreaterThan(version);
    });

    it('reflects mutations for a read-only accessor with conditional dependencies', () => {
      const state = {
        condition: true,
        primaryCount: 0,
        secondaryCount: 10,
        get count() {
          return this.condition ? this.primaryCount : this.secondaryCount;
        },
      };
      const state$ = Cursor.of(state);
      const condition$ = state$.get('condition');
      const primaryCount$ = state$.get('primaryCount');
      const secondaryCount$ = state$.get('secondaryCount');
      const count$ = state$.get('count').asAutoTracked();

      let version = count$.version;
      condition$.value = false;
      secondaryCount$.value++;
      expect(count$.value).toBe(11);
      expect(count$.version).toBeGreaterThan(version);

      version = count$.version;
      primaryCount$.value++;
      expect(count$.value).toStrictEqual(11);
      expect(count$.version).toBe(version);

      version = count$.version;
      secondaryCount$.value++;
      expect(count$.value).toStrictEqual(12);
      expect(count$.version).toBeGreaterThan(version);
    });
  });
});

describe('Cursor.asShallow()', () => {
  describe('get value()', () => {
    it('returns the current value without commit', () => {
      const initialState = { count: 0 };
      const state$ = Cursor.of(initialState);
      const shallow$ = state$.asShallow();

      state$.get('count').value = 5;
      expect(shallow$.value).toBe(initialState);

      state$.value;
      expect(shallow$.value).toStrictEqual({ count: 5 });
      expect(shallow$.value).not.toBe(initialState);
    });

    it('returns the assigned value without cloning', () => {
      const state$ = Cursor.of({ count: 0 });
      const nextState = { count: 10 };
      state$.value = nextState;
      expect(state$.asShallow().value).toBe(nextState);
    });
  });

  describe('get version()', () => {
    it('delegates to the underlying signal', () => {
      const state$ = Cursor.of({ count: 0 });
      const shallow$ = state$.asShallow();

      let version = shallow$.version;
      state$.value = { count: 1 };
      expect(shallow$.version).toBeGreaterThan(version);

      version = shallow$.version;
      state$.value = { count: 1 };
      state$.get('count').value = 2;
      expect(shallow$.version).toBeGreaterThan(version);
    });
  });

  describe('subscribe()', () => {
    it('notifies on root value assignment', () => {
      const state$ = Cursor.of({ count: 0 });
      const callback = vi.fn();

      state$.asShallow().subscribe(callback);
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
      const callback = vi.fn();

      state$.asShallow().subscribe(callback);
      state$.get('nested').get('value').value = 2;
      expect(callback).not.toHaveBeenCalled();
    });

    it('does not notify after unsubscribing', () => {
      const state$ = Cursor.of({ count: 0 });
      const callback = vi.fn();
      const unsubscribe = state$.asShallow().subscribe(callback);

      unsubscribe();
      state$.value = { count: 1 };
      expect(callback).not.toHaveBeenCalled();
    });
  });
});

describe('unwrap()', () => {
  it('returns the same value for primitives', () => {
    expect(unwrap(123)).toBe(123);
  });

  it('returns the same value for non-proxy objects', () => {
    const value = {};
    expect(unwrap(value)).toBe(value);
  });

  it.for([null, undefined])('returns the same value for %s', (value) => {
    expect(unwrap(value)).toBe(value);
  });
});
