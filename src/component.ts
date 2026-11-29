import type {
  Commit,
  Dispatcher,
  Lanes,
  RenderNode,
  RenderResult,
  Scope,
  UnitOfWork,
} from './abstractions.js';
import { isCommitted, isDetached, noop, patch } from './commit.js';
import { coalesceInjection } from './compare.js';
import { captureOwnerStack, nameOf } from './debug.js';

export class RenderError extends Error {
  static withScope(scope: Scope, message: string, options?: ErrorOptions) {
    DEBUG: {
      message += '\n' + formatOwnerStack(captureOwnerStack(scope));
    }
    return new RenderError(message, options);
  }
}

export class UpdateComponent implements UnitOfWork {
  private readonly _node: RenderNode.ComponentNode;

  constructor(node: RenderNode.ComponentNode) {
    this._node = node;
  }

  get scope(): Scope {
    return this._node;
  }

  get pendingLanes(): Lanes {
    return this._node.state.pendingLanes;
  }

  prepare(dispatcher: Dispatcher): Commit {
    const pendingNode = this._node;
    const currentNode = pendingNode.state.connectedNode;
    const targetNode =
      pendingNode.state.txId === dispatcher.txId
        ? pendingNode
        : (currentNode ?? pendingNode);

    if (isDetached(targetNode)) {
      return noop;
    }

    const result = renderComponent(targetNode, dispatcher);
    const oldChild = targetNode.children[0]!;
    const newChild = dispatcher.diff(
      oldChild,
      result.element,
      coalesceInjection(oldChild.injection, result.injection),
      0,
      targetNode,
    );

    if (!isCommitted(targetNode)) {
      targetNode.children = [newChild];
      return noop;
    }

    const version = targetNode.state.version;
    return () => {
      if (isCommitted(targetNode) && targetNode.state.version === version) {
        patch(oldChild, newChild);
        targetNode.state.renderer.afterCommit();
        targetNode.children = [newChild];
      }
    };
  }
}

export function renderComponent(
  node: RenderNode.ComponentNode,
  dispatcher: Dispatcher,
): RenderResult {
  node.state.txId = dispatcher.txId;
  try {
    const result = node.state.renderer.render(node, dispatcher);
    node.state.pendingLanes &= ~result.finishedLanes;
    node.state.version++;
    return result;
  } catch (cause) {
    throw RenderError.withScope(node, 'An error occurred during rendering.', {
      cause,
    });
  }
}

function formatOwnerStack(ownerStack: object[]): string {
  const tail = ownerStack.length - 1;
  return ownerStack
    .map((owner, i) => {
      const prefix = i === 0 ? '' : '   '.repeat(i - 1) + '`- ';
      const suffix = i === tail ? ' <- ERROR occurred here!' : '';
      const name = nameOf(owner);
      return prefix + name + suffix;
    })
    .join('\n');
}
