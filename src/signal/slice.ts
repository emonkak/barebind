import { type InvalidationEvent, WritableSignal } from './signal.js';

const FLAG_NEEDS_COMMIT /*          */ = 0b0000000001;
const FLAG_PENDING_VALUE /*         */ = 0b0000000010;
const FLAG_DIRTY_VALUE /*           */ = 0b0000000011;
const FLAG_MEMOIZED_VALUE /*        */ = 0b0000000100;
const FLAG_DATA_DESCRIPTOR /*       */ = 0b0000001000;
const FLAG_READABLE_DESCRIPTOR /*   */ = 0b0000010000;
const FLAG_WRITABLE_DESCRIPTOR /*   */ = 0b0000100000;
const FLAG_READ_WRITE_DESCRIPTOR /* */ = 0b0000110000;
const FLAG_CONFIGURABLE_PROPERTY /* */ = 0b0001000000;
const FLAG_ENUMERABLE_PROPERTY /*   */ = 0b0010000000;
const FLAG_ADDED_PROPERTY /*        */ = 0b0100000000;
const FLAG_DYNAMIC_PROPERTY /*      */ = 0b0111111000;
const FLAG_DELETED_PROPERTY /*      */ = 0b1000000000;

const COMMIT_TAG = Symbol();
const READ_TAG = Symbol();

type Get<T, K extends keyof T, P = PropertyKey> = P extends keyof T
  ? K extends P
    ? T[K] | undefined
    : T[K]
  : T[K];

type NonPrimitive<T> = Exclude<T, Primitive>;

type NormalizedKey = string | symbol;

type Primitive = bigint | string | number | symbol | null | undefined;

interface SliceDescriptor<T> {
  value: T | undefined;
  get?: (() => T) | undefined;
  set?: ((value: T) => void) | undefined;
  context?: object;
}

export class Slice<T> extends WritableSignal<T> {
  private readonly _descriptor: SliceDescriptor<T>;
  private readonly _key: NormalizedKey | null;
  private _parent: Slice<unknown> | null;
  /** @internal */
  _children: Map<NormalizedKey, Slice<unknown>> | undefined;
  /** @internal */
  _sources: Map<Slice<unknown>, number> | undefined;
  /** @internal */
  _targets: Set<Slice<unknown>> | undefined;
  /** @internal */
  _flags: number;

  static from<T>(value: T): Slice<T> {
    return new Slice(
      { value },
      null,
      null,
      FLAG_DATA_DESCRIPTOR | FLAG_READ_WRITE_DESCRIPTOR,
    );
  }

  constructor(
    descriptor: SliceDescriptor<T>,
    key: NormalizedKey | null,
    parent: Slice<any> | null,
    flags: number,
  ) {
    super();
    this._descriptor = descriptor;
    this._key = key;
    this._parent = parent;
    this._flags = flags;
  }

  override commit(): T {
    let value = this.read();
    if (this._flags & FLAG_NEEDS_COMMIT) {
      value = shallowClone(value);
      for (const [key, child] of this._children!.entries()) {
        if (child._flags & FLAG_DELETED_PROPERTY) {
          delete (value as any)[key];
        } else if (child._flags & FLAG_PENDING_VALUE) {
          (value as any)[key] = child.commit();
          child._flags &= ~FLAG_PENDING_VALUE;
        }
      }
      this.write(value);
      this._flags &= ~FLAG_NEEDS_COMMIT;
    }
    return value;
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
    });
    parent._flags |= FLAG_DIRTY_VALUE;
    this._flags |= FLAG_DELETED_PROPERTY;
  }

  get<K extends keyof NonPrimitive<T>>(
    key: K,
  ): T extends object ? Slice<Get<NonPrimitive<T>, K>> : undefined;
  get<K extends PropertyKey>(
    key: string extends K ? K : never,
  ): T extends object ? Slice<unknown> : undefined;
  get(key: PropertyKey): Slice<any> | undefined {
    const value = this.read();
    return isNonPrimitive(value)
      ? getChild(this, value, normalizeKey(key))
      : undefined;
  }

  override invalidate(event: InvalidationEvent): void {
    super.invalidate(event);
    if (event.path === null) {
      const children = this._children;
      if (children !== undefined) {
        for (const child of children.values()) {
          child._parent = null;
        }
        children.clear();
      }
    }
    if (event.source === this) {
      this._flags |= FLAG_PENDING_VALUE;
      this._flags &= ~(FLAG_NEEDS_COMMIT | FLAG_DELETED_PROPERTY);
    }
    if (event.source === this || event.path !== null) {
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
    const targets = this._targets;
    if (targets !== undefined) {
      const transferredEvent: InvalidationEvent = {
        source: event.source,
        path: null,
        oldValue: event.oldValue,
        newValue: event.newValue,
      };
      for (const target of targets) {
        target.invalidate(transferredEvent);
        target._flags &= ~FLAG_MEMOIZED_VALUE;
      }
    }
  }

  read(): T {
    const descriptor = this._descriptor;
    const flags = this._flags;
    if (!(flags & FLAG_READABLE_DESCRIPTOR)) {
      return undefined as T;
    }
    if (!(flags & (FLAG_MEMOIZED_VALUE | FLAG_DATA_DESCRIPTOR))) {
      const revokes: (() => void)[] = [];
      const version = this.version;
      const context = createProxy(
        this._parent!,
        descriptor.context!,
        revokes,
        (source) => {
          if (source !== this) {
            (this._sources ??= new Map()).set(source, version);
          }
          return source;
        },
      );
      try {
        descriptor.value = finalize(descriptor.get!.call(context));
      } finally {
        callEach(revokes);
      }
      reconcileSources(this as Slice<unknown>, version);
      this._flags |= FLAG_MEMOIZED_VALUE;
    }
    return descriptor.value!;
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
      const context = createProxy(this._parent!, descriptor.context!, revokes);
      try {
        descriptor.set!.call(context, newValue);
      } finally {
        callEach(revokes);
      }
    }
  }
}

export function commit<T>(value: T): T {
  return (value as any)?.[COMMIT_TAG] ?? value;
}

export function read<T>(value: T): T {
  return (value as any)?.[READ_TAG] ?? value;
}

function callEach(fs: (() => void)[]): void {
  for (const f of fs) {
    f();
  }
}

function createProxy<T>(
  parent: Slice<T>,
  target: T & object,
  revokes: (() => void)[],
  track: (source: Slice<unknown>) => Slice<unknown> = identity,
): T & object {
  const { proxy, revoke } = Proxy.revocable(target, {
    deleteProperty(target, key) {
      const child = track(getChild(parent, target, key));
      child.delete();
      return true;
    },
    get(target, key) {
      if (key === COMMIT_TAG) {
        return parent.commit();
      }
      if (key === READ_TAG) {
        return target;
      }
      const child = track(getChild(parent, target, key));
      if (child._flags & FLAG_DELETED_PROPERTY) {
        return undefined;
      }
      if (child._flags & FLAG_ENUMERABLE_PROPERTY) {
        const value = child.read();
        return isNonPrimitive(value)
          ? createProxy(child, value, revokes)
          : value;
      }
      return child.commit();
    },
    getOwnPropertyDescriptor(target, key) {
      const child = track(getChild(parent, target, key));
      if (child._flags & FLAG_ADDED_PROPERTY) {
        const value = child.commit();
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
      const child = track(getChild(parent, target, key));
      child.value = finalize(value);
      return true;
    },
    has(target, key) {
      const child = parent._children?.get(key);
      return child !== undefined
        ? !(track(child)._flags & FLAG_DELETED_PROPERTY)
        : Reflect.has(target, key);
    },
    ownKeys(target) {
      const baseKeys = Reflect.ownKeys(target);
      if (parent._children !== undefined) {
        const deletedKeys: NormalizedKey[] = [];
        const addedKeys: NormalizedKey[] = [];
        for (const [key, child] of parent._children.entries()) {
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
    const rawValue = (value as any)[COMMIT_TAG] as T | undefined;
    if (rawValue !== undefined) {
      value = rawValue;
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
  parent: Slice<T>,
  context: T & object,
  key: NormalizedKey,
): Slice<unknown> {
  return (parent._children ??= new Map()).getOrInsertComputed(key, (key) => {
    const rawDescriptor = getPropertyDescriptor(context, key);
    if (rawDescriptor === undefined) {
      return new Slice<unknown>(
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
            value: undefined,
            get: rawDescriptor.get,
            set: rawDescriptor.set,
            context,
          };
    return new Slice(descriptor, key, parent, flags);
  });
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

function reconcileSources(
  target: Slice<unknown>,
  expectedVersion: number,
): void {
  const sources = target._sources;
  if (sources !== undefined) {
    for (const [source, version] of sources) {
      if (version >= expectedVersion) {
        (source._targets ??= new Set()).add(target);
      } else {
        source._targets!.delete(target);
        sources.delete(source);
      }
    }
  }
}

function shallowClone<T>(target: T): T {
  return Array.isArray(target)
    ? (target.slice() as T)
    : Object.create(
        Object.getPrototypeOf(target),
        Object.getOwnPropertyDescriptors(target),
      );
}
