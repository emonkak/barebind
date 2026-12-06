import { is } from '../../compare.js';
import { Computed } from './computed.js';
import {
  type InvalidationCallback,
  type InvalidationEvent,
  Signal,
  type Unsubscribe,
  WritableSignal,
} from './signal.js';

const FLAG_NEEDS_COMMIT /*          */ = 0b000000001;
const FLAG_PENDING_VALUE /*         */ = 0b000000010;
const FLAG_DIRTY_VALUE /*           */ = 0b000000011;
const FLAG_DATA_DESCRIPTOR /*       */ = 0b000000100;
const FLAG_READABLE_DESCRIPTOR /*   */ = 0b000001000;
const FLAG_WRITABLE_DESCRIPTOR /*   */ = 0b000010000;
const FLAG_READ_WRITE_DESCRIPTOR /* */ = 0b000011000;
const FLAG_CONFIGURABLE_PROPERTY /* */ = 0b000100000;
const FLAG_ENUMERABLE_PROPERTY /*   */ = 0b001000000;
const FLAG_ADDED_PROPERTY /*        */ = 0b010000000;
const FLAG_DYNAMIC_PROPERTY /*      */ = 0b011111100;
const FLAG_DELETED_PROPERTY /*      */ = 0b100000000;

const UNWRAP_TAG = Symbol();

interface CursorDescriptor<T> {
  value?: T | undefined;
  get?: (() => T) | undefined;
  set?: ((value: T) => void) | undefined;
  context?: object;
}

type Get<T, K extends keyof T, P = PropertyKey> = P extends keyof T
  ? K extends P
    ? T[K] | undefined
    : T[K]
  : T[K];

type NonPrimitive<T> = Exclude<T, Primitive>;

type NormalizedKey = string | symbol;

type Primitive = bigint | string | number | symbol | null | undefined;

export class Cursor<T> extends WritableSignal<T> {
  private readonly _descriptor: CursorDescriptor<T>;
  private readonly _key: NormalizedKey | null;
  private _parent: Cursor<unknown> | null;
  /** @internal */
  _flags: number;
  /** @internal */
  _children: Map<NormalizedKey, Cursor<unknown>> | undefined;

  static of<T>(value: T): Cursor<T> {
    return new Cursor(
      { value },
      null,
      null,
      FLAG_DATA_DESCRIPTOR | FLAG_READ_WRITE_DESCRIPTOR,
    );
  }

  constructor(
    descriptor: CursorDescriptor<T>,
    key: NormalizedKey | null,
    parent: Cursor<any> | null,
    flags: number,
  ) {
    super();
    this._descriptor = descriptor;
    this._key = key;
    this._parent = parent;
    this._flags = flags;
  }

  override get value(): T {
    return commit(this);
  }

  override set value(newValue: T) {
    const oldValue = this.read();
    if (!is(oldValue, newValue)) {
      this.write(newValue);
      this.invalidate({
        source: this,
        path: null,
        oldValue,
        newValue,
      });
      if (this._children !== undefined) {
        for (const child of this._children.values()) {
          child._parent = null;
        }
        this._children.clear();
      }
      this._flags |= FLAG_PENDING_VALUE;
      this._flags &= ~(FLAG_NEEDS_COMMIT | FLAG_DELETED_PROPERTY);
    }
  }

  asAutoTracked(): Signal<T> {
    return new Computed((track) => commit(track(this), track));
  }

  asShallow(): Signal<T> {
    return new Shallow(this);
  }

  delete(): void {
    const key = this._key;
    const flags = this._flags;
    if (!(flags & FLAG_CONFIGURABLE_PROPERTY)) {
      throw new TypeError(`Cannot delete property '${String(key)}'`);
    }
    const parent = this._parent!;
    parent.invalidate({
      source: this,
      path: { head: key!, tail: null },
      oldValue: this.read(),
      newValue: undefined,
    });
    parent._flags |= FLAG_DIRTY_VALUE;
    this._flags |= FLAG_DELETED_PROPERTY;
  }

  get<K extends keyof NonPrimitive<T>>(
    key: K,
  ): T extends object ? Cursor<Get<NonPrimitive<T>, K>> : undefined;
  get<K extends PropertyKey>(
    key: string extends K ? K : never,
  ): T extends object ? Cursor<unknown> : undefined;
  get(key: PropertyKey): Cursor<any> | undefined {
    const value = this.read();
    return isNonPrimitive(value)
      ? getChild(this, value, normalizeKey(key))
      : undefined;
  }

  override invalidate(event: InvalidationEvent): void {
    super.invalidate(event);
    const parent = this._parent;
    if (parent !== null) {
      parent.invalidate({
        source: event.source,
        path: { head: this._key!, tail: event.path },
        oldValue: event.oldValue,
        newValue: event.newValue,
      });
      parent._flags |= FLAG_DIRTY_VALUE;
    }
  }

  read(track?: <S extends Signal<T>>(signal: S) => S): T {
    const descriptor = this._descriptor;
    const flags = this._flags;
    if (!(flags & FLAG_READABLE_DESCRIPTOR)) {
      return undefined as T;
    }
    if (flags & FLAG_DATA_DESCRIPTOR) {
      return descriptor.value!;
    } else {
      const revokes: (() => void)[] = [];
      const proxy = createProxy(
        this._parent!,
        descriptor.context!,
        revokes,
        track,
      );
      try {
        return finalize(descriptor.get!.call(proxy));
      } finally {
        callEach(revokes);
      }
    }
  }

  scope<TReturn>(callback: (value: T) => TReturn): TReturn {
    const value = this.read();
    if (isNonPrimitive(value)) {
      const revokes: (() => void)[] = [];
      const proxy = createProxy(this, value, revokes);
      try {
        return finalize(callback(proxy));
      } finally {
        callEach(revokes);
      }
    } else {
      return callback(value);
    }
  }

  write(newValue: T): void {
    const descriptor = this._descriptor;
    const flags = this._flags;
    if (!(flags & FLAG_WRITABLE_DESCRIPTOR)) {
      throw new TypeError(
        `Cannot assign to read only property '${String(this._key)}'`,
      );
    }
    if (flags & FLAG_DATA_DESCRIPTOR) {
      descriptor.value = newValue;
    } else {
      const revokes: (() => void)[] = [];
      const proxy = createProxy(this._parent!, descriptor.context!, revokes);
      try {
        descriptor.set!.call(proxy, newValue);
      } finally {
        callEach(revokes);
      }
    }
  }
}

class Shallow<T> extends Signal<T> {
  private readonly _cursor: Cursor<T>;

  constructor(cursor: Cursor<T>) {
    super();
    this._cursor = cursor;
  }

  get value(): T {
    return this._cursor.read();
  }

  get version(): number {
    return this._cursor.version;
  }

  subscribe(callback: InvalidationCallback): Unsubscribe {
    return this._cursor.subscribe((event) => {
      if (event.path === null) {
        callback(event);
      }
    });
  }
}

export function unwrap<T>(value: T): T {
  return (value as any)?.[UNWRAP_TAG] ?? value;
}

function callEach(fs: (() => void)[]): void {
  for (const f of fs) {
    f();
  }
}

function commit<T>(
  cursor: Cursor<T>,
  track?: <S extends Signal<any>>(signal: S) => S,
): T {
  let value = cursor.read(track);
  if (cursor._flags & FLAG_NEEDS_COMMIT) {
    value = shallowClone(value);
    for (const [key, child] of cursor._children!.entries()) {
      if (child._flags & FLAG_DELETED_PROPERTY) {
        delete (value as any)[key];
      } else if (child._flags & FLAG_PENDING_VALUE) {
        (value as any)[key] = commit(child);
        child._flags &= ~FLAG_PENDING_VALUE;
      }
    }
    cursor.write(value);
    cursor._flags &= ~FLAG_NEEDS_COMMIT;
  }
  return value;
}

function createProxy<T>(
  cursor: Cursor<T>,
  target: T & object,
  revokes: (() => void)[],
  track: <S extends Signal<any>>(signal: S) => S = identity,
): T {
  const { proxy, revoke } = Proxy.revocable(target, {
    deleteProperty(target, key) {
      const child = track(getChild(cursor, target, key));
      child.delete();
      return true;
    },
    get(target, key) {
      if (key === UNWRAP_TAG) {
        return commit(cursor);
      }
      const child = track(getChild(cursor, target, key));
      if (child._flags & FLAG_DELETED_PROPERTY) {
        return undefined;
      }
      if (child._flags & FLAG_ENUMERABLE_PROPERTY) {
        const value = child.read();
        return isNonPrimitive(value)
          ? createProxy(child, value, revokes)
          : value;
      }
      return commit(child);
    },
    getOwnPropertyDescriptor(target, key) {
      const child = track(getChild(cursor, target, key));
      if (child._flags & FLAG_ADDED_PROPERTY) {
        const value = child.read();
        return {
          value,
          writable: true,
          enumerable: true,
          configurable: true,
        };
      }
      if (child._flags & FLAG_DELETED_PROPERTY) {
        return undefined;
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
    set(target, key, value) {
      const child = track(getChild(cursor, target, key));
      child.value = finalize(value);
      return true;
    },
    has(target, key) {
      if (key === UNWRAP_TAG) {
        return true;
      }
      const child = cursor._children?.get(key);
      return child !== undefined
        ? !(track(child)._flags & FLAG_DELETED_PROPERTY)
        : Reflect.has(target, key);
    },
    ownKeys(target) {
      const baseKeys = Reflect.ownKeys(target);
      if (cursor._children !== undefined) {
        const deletedKeys: NormalizedKey[] = [];
        const addedKeys: NormalizedKey[] = [];
        for (const [key, child] of cursor._children.entries()) {
          if (child._flags & FLAG_DELETED_PROPERTY) {
            deletedKeys.push(key);
          } else if (child._flags & FLAG_ADDED_PROPERTY) {
            addedKeys.push(key);
          }
        }
        if (deletedKeys.length > 0 || addedKeys.length > 0) {
          const derivedKeys = new Set(baseKeys);
          for (const key of deletedKeys) {
            derivedKeys.delete(key);
          }
          for (const key of addedKeys) {
            derivedKeys.add(key);
          }
          return [...derivedKeys];
        }
      }
      return baseKeys;
    },
  });
  revokes.push(revoke);
  return proxy;
}

function finalize<T>(value: T): T {
  if (isNonPrimitive(value)) {
    if (UNWRAP_TAG in value) {
      value = value[UNWRAP_TAG] as T;
    }
    for (const key of Reflect.ownKeys(value as object)) {
      const originalValue = (value as any)[key];
      const finalizedValue = finalize(originalValue);
      if (originalValue !== finalizedValue) {
        (value as any)[key] = finalizedValue;
      }
    }
  }
  return value;
}

function getChild<T>(
  parent: Cursor<T>,
  context: T & object,
  key: NormalizedKey,
): Cursor<unknown> {
  let child = parent._children?.get(key);
  if (child === undefined) {
    child = resolveChild(parent, context, key);
    parent._children ??= new Map();
    parent._children.set(key, child);
  }
  return child;
}

function getPropertyDescriptor(
  target: object,
  key: PropertyKey,
): PropertyDescriptor | undefined {
  do {
    const descriptor = Object.getOwnPropertyDescriptor(target, key);
    if (descriptor !== undefined) {
      return descriptor;
    }
    target = Object.getPrototypeOf(target);
  } while (target !== null);
  return undefined;
}

function getPropertyFlags(descriptor: PropertyDescriptor): number {
  let flags = 0;
  if ('value' in descriptor) {
    flags |= FLAG_DATA_DESCRIPTOR | FLAG_READABLE_DESCRIPTOR;
  }
  if (descriptor.get) {
    flags |= FLAG_READABLE_DESCRIPTOR;
  }
  if (descriptor.set ?? descriptor.writable) {
    flags |= FLAG_WRITABLE_DESCRIPTOR;
  }
  if (descriptor.configurable) {
    flags |= FLAG_CONFIGURABLE_PROPERTY;
  }
  if (descriptor.enumerable) {
    flags |= FLAG_ENUMERABLE_PROPERTY;
  }
  return flags;
}

function identity<T>(value: T): T {
  return value;
}

function isNonPrimitive(value: unknown): value is object {
  return (
    value !== null && (typeof value === 'object' || typeof value === 'function')
  );
}

function normalizeKey(key: PropertyKey): NormalizedKey {
  return typeof key === 'number' ? key.toString() : key;
}

function resolveChild<T>(
  parent: Cursor<T>,
  context: T & object,
  key: NormalizedKey,
): Cursor<unknown> {
  const rawDescriptor = getPropertyDescriptor(context, key);
  if (rawDescriptor === undefined) {
    return new Cursor<unknown>(
      { value: undefined },
      key,
      parent,
      FLAG_DYNAMIC_PROPERTY,
    );
  }
  const flags = getPropertyFlags(rawDescriptor);
  const descriptor =
    flags & FLAG_DATA_DESCRIPTOR
      ? { value: rawDescriptor.value }
      : {
          get: rawDescriptor.get,
          set: rawDescriptor.set,
          context,
        };
  return new Cursor(descriptor, key, parent, flags);
}

function shallowClone<T>(target: T): T {
  return Array.isArray(target)
    ? (target.slice() as T)
    : Object.create(
        Object.getPrototypeOf(target),
        Object.getOwnPropertyDescriptors(target),
      );
}
