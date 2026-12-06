import { describe, expect, it, vi } from 'vitest';
import { Atom } from '@/addons/signal/atom.js';
import { Computed } from '@/addons/signal/computed.js';
import { Cursor } from '@/addons/signal/cursor.js';
import { globalVersion, type Track } from '@/addons/signal/signal.js';

describe('Computed', () => {
  describe('static track()', () => {
    it('reflects mutations to the tracked value', () => {
      const count$ = new Atom(0);
      const trackedCount$ = Computed.track(count$);

      const version = count$.version;
      count$.value++;
      expect(trackedCount$.value).toBe(1);
      expect(trackedCount$.version).toBeGreaterThan(version);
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
      const count$ = Computed.track(state$.get('count'));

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

  describe('get value()', () => {
    it('does not compute the value until it is read', () => {
      const computation = vi.fn(() => 1);
      const computed = new Computed(computation);

      expect(computation).not.toHaveBeenCalled();
      expect(computed.value).toBe(1);
      expect(computation).toHaveBeenCalledOnce();
    });

    it('memoizes the computed value', () => {
      const first = new Atom(1);
      const second = new Atom(2);
      const computation = vi.fn(
        (track: Track) => track(first).value + track(second).value,
      );
      const computed = new Computed(computation);

      expect(computed.value).toBe(3);
      expect(computed.value).toBe(3);
      expect(computation).toHaveBeenCalledOnce();
    });

    it('recomputes the value when a dependency changes', () => {
      const first = new Atom(1);
      const second = new Atom(2);
      const computation = vi.fn(
        (track: Track) => track(first).value + track(second).value,
      );
      const computed = new Computed(computation);

      expect(computed.value).toBe(3);

      first.value = 10;
      expect(computed.value).toBe(12);

      second.value = 20;
      expect(computed.value).toBe(30);

      expect(computation).toHaveBeenCalledTimes(3);
    });

    it('tracks only the signals that were read during the computation', () => {
      const flag = new Atom(true);
      const left = new Atom(1);
      const right = new Atom(2);
      const computation = vi.fn((track: Track) =>
        track(flag).value ? track(left).value : track(right).value,
      );
      const computed = new Computed(computation);

      expect(computed.value).toBe(1);
      expect(computation).toHaveBeenCalledOnce();

      flag.value = false;
      expect(computed.value).toBe(2);
      expect(computation).toHaveBeenCalledTimes(2);

      left.value = 100;
      expect(computed.value).toBe(2);
      expect(computation).toHaveBeenCalledTimes(2);

      right.value = 3;
      expect(computed.value).toBe(3);
      expect(computation).toHaveBeenCalledTimes(3);
    });

    it('follows dependencies through nested computed signals', () => {
      const base = new Atom(1);
      const doubled = new Computed((track) => track(base).value * 2);
      const plusOne = new Computed((track) => track(doubled).value + 1);

      expect(plusOne.value).toBe(3);

      base.value = 2;
      expect(plusOne.value).toBe(5);

      base.value = 3;
      expect(plusOne.value).toBe(7);
    });
  });

  describe('get version()', () => {
    it('returns the global version until the value is read', () => {
      const computed = new Computed(() => 1);
      expect(computed.version).toBe(globalVersion);
    });

    it('keeps the initial version even after the value is read', () => {
      const computed = new Computed(() => 1);
      const version = computed.version;

      computed.value;
      expect(computed.version).toBe(version);
    });

    it('increments the version when the dependent signal changes', () => {
      const first = new Atom(1);
      const second = new Atom(2);
      const computed = new Computed(
        (track) => track(first).value + track(second).value,
      );

      computed.value;

      let version = computed.version;
      first.value = 10;
      expect(computed.version).toBeGreaterThan(version);

      version = computed.version;
      second.value = 20;
      expect(computed.version).toBeGreaterThan(version);
    });

    it('does not change when an unrelated signal changes', () => {
      const dependency = new Atom(1);
      const unrelated = new Atom(2);
      const computed = new Computed((track) => track(dependency).value);

      computed.value;
      const version = computed.version;

      unrelated.value = 3;
      expect(computed.version).toBe(version);

      dependency.value = 4;
      expect(computed.version).toBeGreaterThan(version);
    });

    it('changes even when the computed value stays the same', () => {
      const source = new Atom(1);
      const computed = new Computed((track) => track(source).value % 2);

      expect(computed.value).toBe(1);
      const version = computed.version;

      source.value = 3;
      expect(computed.value).toBe(1);
      expect(computed.version).toBeGreaterThan(version);
    });
  });

  describe('subscribe()', () => {
    it('does not invoke the callback before the value has been read', () => {
      const source = new Atom(1);
      const computed = new Computed((track) => track(source).value * 2);
      const callback = vi.fn();

      computed.subscribe(callback);
      source.value = 2;

      expect(callback).not.toHaveBeenCalled();
    });

    it('invokes the callback when a dependency changes after the value is read', () => {
      const source = new Atom(1);
      const computed = new Computed((track) => track(source).value * 2);
      const callback = vi.fn();

      computed.subscribe(callback);
      computed.value;
      expect(callback).not.toHaveBeenCalled();

      source.value = 2;

      expect(callback).toHaveBeenCalledOnce();
      expect(callback).toHaveBeenLastCalledWith({
        source,
        path: null,
        oldValue: 1,
        newValue: 2,
      });
      expect(computed.value).toBe(4);
    });

    it('invokes the callback when a dependency changes after subscribing to a read value', () => {
      const source = new Atom(1);
      const computed = new Computed((track) => track(source).value * 2);
      const callback = vi.fn();

      computed.value;
      computed.subscribe(callback);
      source.value = 2;

      expect(callback).toHaveBeenCalledOnce();
    });

    it('invokes the callback for each dependency update', () => {
      const first = new Atom(1);
      const second = new Atom(2);
      const computed = new Computed(
        (track) => track(first).value + track(second).value,
      );
      const callback = vi.fn();

      computed.value;
      computed.subscribe(callback);

      first.value = 10;
      expect(callback).toHaveBeenCalledOnce();
      expect(callback).toHaveBeenLastCalledWith({
        source: first,
        path: null,
        oldValue: 1,
        newValue: 10,
      });

      second.value = 20;
      expect(callback).toHaveBeenCalledTimes(2);
      expect(callback).toHaveBeenLastCalledWith({
        source: second,
        path: null,
        oldValue: 2,
        newValue: 20,
      });
    });

    it('invokes the callback only once when the same signal is read multiple times', () => {
      const source = new Atom(1);
      const computed = new Computed(
        (track) => track(source).value + track(source).value,
      );
      const callback = vi.fn();

      computed.value;
      computed.subscribe(callback);
      source.value = 2;

      expect(callback).toHaveBeenCalledOnce();
    });

    it('does not invoke the callback when a signal that was not read changes', () => {
      const tracked = new Atom(1);
      const untracked = new Atom(2);
      const computed = new Computed((track) => track(tracked).value);
      const callback = vi.fn();

      computed.value;
      computed.subscribe(callback);
      untracked.value = 3;

      expect(callback).not.toHaveBeenCalled();
    });

    it('switches subscriptions to the dependencies of the latest computation', () => {
      const flag = new Atom(true);
      const left = new Atom(1);
      const right = new Atom(2);
      const computed = new Computed((track) =>
        track(flag).value ? track(left).value : track(right).value,
      );
      const callback = vi.fn();

      computed.value;
      computed.subscribe(callback);
      flag.value = false;
      expect(callback).toHaveBeenCalledTimes(1);

      computed.value;
      left.value = 10;
      expect(callback).toHaveBeenCalledTimes(1);

      right.value = 20;
      expect(callback).toHaveBeenCalledTimes(2);
      expect(callback).toHaveBeenLastCalledWith({
        source: right,
        path: null,
        oldValue: 2,
        newValue: 20,
      });
    });

    it('may invoke the callback from a stale dependency before recomputing', () => {
      const flag = new Atom(true);
      const left = new Atom(1);
      const right = new Atom(2);
      const computed = new Computed((track) =>
        track(flag).value ? track(left).value : track(right).value,
      );
      const callback = vi.fn();

      computed.value;
      computed.subscribe(callback);
      flag.value = false;
      left.value = 10;
      expect(callback).toHaveBeenCalledTimes(2);

      computed.value;
      left.value = 20;
      expect(callback).toHaveBeenCalledTimes(2);
    });

    it('follows dependencies through nested computed signals', () => {
      const base = new Atom(1);
      const doubled = new Computed((track) => track(base).value * 2);
      const plusOne = new Computed((track) => track(doubled).value + 1);
      const callback = vi.fn();

      plusOne.value;
      plusOne.subscribe(callback);
      base.value = 2;

      expect(callback).toHaveBeenCalledOnce();
      expect(callback).toHaveBeenLastCalledWith({
        source: base,
        path: null,
        oldValue: 1,
        newValue: 2,
      });
      expect(plusOne.value).toBe(5);
    });

    it('stops invoking the callback after unsubscribe', () => {
      const source = new Atom(1);
      const computed = new Computed((track) => track(source).value * 2);
      const callback = vi.fn();

      computed.value;
      computed.subscribe(callback)();
      source.value = 2;

      expect(callback).not.toHaveBeenCalled();
      expect(computed.value).toBe(4);
    });

    it('stops invoking the callback after unsubscribe from a nested computed signal', () => {
      const base = new Atom(1);
      const doubled = new Computed((track) => track(base).value * 2);
      const plusOne = new Computed((track) => track(doubled).value + 1);
      const callback = vi.fn();

      plusOne.value;
      plusOne.subscribe(callback)();
      base.value = 2;

      expect(callback).not.toHaveBeenCalled();
    });
  });
});
