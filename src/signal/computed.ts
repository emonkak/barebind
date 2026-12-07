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
  private readonly _computation: (get: <T>(signal: Signal<T>) => T) => T;
  private readonly _trackers = new LinkedList<
    (sources: Set<Signal<unknown>>) => void
  >();
  private _sources: Set<Signal<unknown>> = NO_SOURCES;
  private _result: T | typeof NO_RESULT = NO_RESULT;
  private _version: number = globalVersion;

  constructor(computation: (get: <T>(signal: Signal<T>) => T) => T) {
    super();
    this._computation = computation;
  }

  get value(): T {
    const currentVersion = this.version;
    if (this._result === NO_RESULT || this._version < currentVersion) {
      const computation = this._computation;
      const sources = new Set<Signal<unknown>>();
      this._result = computation((signal) => {
        sources.add(signal);
        return signal.value;
      });
      this._version = currentVersion;
      this._sources = sources;
      for (const tracker of this._trackers) {
        tracker(sources);
      }
    }
    return this._result;
  }

  get version(): number {
    let version = this._version;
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
