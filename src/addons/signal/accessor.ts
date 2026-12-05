import { WritableSignal } from './signal.js';

export class Accessor<
  TValue,
  TContext = undefined,
> extends WritableSignal<TValue> {
  private readonly _get: (this: TContext) => TValue;
  private readonly _set: (this: TContext, value: TValue) => void;
  private readonly _context: TContext;

  constructor(
    get: (this: TContext) => TValue,
    set: (this: TContext, value: TValue) => void,
    context: TContext,
  );
  constructor(
    get: (this: undefined) => TValue,
    set: (this: undefined, value: TValue) => void,
  );
  constructor(
    get: (this: TContext) => TValue,
    set: (this: TContext, value: TValue) => void,
    context?: TContext,
  ) {
    super();
    this._get = get;
    this._set = set;
    this._context = context!;
  }

  read(): TValue {
    return this._get.call(this._context);
  }

  write(value: TValue): void {
    this._set.call(this._context, value);
  }
}
