import { createComponent, html } from 'barebind';
import { Computed } from 'barebind/addons/signal';
import { TodoStore } from './store.js';
import { TodoItem } from './todo-item.js';

export interface MainProps {}

export const Main = createComponent(function Main(_props: MainProps) {
  const store = this.inject(TodoStore);
  const visibleTodos = this.use(
    this.useMemo(
      () =>
        new Computed((track) =>
          store.state$.scope((state) => state.visibleTodos, { track }),
        ),
      [store.state$],
    ),
  );

  const handleToggleAll = () => {
    store.toggleAllTodos();
  };

  return html`
    <main class="main" data-testid="main">
      <${
        visibleTodos.length > 0
          ? html`
            <div class="toggle-all-container">
              <input
                class="toggle-all"
                type="checkbox"
                data-testid="toggle-all"
                .checked=${visibleTodos.every((todo) => todo.completed)}
                @change=${handleToggleAll}
              >
              <label class="toggle-all-label" for="toggle-all">
                Toggle All Input
              </label>
            </div>
          `
          : null
      }>
      <ul class="todo-list" data-testid="todo-list">
        <${visibleTodos.map((todo) => TodoItem({ todo }).withKey(todo.id))}>
      </ul>
    </main>
  `;
});
