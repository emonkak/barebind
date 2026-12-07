import {
  type InvalidationCallback,
  Signal,
  type Unsubscribe,
} from './signal.js';

export class Switched<T> extends Signal<T> {
  private readonly _outer: Signal<Signal<T>>;

  constructor(outer: Signal<Signal<T>>) {
    super();
    this._outer = outer;
  }

  get value(): T {
    return this._outer.value.value;
  }

  get version(): number {
    const outer = this._outer;
    const inner = outer.value;
    return Math.max(outer.version, inner.version);
  }

  subscribe(callback: InvalidationCallback): Unsubscribe {
    const outer = this._outer;
    let inner = outer.value;
    let innerSubscription = inner.subscribe(callback);
    const outerSubscription = outer.subscribe((event) => {
      const nextInner = outer.value;
      if (nextInner !== inner) {
        innerSubscription();
        innerSubscription = nextInner.subscribe(callback);
        callback(event);
        inner = nextInner;
      }
    });
    return () => {
      outerSubscription();
      innerSubscription();
    };
  }
}
