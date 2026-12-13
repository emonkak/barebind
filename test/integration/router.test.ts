import {
  createComponent,
  createRoot,
  DOMAdapter,
  type DOMRoot,
  html,
  Runtime,
} from 'barebind';
import {
  InMemoryAdapter,
  NavigationContext,
  SyncNavigationScene,
} from 'barebind/router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

describe('Router addon', () => {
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

  it('renders initial URL and updates on navigation via RenderContext.use()', async () => {
    const adapter = new InMemoryAdapter('/home', { user: 1 });

    const App = createComponent(function App() {
      const scene = this.use(SyncNavigationScene(adapter));
      return html`<div>${scene.url}</div>`;
    });

    await root.render(App({})).finished;
    expect(container.innerHTML).toBe('<div>/home</div>');

    await adapter.navigate('/about');
    expect(container.innerHTML).toBe('<div>/about</div>');
  });

  it('injects NavigationContext into child components', async () => {
    const adapter = new InMemoryAdapter('/parent', null);

    const Child = createComponent(function Child() {
      const { scene } = this.inject(NavigationContext);
      return html`<span>${scene.url}</span>`;
    });

    const App = createComponent(function App() {
      this.use(SyncNavigationScene(adapter));
      return html`<div><${Child({})}></div>`;
    });

    await root.render(App({})).finished;
    expect(container.innerHTML).toBe('<div><span>/parent</span><!----></div>');

    await adapter.navigate('/child-path');
    expect(container.innerHTML).toBe(
      '<div><span>/child-path</span><!----></div>',
    );
  });

  it('exposes scene state and navigationType via NavigationContext', async () => {
    const adapter = new InMemoryAdapter('/initial', { key: 'val' });

    const App = createComponent(function App() {
      const scene = this.use(SyncNavigationScene(adapter));
      const state = scene.state as { key: string } | undefined;
      return html`<div>${scene.url}:${state?.key}:${scene.navigationType}</div>`;
    });

    await root.render(App({})).finished;
    expect(container.innerHTML).toBe('<div>/initial:val:</div>');

    await adapter.navigate('/next', { state: { key: 'next' } });
    expect(container.innerHTML).toBe('<div>/next:next:push</div>');
  });
});
