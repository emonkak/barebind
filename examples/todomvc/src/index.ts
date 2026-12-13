import { createRoot, DOMAdapter, Runtime } from 'barebind';
import { UpdateLogger, UpdateProfiler } from 'barebind/middlewares';
import { App } from './app.js';
import { TodoState, TodoStore } from './store.js';

const runtime = new Runtime(new DOMAdapter());
const root = createRoot(runtime, document.body);

runtime.use(new UpdateLogger());
runtime.use(new UpdateProfiler());

root.render(App({ store: new TodoStore(new TodoState()) }));
