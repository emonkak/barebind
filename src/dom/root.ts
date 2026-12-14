import type {
  Dispatcher,
  HostContainer,
  RenderNode,
  RenderRoot,
  UpdateHandle,
  UpdateOptions,
} from '../core/abstractions.js';
import { mount, noop, patch, unmount } from '../core/commit.js';
import { Lane } from '../core/lane.js';
import { wrap } from '../core/vnode.js';
import { ContainerPart } from './part.js';

export abstract class DOMRoot implements RenderRoot {
  /** @internal */
  readonly _dispatcher: Dispatcher;
  /** @internal */
  readonly _container: HostContainer;
  /** @internal */
  _children: RenderNode[] = [];
  /** @internal */
  _version: number = 0;

  constructor(dispatcher: Dispatcher, container: HostContainer) {
    this._dispatcher = dispatcher;
    this._container = container;
  }

  get type(): object {
    return this;
  }

  get parent(): null {
    return null;
  }

  get children(): RenderNode[] {
    return this._children;
  }

  get level(): number {
    return 0;
  }

  render(value: unknown, options?: UpdateOptions): UpdateHandle {
    return this._dispatcher.schedule(
      {
        scope: this,
        pendingLanes: Lane.AllLanes,
        prepare: (dispatcher) => {
          const element = wrap(value);
          const oldChild = this._children[0];
          if (oldChild !== undefined) {
            const newChild = dispatcher.diff(oldChild, element, null, 0, this);
            const version = ++this._version;
            return () => {
              if (this._version === version) {
                patch(oldChild, newChild);
                this._children = [newChild];
              }
            };
          } else {
            const newChild = dispatcher.build(
              new ContainerPart(this._container),
              element,
              null,
              0,
              this,
            );
            const version = ++this._version;
            return () => {
              if (this._version === version) {
                mount(newChild);
                this._children = [newChild];
              }
            };
          }
        },
      },
      options,
    );
  }

  unmount(options?: UpdateOptions): UpdateHandle {
    return this._dispatcher.schedule(
      {
        scope: this,
        pendingLanes: Lane.AllLanes,
        prepare: () => {
          const child = this._children[0];
          const version = ++this._version;
          return child !== undefined
            ? () => {
                if (this._version === version) {
                  unmount(child);
                  this._children = [];
                }
              }
            : noop;
        },
      },
      options,
    );
  }
}

export function createRoot(
  dispatcher: Dispatcher,
  container: HostContainer,
): DOMRoot {
  type Constructor<T extends abstract new (...args: any) => any> = new (
    ...args: ConstructorParameters<T>
  ) => InstanceType<T>;
  return new (DOMRoot as Constructor<typeof DOMRoot>)(dispatcher, container);
}
