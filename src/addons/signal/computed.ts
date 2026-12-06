import { LinkedList } from './linked-list.js';
import {
  globalVersion,
  type InvalidationCallback,
  Signal,
  type Unsubscribe,
} from './signal.js';

const NO_RESULT = Symbol();
const NO_SOURCES = new Set<Signal<unknown>>();

export class Computed<T> extends Signal<T> {
  private readonly _computation: (
    track: <S extends Signal<any>>(signal: S) => S,
  ) => T;
  private readonly _trackers = new LinkedList<
    (sources: Set<Signal<unknown>>) => void
  >();
  private _sources: Set<Signal<unknown>> = NO_SOURCES;
  private _memoizedResult: T | typeof NO_RESULT = NO_RESULT;
  private _memoizedVersion: number = globalVersion;

  constructor(
    computation: (track: <S extends Signal<any>>(signal: S) => S) => T,
  ) {
    super();
    this._computation = computation;
  }

  get value(): T {
    if (
      this._memoizedResult === NO_RESULT ||
      this._memoizedVersion < this.version
    ) {
      const computation = this._computation;
      const sources = new Set<Signal<unknown>>();
      this._memoizedResult = computation((signal) => {
        sources.add(signal);
        return signal;
      });
      this._memoizedVersion = globalVersion;
      this._sources = sources;
      for (const tracker of this._trackers) {
        tracker(sources);
      }
    }
    return this._memoizedResult;
  }

  get version(): number {
    let version = this._memoizedVersion;
    for (const source of this._sources) {
      version = Math.max(version, source.version);
    }
    return version;
  }

  subscribe(callback: InvalidationCallback): Unsubscribe {
    const subscribedSources = new Map<Signal<unknown>, Unsubscribe>();
    for (const source of this._sources) {
      subscribedSources.set(source, source.subscribe(callback));
    }
    const trackerSubscription = this._trackers.add((nextSources) => {
      for (const [currentSource, unsubscribeSource] of subscribedSources) {
        if (!nextSources.has(currentSource)) {
          unsubscribeSource();
          subscribedSources.delete(currentSource);
        }
      }
      for (const nextSource of nextSources) {
        subscribedSources.getOrInsertComputed(nextSource, () =>
          nextSource.subscribe(callback),
        );
      }
    });
    return () => {
      this._trackers.delete(trackerSubscription);
      for (const unsubscribeSource of subscribedSources.values()) {
        unsubscribeSource();
      }
    };
  }
}
