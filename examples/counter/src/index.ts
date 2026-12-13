import {
  createComponent,
  createRoot,
  DOMAdapter,
  html,
  Runtime,
} from 'barebind';

interface CountProps {
  initialCount: number;
}

const Counter = createComponent(function Counter({ initialCount }: CountProps) {
  const [count, setCount] = this.useState(initialCount);

  const increment = () => {
    setCount((count) => count + 1);
  };

  return html`
    <button
      type="button"
      @click=${increment}
    >
      Count: ${count}
    </button>
  `;
});

const runtime = new Runtime(new DOMAdapter());
const root = createRoot(runtime, document.body);
root.render(Counter({ initialCount: 0 }));
