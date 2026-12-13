import {
  createRoot,
  DOMAdapter,
  type DOMRoot,
  html,
  math,
  Runtime,
  svg,
  text,
} from 'barebind';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

describe('Template', () => {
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

  it('renders an HTML template', async () => {
    const template = html`
      <div id="a">hello</div>
    `;
    await root.render(template).finished;
    expect(container.innerHTML).toBe('<div id="a">hello</div>');
    expect(container.querySelector('div')?.namespaceURI).toBe(
      'http://www.w3.org/1999/xhtml',
    );
  });

  it('renders a MathML template', async () => {
    const template = math`
      <mn id="a">100</mn>
    `;
    await root.render(template).finished;
    expect(container.innerHTML).toBe('<mn id="a">100</mn>');
    expect(container.querySelector('mn')?.namespaceURI).toBe(
      'http://www.w3.org/1998/Math/MathML',
    );
  });

  it('renders an SVG template', async () => {
    const template = svg`
      <rect id="a" width="100" height="100"></rect>
    `;
    await root.render(template).finished;
    expect(container.innerHTML).toBe(
      `<rect id="a" width="100" height="100"></rect>`,
    );
    expect(container.querySelector('rect')?.namespaceURI).toBe(
      'http://www.w3.org/2000/svg',
    );
  });

  it('renders a text template', async () => {
    const template = text`
      <div>hello</div>
    `;
    await root.render(template).finished;
    expect(container.innerHTML).toBe('&lt;div&gt;hello&lt;/div&gt;');
  });

  it('renders an empty template', async () => {
    const template = html``;
    await root.render(template).finished;
    expect(container.innerHTML).toBe('<!---->');
  });

  it('preserves comment nodes', async () => {
    const template = html`
      <div>
        <!-- Comment -->
      </div>
    `;
    await root.render(template).finished;
    expect(container.innerHTML).toBe('<div><!-- Comment --></div>');
  });

  it('preserves sibling element positions when switching templates', async () => {
    const render = (child1: unknown, child2: unknown) => html`
      <div>
        <${child1}>
        <hr>
        <${child2}>
      </div>
    `;
    const template1 = html`<div>A</div>`;
    const template2 = html`<div>B</div>`;

    await root.render(render(template1, template2)).finished;
    expect(container.innerHTML).toBe(
      '<div><div>A</div><!----><hr><div>B</div><!----></div>',
    );

    await root.render(render(template1, null)).finished;
    expect(container.innerHTML).toBe(
      '<div><div>A</div><!----><hr><!----></div>',
    );

    await root.render(render(null, template2)).finished;
    expect(container.innerHTML).toBe(
      '<div><!----><hr><div>B</div><!----></div>',
    );

    await root.render(render(template1, null)).finished;
    expect(container.innerHTML).toBe(
      '<div><div>A</div><!----><hr><!----></div>',
    );
  });

  it('respects template part boundaries when inserting adjacent parts', async () => {
    const render = (a: unknown, b: unknown) => html`
      <div>
        <${a}>
        <${b}>
      </div>
    `;
    const templateA = html`<span>A</span>`;
    const templateB = html`<span>B</span>`;

    await root.render(render(null, templateB)).finished;
    expect(container.innerHTML).toBe('<div><!----><span>B</span><!----></div>');

    await root.render(render(templateA, templateB)).finished;
    expect(container.innerHTML).toBe(
      '<div><span>A</span><!----><span>B</span><!----></div>',
    );
  });

  it('warns when mounting a template block in a text hole', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const template = html`
      <div>${html`<span>nested</span>`}</div>
    `;
    await root.render(template).finished;

    expect(warnSpy).toHaveBeenCalledOnce();
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining(
        'Template blocks can only be mounted as child nodes. ',
      ),
    );
  });

  it('does not warn when mounting a template block in a child node hole', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const template = html`
      <div>
        <${html`<span>nested</span>`}>
      </div>
    `;
    await root.render(template).finished;

    expect(warnSpy).not.toHaveBeenCalled();
  });
});
