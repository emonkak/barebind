import { LinkedList } from './linked-list.js';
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
  private readonly _trackers = new LinkedList<
    (dependencies: Set<Signal<unknown>>) => void
  >();
  private _dependencies: Set<Signal<unknown>> = NO_DEPENDENCIES;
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
      this._dependencies = dependencies;
      for (const tracker of this._trackers) {
        tracker(dependencies);
      }
    }
    return this._memoizedResult;
  }

  get version(): number {
    let version = this._memoizedVersion;
    for (const dependency of this._dependencies) {
      version = Math.max(version, dependency.version);
    }
    return version;
  }

  subscribe(callback: InvalidationCallback): Unsubscribe {
    const subscribedDependencies = new Map<Signal<unknown>, Unsubscribe>();
    for (const dependency of this._dependencies) {
      subscribedDependencies.set(dependency, dependency.subscribe(callback));
    }
    const trackerSubscription = this._trackers.add((nextDependencies) => {
      for (const [
        currentDependency,
        unsubscribeDependency,
      ] of subscribedDependencies) {
        if (!nextDependencies.has(currentDependency)) {
          unsubscribeDependency();
          subscribedDependencies.delete(currentDependency);
        }
      }
      for (const nextDependency of nextDependencies) {
        subscribedDependencies.getOrInsertComputed(nextDependency, () =>
          nextDependency.subscribe(callback),
        );
      }
    });
    return () => {
      this._trackers.delete(trackerSubscription);
      for (const unsubscribeDependency of subscribedDependencies.values()) {
        unsubscribeDependency();
      }
    };
  }
}
