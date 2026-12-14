import type {
  Commit,
  Dispatcher,
  Middleware,
  Update,
} from '../core/abstractions.js';
import { captureOwnerStack, nameOf } from '../core/debug.js';
import { inspectLanes } from '../core/lane.js';

const RED_STYLE = 'color: light-dark(#b3261e, #e46962)';
const BLUE_STYLE = 'color: light-dark(#0b57d0, #4c8df6)';
const ORANGE_STYLE = 'color: light-dark(#9f4312, #e96723)';
const GRAY_STYLE = 'color: light-dark(#5e5d67, #918f9a)';
const BOLD_STYLE = 'font-weight: bold';
const RESET_STYLE = '';

export type LoggerInterface = Pick<
  Console,
  'groupCollapsed' | 'groupEnd' | 'log'
>;

export class UpdateLogger implements Middleware {
  private readonly _logger: LoggerInterface;

  constructor(logger: LoggerInterface = window.console) {
    this._logger = logger;
  }

  handle(
    update: Update,
    dispatcher: Dispatcher,
    prepare: (update: Update, dispatcher: Dispatcher) => Commit,
  ): Commit {
    const renderStart = performance.now();
    try {
      const commit = prepare(update, dispatcher);
      const renderDuration = performance.now() - renderStart;
      return () => {
        const commitStart: number = performance.now();
        try {
          commit();
        } finally {
          const commitEnd = performance.now();
          const commitDuration = commitEnd - commitStart;
          const totalDuration = commitEnd - renderStart;
          emitLog(
            this._logger,
            update,
            dispatcher.txId,
            renderDuration,
            commitDuration,
            totalDuration,
          );
        }
      };
    } catch (error) {
      const totalDuration = performance.now() - renderStart;
      emitLog(this._logger, update, dispatcher.txId, -1, -1, totalDuration);
      throw error;
    }
  }
}

function emitLog(
  logger: LoggerInterface,
  update: Update,
  txId: number,
  renderDuration: number,
  commitDuration: number,
  totalDuration: number,
): void {
  const status = renderDuration >= 0 ? 'COMPLETED' : 'FAILED';
  const statusStyle = renderDuration >= 0 ? BLUE_STYLE : RED_STYLE;
  const lanes = inspectLanes(update.lanes).join(' | ');
  const scope = update.unitOfWork.scope;
  const ownerName = nameOf(scope.type);
  const ownerStack = captureOwnerStack(scope).map(nameOf).join(' > ');
  logger.groupCollapsed(
    `Update #${update.id} %c${status} %cat %c${ownerName} %cfor %ctx${txId} %cin %c${totalDuration.toFixed(1)}ms`,
    statusStyle,
    RESET_STYLE,
    ORANGE_STYLE,
    RESET_STYLE,
    GRAY_STYLE,
    RESET_STYLE,
    GRAY_STYLE,
  );
  if (renderDuration >= 0) {
    logger.log(
      `Rendered with %c${lanes} %cafter %c${renderDuration.toFixed(1)}ms`,
      BOLD_STYLE,
      RESET_STYLE,
      GRAY_STYLE,
    );
  }
  if (commitDuration >= 0) {
    logger.log(
      `Committed under %c${ownerStack} %cafter %c${commitDuration.toFixed(1)}ms`,
      BOLD_STYLE,
      RESET_STYLE,
      GRAY_STYLE,
    );
  }
  logger.groupEnd();
}
