import {
  type Commit,
  createRoot,
  DOMAdapter,
  type DOMRoot,
  html,
  Runtime,
  type Update,
} from 'barebind';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Dispatcher } from '@/core/abstractions.js';

describe('Middleware', () => {
  let runtime: Runtime;
  let container: Element;
  let root: DOMRoot;

  beforeEach(() => {
    runtime = new Runtime(new DOMAdapter());
    container = document.createElement('div');
    root = createRoot(runtime, container);
    document.body.appendChild(container);
  });

  afterEach(() => {
    document.body.removeChild(container);
  });

  it('calls middleware handle on render', async () => {
    const handle = vi.fn(passthrough);
    runtime.use({ handle });

    await root.render(html`<div>hello</div>`).finished;

    expect(handle).toHaveBeenCalledTimes(1);
    expect(container.innerHTML).toBe('<div>hello</div>');
  });

  it('calls multiple middlewares in registration order', async () => {
    const order: number[] = [];
    const middleware1 = {
      handle(
        update: Update,
        dispatcher: Dispatcher,
        prepare: (update: Update, dispatcher: Dispatcher) => Commit,
      ): Commit {
        order.push(1);
        return prepare(update, dispatcher);
      },
    };
    const middleware2 = {
      handle(
        update: Update,
        dispatcher: Dispatcher,
        prepare: (update: Update, dispatcher: Dispatcher) => Commit,
      ): Commit {
        order.push(2);
        return prepare(update, dispatcher);
      },
    };

    runtime.use(middleware1);
    runtime.use(middleware2);

    await root.render(html`<div>hello</div>`).finished;

    expect(order).toEqual([1, 2]);
  });

  it('calls middleware on each render', async () => {
    const handle = vi.fn(passthrough);
    runtime.use({ handle });

    await root.render(html`<div>first</div>`).finished;
    expect(handle).toHaveBeenCalledTimes(1);

    await root.render(html`<div>second</div>`).finished;
    expect(handle).toHaveBeenCalledTimes(2);
  });

  it('stops calling a middleware after it is removed', async () => {
    const handle = vi.fn(passthrough);
    const remove = runtime.use({ handle });

    await root.render(html`<div>first</div>`).finished;
    expect(handle).toHaveBeenCalledTimes(1);

    remove();

    await root.render(html`<div>second</div>`).finished;
    expect(handle).toHaveBeenCalledTimes(1);
  });

  it('removes a middleware with its removal function once', async () => {
    const handle = vi.fn(passthrough);
    const remove = runtime.use({ handle });

    remove();
    remove();

    await root.render(html`<div>hello</div>`).finished;
    expect(handle).not.toHaveBeenCalled();
  });
});

function passthrough(
  update: Update,
  dispatcher: Dispatcher,
  prepare: (update: Update, dispatcher: Dispatcher) => Commit,
): Commit {
  return prepare(update, dispatcher);
}
