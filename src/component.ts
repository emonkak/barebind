import type {
  Commit,
  Dispatcher,
  Lanes,
  RenderNode,
  Scope,
  UnitOfWork,
} from './abstractions.js';
import { isCommitted, isDetached, noop, patch } from './commit.js';
import { coalesceProvider } from './compare.js';
import { renderComponent } from './render.js';

export class UpdateComponent<TProps> implements UnitOfWork {
  private readonly _node: RenderNode.ComponentNode<TProps>;

  constructor(node: RenderNode.ComponentNode<TProps>) {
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
      coalesceProvider(oldChild.provider, result.provider),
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
