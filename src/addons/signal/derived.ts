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
  const TDependencies extends readonly Signal<any>[] = Signal<any>[],
> extends Signal<TResult> {
  private readonly _derivation: (
    ...signals: UnwrapSignals<TDependencies>
  ) => TResult;
  private readonly _dependencies: TDependencies;
  private _memoizedResult: TResult | typeof NO_RESULT;
  private _memoizedVersion: number;

  constructor(
    derivation: (...values: UnwrapSignals<TDependencies>) => TResult,
    dependencies: TDependencies,
    initialResult: TResult | typeof NO_RESULT = NO_RESULT,
    initialVersion: number = globalVersion,
  ) {
    super();
    this._derivation = derivation;
    this._dependencies = dependencies;
    this._memoizedResult = initialResult;
    this._memoizedVersion = initialVersion;
  }

  get value(): TResult {
    if (
      this._memoizedResult === NO_RESULT ||
      this._memoizedVersion < this.version
    ) {
      const derivation = this._derivation;
      this._memoizedResult = derivation(
        ...(this._dependencies.map(
          (dependency) => dependency.value,
        ) as UnwrapSignals<TDependencies>),
      );
      this._memoizedVersion = globalVersion;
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
    const subscriptions = this._dependencies.map((dependency) =>
      dependency.subscribe(callback),
    );
    return () => {
      for (const subscription of subscriptions) {
        subscription();
      }
    };
  }
}
