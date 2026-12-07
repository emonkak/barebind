import type {
  Commit,
  Dispatcher,
  Middleware,
  Update,
} from '../core/abstractions.js';
import { nameOf } from '../core/debug.js';

export type UserTimingInterface = Pick<Performance, 'mark' | 'measure'>;

export class UpdateProfiler implements Middleware {
  private readonly _userTiming: UserTimingInterface;

  constructor(userTiming: UserTimingInterface = window.performance) {
    this._userTiming = userTiming;
  }

  handle(
    update: Update,
    dispatcher: Dispatcher,
    prepare: (update: Update, dispatcher: Dispatcher) => Commit,
  ): Commit {
    const renderStartMark = `barebind:render-start:${update.id}`;
    const renderEndMark = `barebind:render-end:${update.id}`;

    this._userTiming.mark(renderStartMark);
    const commit = prepare(update, dispatcher);
    this._userTiming.mark(renderEndMark);

    return () => {
      const commitStartMark = `barebind:commit-start:${update.id}`;
      const commitEndMark = `barebind:commit-end:${update.id}`;
      const name = nameOf(update.unitOfWork.scope.type);

      this._userTiming.mark(commitStartMark);
      commit();
      this._userTiming.mark(commitEndMark);

      this._userTiming.measure(
        `Update ${name}`,
        renderStartMark,
        commitEndMark,
      );
      this._userTiming.measure(
        `Render ${name}`,
        renderStartMark,
        renderEndMark,
      );
      this._userTiming.measure(
        `Commit ${name}`,
        commitStartMark,
        commitEndMark,
      );
    };
  }
}
