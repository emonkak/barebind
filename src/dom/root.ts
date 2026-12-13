import type {
  Dispatcher,
  HostContainer,
  RenderRoot,
  UpdateHandle,
  UpdateOptions,
} from '../core/abstractions.js';
import { mount, noop, patch, unmount } from '../core/commit.js';
import { Lane } from '../core/lane.js';
import { wrap } from '../core/vnode.js';
import { ContainerPart } from './part.js';

export class DOMRoot {
  private readonly _dispatcher: Dispatcher;
  private readonly _container: HostContainer;
  private readonly _root: RenderRoot = {
    type: this,
    parent: null,
    children: [],
    level: 0,
  };
  private _version: number = 0;

  constructor(dispatcher: Dispatcher, container: HostContainer) {
    this._dispatcher = dispatcher;
    this._container = container;
  }

  render(value: unknown, options?: UpdateOptions): UpdateHandle {
    return this._dispatcher.schedule(
      {
        scope: this._root,
        pendingLanes: Lane.AllLanes,
        prepare: (dispatcher) => {
          const element = wrap(value);
          const oldChild = this._root.children[0];
          if (oldChild !== undefined) {
            const newChild = dispatcher.diff(
              oldChild,
              element,
              null,
              0,
              this._root,
            );
            const version = ++this._version;
            return () => {
              if (this._version === version) {
                patch(oldChild, newChild);
                this._root.children = [newChild];
              }
            };
          } else {
            const newChild = dispatcher.build(
              element,
              null,
              0,
              this._root,
              new ContainerPart(this._container),
            );
            const version = ++this._version;
            return () => {
              if (this._version === version) {
                mount(newChild);
                this._root.children = [newChild];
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
        scope: this._root,
        pendingLanes: Lane.AllLanes,
        prepare: () => {
          const child = this._root.children[0];
          const version = ++this._version;
          return child !== undefined
            ? () => {
                if (this._version === version) {
                  unmount(child);
                  this._root.children = [];
                }
              }
            : noop;
        },
      },
      options,
    );
  }
}
