import {
  type InvalidationCallback,
  type ReadableSignal,
  Signal,
  type Unsubscribe,
} from './signal.js';

export class Shallow<T> extends Signal<T> {
  private readonly _signal: ReadableSignal<T>;

  constructor(signal: ReadableSignal<T>) {
    super();
    this._signal = signal;
  }

  get value(): T {
    return this._signal.read();
  }

  get version(): number {
    return this._signal.version;
  }

  subscribe(callback: InvalidationCallback): Unsubscribe {
    return this._signal.subscribe((event) => {
      if (event.path === null) {
        callback(event);
      }
    });
  }
}
