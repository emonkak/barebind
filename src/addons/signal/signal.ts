import {
  type Bindable,
  toVElement,
  type VElement,
} from '../../abstractions.js';
import { is } from '../../compare.js';
import {
  createComponent,
  type HookObject,
  type RenderContext,
} from '../../component/stateful-component.js';
import { LinkedList } from './linked-list.js';

export type InvalidationCallback = (event: InvalidationEvent) => void;

export type InvalidationEvent<T = unknown> =
  | InvalidationEvent.DeleteEvent<T>
  | InvalidationEvent.SetEvent<T>;

export namespace InvalidationEvent {
  export interface DeleteEvent<T = unknown> {
    readonly type: 'delete';
    readonly source: Signal<T>;
    readonly path: PropertyKey[];
  }

  export interface SetEvent<T = unknown> {
    readonly type: 'set';
    readonly source: Signal<T>;
    readonly path: PropertyKey[];
    readonly oldValue: T;
    readonly newValue: T;
  }
}

export type Unsubscribe = () => void;

const SignalObserver = createComponent(function SignalObserver({
  signal,
}: {
  signal: Signal<any>;
}) {
  return this.use(signal);
});

export abstract class Signal<T> implements Bindable, HookObject<T> {
  abstract get value(): T;

  abstract get version(): number;

  [toVElement](): VElement {
    return SignalObserver({ signal: this });
  }

  abstract subscribe(callback: InvalidationCallback): Unsubscribe;

  onUse(context: RenderContext): T {
    const { value } = this;
    const snapshot = context.useMemo(() => ({ value }), [this]);

    context.useEffect(() => {
      snapshot.value = value;
    }, [this, value]);

    context.useEffect(() => {
      const checkForChanges = () => {
        if (!is(snapshot.value, this.value)) {
          context.forceUpdate();
        }
        batched = false;
      };
      let batched = true;
      queueMicrotask(checkForChanges);
      return this.subscribe(() => {
        if (!batched) {
          batched = true;
          queueMicrotask(checkForChanges);
        }
      });
    }, [this]);

    return value;
  }
}

export abstract class WritableSignal<T> extends Signal<T> {
  protected _version: number = 0;
  private readonly _callbacks = new LinkedList<InvalidationCallback>();

  get value(): T {
    return this.read();
  }

  set value(newValue: T) {
    const oldValue = this.read();
    if (!is(oldValue, newValue)) {
      this.write(newValue);
      this.invalidate({
        type: 'set',
        source: this,
        path: [],
        oldValue,
        newValue,
      });
    }
  }

  get version(): number {
    return this._version;
  }

  invalidate<T>(event: InvalidationEvent<T>): void {
    this._version++;
    for (const callback of this._callbacks) {
      callback(event as InvalidationEvent<unknown>);
    }
  }

  subscribe(callback: InvalidationCallback): Unsubscribe {
    const node = this._callbacks.append(callback);
    return () => {
      this._callbacks.delete(node);
    };
  }

  abstract read(): T;

  abstract write(value: T): void;
}
