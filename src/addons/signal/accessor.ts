import { WritableSignal } from './signal.js';

export class Accessor<T> extends WritableSignal<T> {
  private readonly _getter: () => T;
  private readonly _setter: (value: T) => void;

  constructor(getter: () => T, setter: (value: T) => void) {
    super();
    this._getter = getter;
    this._setter = setter;
  }

  read(): T {
    const get = this._getter;
    return get();
  }

  write(value: T): void {
    const set = this._setter;
    set(value);
  }
}
