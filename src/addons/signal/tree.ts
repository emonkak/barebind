import { Accessor } from './accessor.js';
import { Atom } from './atom.js';
import { Derived } from './derived.js';
import {
  type InvalidationCallback,
  Signal,
  type Unsubscribe,
  WritableSignal,
} from './signal.js';

const UNWRAP_TAG = Symbol();

const NO_FLAGS /*                   */ = 0;
const FLAG_NEEDS_COMMIT /*          */ = 0b0000001;
const FLAG_PENDING_VALUE /*         */ = 0b0000010;
const FLAG_DIRTY_VALUE /*           */ = 0b0000011;
const FLAG_CONFIGURABLE_PROPERTY /* */ = 0b0000100;
const FLAG_ENUMERABLE_PROPERTY /*   */ = 0b0001000;
const FLAG_WRITABLE_PROPERTY /*     */ = 0b0010000;
const FLAG_DYNAMIC_PROPERTY /*      */ = 0b0100000;
const FLAG_DELETED_PROPERTY /*      */ = 0b1000000;

type Get<T, K extends keyof T, P = PropertyKey> = P extends keyof T
  ? K extends P
    ? T[K] | undefined
    : T[K]
  : T[K];

type NonPrimitive<T> = Exclude<T, Primitive>;

type NormalizedKey = string | symbol;

type Primitive = bigint | string | number | symbol | null | undefined;

export class Tree<T> extends Signal<T> {
  /** @internal */
  _source: Signal<T>;
  /** @internal */
  _parent: Tree<unknown> | null;
  /** @internal */
  _key: NormalizedKey | null;
  /** @internal */
  _flags: number;
  /** @internal */
  _children: Map<NormalizedKey, Tree<unknown>> | null = null;

  static from<T>(value: T): Tree<T> {
    return new Tree(new Atom(value), null, null, NO_FLAGS);
  }

  constructor(
    source: Signal<T>,
    parent: Tree<any> | null,
    key: NormalizedKey | null,
    flags: number,
  ) {
    super();
    this._source = source;
    this._parent = parent;
    this._key = key;
    this._flags = flags;
  }

  get version(): number {
    return this._source.version;
  }

  get value(): T {
    return commitValue(this);
  }

  set value(newValue: T) {
    setPendingValue(this, newValue);
  }

  asShallow(): Signal<T> {
    return new Shallow(this._source);
  }

  delete(): void {
    deleteChild(this);
  }

  get<K extends keyof NonPrimitive<T>>(
    key: K,
  ): T extends object ? Tree<Get<NonPrimitive<T>, K>> : undefined;
  get(key: PropertyKey): T extends object ? Tree<never> : undefined;
  get(key: PropertyKey): Tree<any> | undefined {
    const target = this._source.value;
    return isNonPrimitive(target)
      ? getChild(this, target, normalizeKey(key))
      : undefined;
  }

  scope<TReturn>(callback: (draft: T) => TReturn): TReturn {
    const target = this._source.value;
    if (isNonPrimitive(target)) {
      const { proxy, revoke } = createDraft(this, target);
      try {
        return callback(proxy);
      } finally {
        revoke();
      }
    } else {
      return callback(target);
    }
  }

  subscribe(callback: InvalidationCallback): Unsubscribe {
    return this._source.subscribe(callback);
  }
}

export class Shallow<T> extends Signal<T> {
  private readonly _source: Signal<T>;

  constructor(source: Signal<T>) {
    super();
    this._source = source;
  }

  get value(): T {
    return this._source.value;
  }

  get version(): number {
    return this._source.version;
  }

  subscribe(callback: InvalidationCallback): Unsubscribe {
    return this._source.subscribe((event) => {
      if (event.source === this._source) {
        callback(event);
      }
    });
  }
}

export function unwrap<T>(value: T): T {
  return (value as any)?.[UNWRAP_TAG] ?? value;
}

function commitValue<T>(tree: Tree<T>): T {
  let pendingValue = tree._source.value;
  if (tree._flags & FLAG_NEEDS_COMMIT) {
    pendingValue = shallowClone(pendingValue);
    for (const [key, child] of tree._children!.entries()) {
      if (child._flags & FLAG_DELETED_PROPERTY) {
        delete (pendingValue as any)[key];
      } else if (child._flags & FLAG_PENDING_VALUE) {
        (pendingValue as any)[key] = child.value;
        child._flags &= ~FLAG_PENDING_VALUE;
      }
    }
    // SAFETY: The signal is always WritableSignal if FLAG_NEEDS_COMMIT is set.
    (tree._source as WritableSignal<T>).write(pendingValue);
    tree._flags &= ~FLAG_NEEDS_COMMIT;
  }
  return pendingValue;
}

function createDraft<T>(
  tree: Tree<T>,
  target: T & object,
  trackChild: typeof getChild = getChild,
): { proxy: T; revoke: () => void } {
  const { proxy, revoke } = Proxy.revocable(target, {
    deleteProperty(target, key) {
      const child = getChild(tree, target, key);
      const success = !!(child._flags & FLAG_CONFIGURABLE_PROPERTY);
      if (success) {
        deleteChild(child);
      }
      return success;
    },
    get(target, key, _proxyReceiver) {
      if (key === UNWRAP_TAG) {
        return commitValue(tree);
      }
      const child = trackChild(tree, target, key);
      if (child._flags & FLAG_DELETED_PROPERTY) {
        return undefined;
      }
      if (child._flags & FLAG_ENUMERABLE_PROPERTY) {
        const target = child._source.value;
        if (isNonPrimitive(target)) {
          const { proxy, revoke } = createDraft(child, target);
          revokeBatch.push(revoke);
          return proxy;
        }
      }
      return commitValue(child);
    },
    getOwnPropertyDescriptor(target, key) {
      const child = getChild(tree, target, key);
      if (child._flags & FLAG_DELETED_PROPERTY) {
        return undefined;
      }
      if (child._flags & FLAG_DYNAMIC_PROPERTY) {
        return {
          value: child._source.value,
          writable: true,
          enumerable: true,
          configurable: true,
        };
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
    set(target, key, value, _proxyReceiver) {
      const child = getChild(tree, target, key);
      const success = !!(child._flags & FLAG_WRITABLE_PROPERTY);
      if (success) {
        setPendingValue(child, finalizeValue(value));
      }
      return success;
    },
    has(target, key) {
      if (key === UNWRAP_TAG) {
        return true;
      }
      const child = tree._children?.get(key);
      return child !== undefined
        ? !(child._flags & FLAG_DELETED_PROPERTY)
        : Reflect.has(target, key);
    },
    ownKeys(target) {
      const baseKeys = Reflect.ownKeys(target);
      if (tree._children !== null) {
        const deletedKeys: NormalizedKey[] = [];
        const dynamicKeys: NormalizedKey[] = [];
        for (const [key, child] of tree._children.entries()) {
          if (child._flags & FLAG_DELETED_PROPERTY) {
            deletedKeys.push(key);
          } else if (child._flags & FLAG_DYNAMIC_PROPERTY) {
            dynamicKeys.push(key);
          }
        }
        if (deletedKeys.length > 0 || dynamicKeys.length > 0) {
          const derivedKeys = new Set(baseKeys);
          for (const key of deletedKeys) {
            derivedKeys.delete(key);
          }
          for (const key of dynamicKeys) {
            derivedKeys.add(key);
          }
          return [...derivedKeys];
        }
      }
      return baseKeys;
    },
  });
  const revokeBatch = [revoke];
  return {
    proxy,
    revoke() {
      for (const revoke of revokeBatch) {
        revoke();
      }
    },
  };
}

function deleteChild<T>(tree: Tree<T>): void {
  for (
    let parent = tree._parent, reversePath = [tree._key!];
    parent !== null;
    parent = parent._parent
  ) {
    if (parent._source instanceof WritableSignal) {
      const level = reversePath.length;
      parent._source.invalidate({
        type: 'delete',
        source: tree._source,
        get path() {
          return reversePath.slice(0, level).reverse();
        },
      });
    }
    parent._flags |= FLAG_DIRTY_VALUE;
    reversePath.push(parent._key!);
  }
  tree._flags |= FLAG_DELETED_PROPERTY;
}

function finalizeValue<T>(target: T): T {
  if (isNonPrimitive(target)) {
    if (UNWRAP_TAG in target) {
      target = target[UNWRAP_TAG] as T;
    }
    for (const key of Reflect.ownKeys(target as object)) {
      const originalValue = (target as any)[key];
      const finalizedValue = finalizeValue(originalValue);
      if (originalValue !== finalizedValue) {
        (target as any)[key] = finalizedValue;
      }
    }
  }
  return target;
}

function getChild<T>(
  tree: Tree<T>,
  target: T & object,
  key: NormalizedKey,
): Tree<unknown> {
  let child = tree._children?.get(key);
  if (child === undefined) {
    child = resolveChild(tree, target, key);
    tree._children ??= new Map();
    tree._children.set(key, child);
  }
  return child;
}

function getPropertyDescriptor(
  target: object,
  key: PropertyKey,
): PropertyDescriptor | undefined {
  let descriptor: PropertyDescriptor | undefined;
  do {
    descriptor = Object.getOwnPropertyDescriptor(target, key);
    if (descriptor !== undefined) {
      break;
    }
    target = Object.getPrototypeOf(target);
  } while (target !== null);
  return descriptor;
}

function getPropertyFlags(descriptor: PropertyDescriptor): number {
  let flags = NO_FLAGS;
  if (descriptor.configurable) {
    flags |= FLAG_CONFIGURABLE_PROPERTY;
  }
  if (descriptor.enumerable) {
    flags |= FLAG_ENUMERABLE_PROPERTY;
  }
  if (descriptor.writable) {
    flags |= FLAG_WRITABLE_PROPERTY;
  }
  return flags;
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
  tree: Tree<T>,
  target: T & object,
  key: NormalizedKey,
): Tree<unknown> {
  const descriptor = getPropertyDescriptor(target, key);

  if (descriptor === undefined) {
    return new Tree(
      new Atom<unknown>(undefined),
      tree,
      key,
      FLAG_CONFIGURABLE_PROPERTY |
        FLAG_ENUMERABLE_PROPERTY |
        FLAG_WRITABLE_PROPERTY |
        FLAG_DYNAMIC_PROPERTY,
    );
  }

  const { get, set, value } = descriptor;
  const flags = getPropertyFlags(descriptor);

  if (get !== undefined && set !== undefined) {
    return new Tree(
      new Accessor(
        () => {
          const { proxy, revoke } = createDraft(tree, target);
          try {
            return finalizeValue(get.call(proxy));
          } finally {
            revoke();
          }
        },
        (newValue) => {
          const { proxy, revoke } = createDraft(tree, target);
          try {
            set.call(proxy, finalizeValue(newValue));
          } finally {
            revoke();
          }
        },
      ),
      tree,
      key,
      flags,
    );
  }

  if (get !== undefined) {
    const dependencies: Signal<any>[] = [];
    const { proxy, revoke } = createDraft(tree, target, (tree, target, key) => {
      const child = getChild(tree, target, key);
      dependencies.push(child._source);
      return child;
    });
    try {
      const initialResult = finalizeValue(get.call(proxy));
      const initialVersion = dependencies.reduce(
        (version, dependency) => version + dependency.version,
        0,
      );
      return new Tree(
        new Derived(
          () => {
            const { proxy, revoke } = createDraft(tree, target);
            try {
              return finalizeValue(get.call(proxy));
            } finally {
              revoke();
            }
          },
          dependencies,
          initialResult,
          initialVersion,
        ),
        tree,
        key,
        flags,
      );
    } finally {
      revoke();
    }
  }

  return new Tree(new Atom(value), tree, key, flags);
}

function setPendingValue<T>(tree: Tree<T>, newValue: T): void {
  const { value: oldValue, version: oldVersion } = tree._source;

  // Intentionally throws a TypeError if signal is readonly (which has no
  // setter).
  (tree._source as WritableSignal<T>).value = newValue;

  if (tree._source.version > oldVersion) {
    for (
      let parent = tree._parent, reversePath = [tree._key!];
      parent !== null;
      parent = parent._parent
    ) {
      if (parent._source instanceof WritableSignal) {
        const level = reversePath.length;
        parent._source.invalidate({
          type: 'set',
          source: tree._source,
          get path() {
            return reversePath.slice(0, level).reverse();
          },
          oldValue,
          newValue,
        });
      }
      parent._flags |= FLAG_DIRTY_VALUE;
      reversePath.push(parent._key!);
    }
  }

  if (tree._children !== null) {
    for (const child of tree._children.values()) {
      child._parent = null;
    }
    tree._children.clear();
  }

  tree._flags |= FLAG_PENDING_VALUE;
  tree._flags &= ~(FLAG_NEEDS_COMMIT | FLAG_DELETED_PROPERTY);
}

function shallowClone<T>(target: T): T {
  return Array.isArray(target)
    ? (target.slice() as T)
    : Object.create(
        Object.getPrototypeOf(target),
        Object.getOwnPropertyDescriptors(target),
      );
}
