import { createRoot, DOMAdapter, Runtime } from 'barebind';
import { UpdateLogger, UpdateProfiler } from 'barebind/middlewares';
import { App } from './app.js';

const runtime = new Runtime(new DOMAdapter());
const root = createRoot(runtime, document.body);

runtime.use(new UpdateLogger());
runtime.use(new UpdateProfiler());

root.render(
  App({
    items: Array.from({ length: 1000 }, (_, index) => ({
      label: (index + 1).toString(),
      height: 200 + ((index % 10) - 5) * 20,
    })),
  }),
);
