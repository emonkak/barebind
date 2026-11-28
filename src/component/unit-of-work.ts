import type {
  Commit,
  Dispatcher,
  Lanes,
  RenderNode,
  Scope,
  UnitOfWork,
} from '../abstractions.js';
import { isCommitted, isDetached, noop, patch } from '../commit.js';
import { coalesceInjection } from '../compare.js';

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

    targetNode.state.txId = dispatcher.txId;

    const result = targetNode.state.renderer.render(targetNode, dispatcher);
    const version = ++targetNode.state.version;
    targetNode.state.pendingLanes &= ~result.finishedLanes;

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

    return () => {
      if (isCommitted(targetNode) && targetNode.state.version === version) {
        patch(oldChild, newChild);
        targetNode.state.renderer.afterCommit();
        targetNode.children = [newChild];
      }
    };
  }
}
