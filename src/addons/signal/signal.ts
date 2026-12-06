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

export let globalVersion = 0;

const SignalObserver = createComponent(function SignalObserver({
  signal,
}: {
  signal: Signal<any>;
}) {
  return this.use(signal);
});

export type InvalidationCallback = (event: InvalidationEvent) => void;

export interface InvalidationEvent {
  readonly source: Signal<unknown>;
  readonly path: Path;
  readonly oldValue: unknown;
  readonly newValue: unknown;
}

export type Path = { head: PropertyKey; tail: Path } | null;

export interface ReadableSignal<T> extends Signal<T> {
  commit(track?: Track): T;
  read(track?: Track): T;
}

export type Track = <S extends Signal<any>>(signal: S) => S;

export type Unsubscribe = () => void;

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

export abstract class WritableSignal<T>
  extends Signal<T>
  implements ReadableSignal<T>
{
  private _version: number = globalVersion;
  private readonly _callbacks = new LinkedList<InvalidationCallback>();

  get value(): T {
    return this.commit();
  }

  set value(newValue: T) {
    const oldValue = this.read();
    if (!is(oldValue, newValue)) {
      this.write(newValue);
      this.invalidate({
        source: this,
        path: null,
        oldValue,
        newValue,
      });
    }
  }

  get version(): number {
    return this._version;
  }

  commit(track?: Track): T {
    return this.read(track);
  }

  invalidate(event: InvalidationEvent): void {
    this._version = ++globalVersion;
    for (const callback of this._callbacks) {
      callback(event as InvalidationEvent);
    }
  }

  subscribe(callback: InvalidationCallback): Unsubscribe {
    const subscription = this._callbacks.add(callback);
    return () => {
      this._callbacks.delete(subscription);
    };
  }

  abstract read(track?: Track): T;

  abstract write(value: T): void;
}
