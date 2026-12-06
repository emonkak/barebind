import { Atom } from './atom.js';
import {
  globalVersion,
  type InvalidationCallback,
  type ReadableSignal,
  Signal,
  type Track,
  type Unsubscribe,
} from './signal.js';

const NO_DEPENDENCIES = new Set<Signal<unknown>>();
const NO_RESULT = Symbol();

export class Computed<T> extends Signal<T> {
  private readonly _computation: (track: Track) => T;
  private readonly _dependencies: Atom<Set<Signal<unknown>>> = new Atom(
    NO_DEPENDENCIES,
  );
  private _memoizedResult: T | typeof NO_RESULT = NO_RESULT;
  private _memoizedVersion: number = globalVersion;

  static track<T>(signal: ReadableSignal<T>): Computed<T> {
    return new Computed((track) => track(signal).commit(track));
  }

  constructor(computation: (track: Track) => T) {
    super();
    this._computation = computation;
  }

  get value(): T {
    if (
      this._memoizedResult === NO_RESULT ||
      this._memoizedVersion < this.version
    ) {
      const computation = this._computation;
      const dependencies = new Set<Signal<unknown>>();
      this._memoizedResult = computation((signal) => {
        dependencies.add(signal);
        return signal;
      });
      this._memoizedVersion = globalVersion;
      this._dependencies.value = dependencies;
    }
    return this._memoizedResult;
  }

  get version(): number {
    let version = this._memoizedVersion;
    for (const dependency of this._dependencies.value) {
      version = Math.max(version, dependency.version);
    }
    return version;
  }

  subscribe(callback: InvalidationCallback): Unsubscribe {
    const dependencies = this._dependencies;
    const innerSubscriptions = new Map<Signal<unknown>, Unsubscribe>();
    for (const dependency of dependencies.value) {
      innerSubscriptions.set(dependency, dependency.subscribe(callback));
    }
    const outerSubscription = dependencies.subscribe(() => {
      const nextDependencies = dependencies.value;
      for (const [currentDependency, innerSubscription] of innerSubscriptions) {
        if (!nextDependencies.has(currentDependency)) {
          innerSubscription();
          innerSubscriptions.delete(currentDependency);
        }
      }
      for (const nextDependency of nextDependencies) {
        innerSubscriptions.getOrInsertComputed(nextDependency, () =>
          nextDependency.subscribe(callback),
        );
      }
    });
    return () => {
      outerSubscription();
      for (const innerSubscription of innerSubscriptions.values()) {
        innerSubscription();
      }
    };
  }
}
