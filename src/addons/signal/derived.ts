import {
  type InvalidationCallback,
  Signal,
  type Unsubscribe,
} from './signal.js';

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
  private _memoizedResult: TResult | null;
  private _memoizedVersion;

  constructor(
    derivation: (...values: UnwrapSignals<TDependencies>) => TResult,
    dependencies: TDependencies,
    initialResult: TResult | null = null,
    initialVersion = -1, // -1 indicates an uninitialized signal.
  ) {
    super();
    this._derivation = derivation;
    this._dependencies = dependencies;
    this._memoizedResult = initialResult;
    this._memoizedVersion = initialVersion;
  }

  get value(): TResult {
    const currentVersion = this.version;
    if (this._memoizedVersion < currentVersion) {
      const derivation = this._derivation;
      this._memoizedResult = derivation(
        ...(this._dependencies.map(
          (dependency) => dependency.value,
        ) as UnwrapSignals<TDependencies>),
      );
      this._memoizedVersion = currentVersion;
    }
    return this._memoizedResult!;
  }

  get version(): number {
    let version = 0;
    for (const dependency of this._dependencies) {
      version += dependency.version;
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
