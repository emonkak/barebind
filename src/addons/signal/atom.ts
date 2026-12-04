import { WritableSignal } from './signal.js';

export class Atom<T> extends WritableSignal<T> {
  private _value: T;

  constructor(initialValue: T) {
    super();
    this._value = initialValue;
  }

  read(): T {
    return this._value;
  }

  write(value: T): void {
    this._value = value;
  }
}
