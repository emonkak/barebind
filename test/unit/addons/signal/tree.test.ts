import { describe, expect, it, vi } from 'vitest';
import { Signal } from '@/addons/signal/signal.js';
import { ShallowTree, Tree, unwrap } from '@/addons/signal/tree.js';

describe('Tree', () => {
  describe('static from()', () => {
    it('creates a Tree from the value', () => {
      const value = { count: 0 };
      const state$ = Tree.from(value);
      expect(state$.value).toStrictEqual({ count: 0 });
    });
  });

  describe('get value()', () => {
    it('returns the initial state at first', () => {
      const intialState = {};
      const state$ = Tree.from(intialState);
      expect(state$.value).toBe(intialState);
    });

    it('returns the same reference if no changes were made', () => {
      const state$ = Tree.from({ count: 0 });
      expect(state$.value).toBe(state$.value);
    });

    it('reflects pending property changes after reading', () => {
      const state$ = Tree.from({ count: 0 });
      const count$ = state$.get('count');

      count$.value = 5;
      expect(state$.value).toStrictEqual({ count: 5 });
    });
  });

  describe('set value()', () => {
    it('replaces the entire value', () => {
      const state$ = Tree.from({ count: 0 });
      const nextState = { count: 10 };

      state$.value = nextState;
      expect(state$.value).toBe(nextState);
    });

    it('notifies callbacks', () => {
      const state$ = Tree.from({ count: 0 });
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
      const state$ = Tree.from({ nested: { value: 1 } });
      const callback = vi.fn();

      state$.subscribe(callback);
      state$.get('nested').get('value').value = 2;

      expect(callback).toHaveBeenCalledOnce();
      expect(callback).toHaveBeenCalledWith({
        source: expect.any(Signal),
        path: { key: 'nested', rest: { key: 'value', rest: null } },
        oldValue: 1,
        newValue: 2,
      });
    });

    it('does not propagate to the parent when a deep property value is unchanged', () => {
      const state$ = Tree.from({ nested: { value: 1 } });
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
      const state$ = Tree.from({ count: 0 });

      let version = state$.version;
      state$.value = { count: 1 };
      expect(state$.version).toBeGreaterThan(version);

      version = state$.version;
      state$.value = { count: 2 };
      expect(state$.version).toBeGreaterThan(version);
    });

    it('increments on property assignment', () => {
      const state$ = Tree.from({ count: 0 });
      const version = state$.version;

      state$.get('count').value = 5;
      expect(state$.version).toBeGreaterThan(version);
    });

    it('increments on property assignment in scope', () => {
      const state$ = Tree.from({ count: 0 });
      const version = state$.version;

      state$.scope((state) => {
        state.count++;
      });
      expect(state$.version).toBeGreaterThan(version);
    });

    it('increments on property deletion', () => {
      const state$ = Tree.from({ a: 0, b: 1 } as Record<string, number>);
      const version = state$.version;

      state$.get('a').delete();
      expect(state$.version).toBeGreaterThan(version);
    });

    it('increments on property deletion in scope', () => {
      const state$ = Tree.from({ a: 0, b: 1 } as Record<string, number>);
      const version = state$.version;

      state$.scope((state) => {
        delete state['a'];
      });
      expect(state$.version).toBeGreaterThan(version);
    });
  });

  describe('get()', () => {
    it('returns a Tree for a writable property', () => {
      const state$ = Tree.from({ value: 123 });
      const value$ = state$.get('value');
      expect(value$.value).toBe(123);
    });

    it('returns a Tree for a read-only accessor', () => {
      const State = {
        get value() {
          return 123;
        },
      };
      const state$ = Tree.from(State);
      const value$ = state$.get('value');
      expect(value$.value).toBe(123);
    });

    it('returns a Tree for a read-only accessor returning a reference to other property', () => {
      const state = {
        internalCounter: { count: 0 },
        get counter(): { count: number } {
          return this.internalCounter;
        },
      };
      const state$ = Tree.from(state);
      const internalCounter$ = state$.get('internalCounter');
      const counter$ = state$.get('counter');
      expect(counter$.value).toStrictEqual(internalCounter$.value);
    });

    it('returns a Tree for a read-write accessor', () => {
      const state = {
        internalValue: 123,
        get value(): number {
          return this.internalValue;
        },
        set value(value: number) {
          this.internalValue = value;
        },
      };
      const state$ = Tree.from(state);
      const value$ = state$.get('value');
      expect(value$.value).toBe(123);
    });

    it('returns a Tree for a read-write accessor returning a reference to other property', () => {
      const state = {
        internalCounter: { count: 0 },
        get counter(): { count: number } {
          return this.internalCounter;
        },
        set counter(counter: { count: number }) {
          this.internalCounter = counter;
        },
      };
      const state$ = Tree.from(state);
      const internalCounter$ = state$.get('internalCounter');
      const counter$ = state$.get('counter');
      expect(counter$.value).toBe(internalCounter$.value);
    });

    it('returns a Tree for an array index', () => {
      const state$ = Tree.from([1, 2, 3]);
      const item$ = state$.get(0);
      expect(item$.value).toBe(1);
    });

    it('returns the same Tree instance for the same property', () => {
      const state$ = Tree.from({ count: 0 });
      const count$ = state$.get('count');
      expect(state$.get('count')).toBe(count$);
    });

    it('returns undefined for primitives', () => {
      const state$ = Tree.from(123);
      expect(state$.get('toString')).toBe(undefined);
    });

    it('returns undefined for missing keys', () => {
      const state$ = Tree.from({});
      expect(state$.get('foo').value).toBe(undefined);
    });

    it('reflects mutations for a writable property', () => {
      const state$ = Tree.from({ count: 0 });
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
      const state$ = Tree.from(State);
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
      const state$ = Tree.from(state);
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
      const state$ = Tree.from(state);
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
      const state$ = Tree.from(state);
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
      const state$ = Tree.from([1, 2, 3]);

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
      const state$ = Tree.from(state);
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
      const state$ = Tree.from(state);
      const privateCounter$ = state$.get('_counter');
      const counter$ = state$.get('counter');

      counter$.value = { count: 1 };
      expect(counter$.value).toStrictEqual(privateCounter$.value);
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
      const state$ = Tree.from(state);
      const condition$ = state$.get('condition');
      const primaryCount$ = state$.get('primaryCount');
      const secondaryCount$ = state$.get('secondaryCount');
      const count$ = state$.get('count');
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

    it('ignores stale property mutations after property reassignment', () => {
      const state$ = Tree.from({ nested: { value: 0 } });
      const nested$ = state$.get('nested');
      const value$ = nested$.get('value');

      nested$.value = { value: 1 };
      value$.value = 2;
      expect(state$.value).toStrictEqual({ nested: { value: 1 } });
    });

    it('ignores stale property mutations after owner is set to null', () => {
      const state$ = Tree.from({ nested: { value: 0 } } as {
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
      const state$ = Tree.from(new State());
      const id$ = state$.get('id');
      expect(() => {
        (id$ as any).value = 2;
      }).toThrow('Cannot set property value');
    });
  });

  describe('delete()', () => {
    it('deletes a property of the owner', () => {
      const state$ = Tree.from({ a: 0, b: 1 } as Record<string, number>);

      state$.get('a').delete();
      expect(state$.value).toStrictEqual({ b: 1 });
    });

    it('does nothing when the root owner is deleted', () => {
      const state$ = Tree.from({ a: 0, b: 1 } as Record<string, number>);

      state$.delete();
      expect(state$.value).toStrictEqual({ a: 0, b: 1 });
    });

    it('notifies when a property is deleted', () => {
      const state$ = Tree.from({ a: 0, b: 1 } as Record<string, number>);
      const callback = vi.fn();

      state$.subscribe(callback);
      state$.get('a').delete();

      expect(callback).toHaveBeenCalledOnce();
      expect(callback).toHaveBeenCalledWith({
        source: expect.any(Signal),
        path: { key: 'a', rest: null },
      });
    });
  });

  describe('scope()', () => {
    it('returns the same primitive value of the state', () => {
      const state$ = Tree.from(123);
      const state = state$.scope((state) => state);
      expect(state).toBe(123);
    });

    it('returns the same primitive value for properties', () => {
      const state$ = Tree.from({ value: 123 });
      const state = state$.scope((state) => state.value);
      expect(state).toBe(123);
    });

    it('returns a new primitive value when changed', () => {
      const state$ = Tree.from({ count: 0 });
      const count = state$.scope((state) => ++state.count);
      expect(count).toBe(1);
    });

    it('returns the same object reference of the state', () => {
      const state$ = Tree.from({ value: 123 });
      const state = state$.scope((state) => unwrap(state));
      expect(state).toBe(state$.value);
    });

    it('returns the same object reference for properties', () => {
      const state$ = Tree.from({ nested: { value: 123 } });
      const state = state$.scope((state) => unwrap(state.nested));
      expect(state).toBe(state$.value.nested);
    });

    it('returns a new object when the object is modified', () => {
      const initialState = { count: 0 };
      const state$ = Tree.from(initialState);
      const state = state$.scope((state) => {
        state.count++;
        return unwrap(state);
      });
      expect(state).not.toBe(initialState);
      expect(state).toStrictEqual({ count: 1 });
    });

    it('returns a computed value via getter', () => {
      const state$ = Tree.from({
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
      const state$ = Tree.from({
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
      const state$ = Tree.from({ a: 0, b: 1 });
      expect(state$.scope(Object.keys)).toStrictEqual(['a', 'b']);
    });

    it('returns array keys via proxy', () => {
      const state$ = Tree.from([] as number[]);

      state$.get(0).value = 0;
      state$.get(1).value = 2;

      expect(state$.scope(Object.keys)).toStrictEqual(['0', '1']);
    });

    it('mutates a class instance via methods', () => {
      class Counter {
        count = 0;
        increment() {
          this.count++;
        }
      }
      const state$ = Tree.from(new Counter());

      state$.scope((state) => {
        state.increment();
      });

      expect(state$.value.count).toBe(1);
    });

    it('mutates an object via setter', () => {
      const state$ = Tree.from({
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
      const state$ = Tree.from([] as number[]);

      state$.scope((state) => {
        state.push(0);
        state.push(1);
        state.push(2);
        state.splice(1, 1);
      });

      expect(state$.value).toStrictEqual([0, 2]);
    });

    it('filters a primitive array', () => {
      const state$ = Tree.from({ items: [0, 1, 2, 3] });

      state$.scope((state) => {
        state.items = state.items.filter((n) => n % 2 === 0);
      });

      expect(state$.value).toStrictEqual({ items: [0, 2] });
    });

    it('filters an object array', () => {
      const state$ = Tree.from({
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
      const state$ = Tree.from({} as Record<string, number>);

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
      const state$ = Tree.from({ a: 0, b: 1 } as Record<string, number>);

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
      const state$ = Tree.from({ a: 0 } as Record<string, number>);

      state$.scope((state) => {
        delete state['a'];
        state['a'] = 1;
      });

      expect(state$.value).toStrictEqual({ a: 1 });
    });

    it('revokes the proxy after call', () => {
      const state$ = Tree.from({});
      const state = state$.scope((state) => state);
      expect(() => Object.getPrototypeOf(state)).toThrow(
        "Cannot perform 'getPrototypeOf' on a proxy that has been revoked",
      );
    });

    it('revokes the nested proxy after call', () => {
      const state$ = Tree.from({ nested: {} });
      const nested = state$.scope((state) => state.nested);
      expect(() => Object.getPrototypeOf(nested)).toThrow(
        "Cannot perform 'getPrototypeOf' on a proxy that has been revoked",
      );
    });

    it('throws when trying to set a read-only property', () => {
      const state$ = Tree.from({
        count: 0,
        get doubledCount() {
          return this.count * 2;
        },
      });
      expect(() =>
        state$.scope((state) => {
          (state as any).doubledCount = 11;
        }),
      ).toThrow(
        "'set' on proxy: trap returned falsish for property 'doubledCount'",
      );
    });

    it('throws when trying to set a frozen property', () => {
      const state$ = Tree.from(Object.freeze({ count: 0 }));
      expect(() =>
        state$.scope((state: any) => {
          state.count++;
        }),
      ).toThrow("'set' on proxy: trap returned falsish for property 'count'");
    });

    it('throws when trying to delete a frozen property', () => {
      const state$ = Tree.from(Object.freeze({ count: 0 }));
      expect(() =>
        state$.scope((state: any) => {
          delete state.count;
        }),
      ).toThrow(
        "'deleteProperty' on proxy: trap returned falsish for property 'count'",
      );
    });
  });

  describe('asShallow()', () => {
    it('returns a ShallowTree', () => {
      const state$ = Tree.from({ count: 0 });
      expect(state$.asShallow()).toBeInstanceOf(ShallowTree);
    });
  });

  describe('subscribe()', () => {
    it('notifies on root value change', () => {
      const state$ = Tree.from({ count: 0 });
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
      const state$ = Tree.from({ items: [{ id: 1 }] });
      const callback = vi.fn();

      state$.subscribe(callback);
      const item$ = state$.get('items').get(0);
      item$.get('id')!.value = 2;

      expect(callback).toHaveBeenCalledOnce();
      expect(callback).toHaveBeenCalledWith({
        source: expect.any(Signal),
        path: {
          key: 'items',
          rest: { key: '0', rest: { key: 'id', rest: null } },
        },
        oldValue: 1,
        newValue: 2,
      });
    });

    it('notifies on nested property change', () => {
      const state$ = Tree.from({ nested: { value: 1 } });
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
        path: { key: 'value', rest: null },
        oldValue: 1,
        newValue: 2,
      });
      expect(callback).toHaveBeenCalledWith({
        source: expect.any(Signal),
        path: { key: 'nested', rest: { key: 'value', rest: null } },
        oldValue: 1,
        newValue: 2,
      });
    });

    it('notifies when nested property is deleted', () => {
      const state$ = Tree.from({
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
        path: { key: 'a', rest: null },
      });
      expect(callback).toHaveBeenCalledWith({
        source: expect.any(Signal),
        path: { key: 'nested', rest: { key: 'a', rest: null } },
      });
    });

    it('does not invoke unsubscribed callback', () => {
      const state$ = Tree.from({ count: 0 });
      const callback = vi.fn();
      const unsubscribe = state$.subscribe(callback);

      unsubscribe();
      state$.value = { count: 1 };

      expect(callback).not.toHaveBeenCalled();
    });
  });
});

describe('ShallowTree', () => {
  describe('get value()', () => {
    it('returns the current value without commit', () => {
      const initialState = { count: 0 };
      const state$ = Tree.from(initialState);
      const shallow$ = state$.asShallow();

      state$.get('count').value = 5;
      expect(shallow$.value).toBe(initialState);

      state$.value;
      expect(shallow$.value).toStrictEqual({ count: 5 });
      expect(shallow$.value).not.toBe(initialState);
    });

    it('returns the assigned value without cloning', () => {
      const state$ = Tree.from({ count: 0 });
      const nextState = { count: 10 };
      state$.value = nextState;
      expect(state$.asShallow().value).toBe(nextState);
    });
  });

  describe('get version()', () => {
    it('delegates to the underlying signal', () => {
      const state$ = Tree.from({ count: 0 });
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
      const state$ = Tree.from({ count: 0 });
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
      const state$ = Tree.from({ nested: { value: 1 } });
      const callback = vi.fn();

      state$.asShallow().subscribe(callback);
      state$.get('nested').get('value').value = 2;
      expect(callback).not.toHaveBeenCalled();
    });

    it('does not notify after unsubscribing', () => {
      const state$ = Tree.from({ count: 0 });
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
