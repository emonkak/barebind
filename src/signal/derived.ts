import {
  globalVersion,
  type InvalidationCallback,
  Signal,
  type Unsubscribe,
} from './signal.js';

const NO_RESULT = Symbol();

type UnwrapSignals<T> = {
  [K in keyof T]: T[K] extends Signal<infer V> ? V : never;
};

export class Derived<
  TResult,
  const TSoruces extends readonly Signal<any>[] = Signal<any>[],
> extends Signal<TResult> {
  private readonly _derivation: (
    ...signals: UnwrapSignals<TSoruces>
  ) => TResult;
  private readonly _sources: TSoruces;
  private _result: TResult | typeof NO_RESULT = NO_RESULT;
  private _version: number = globalVersion;

  constructor(
    derivation: (...values: UnwrapSignals<TSoruces>) => TResult,
    sources: TSoruces,
  ) {
    super();
    this._derivation = derivation;
    this._sources = sources;
  }

  get value(): TResult {
    const currentVersion = this.version;
    if (this._result === NO_RESULT || this._version < currentVersion) {
      const derivation = this._derivation;
      this._result = derivation(
        ...(this._sources.map(
          (source) => source.value,
        ) as UnwrapSignals<TSoruces>),
      );
      this._version = currentVersion;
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
    const unsubscribeFns = this._sources.map((source) =>
      source.subscribe(callback),
    );
    return () => {
      for (const unsubscribeFn of unsubscribeFns) {
        unsubscribeFn();
      }
    };
  }
}
