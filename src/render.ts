import {
  type Commit,
  type Dispatcher,
  type Lanes,
  type Mutation,
  MutationType,
  type Provider,
  type RenderNode,
  type RenderResult,
  type Scope,
  type UnitOfWork,
  type VElement,
} from './abstractions.js';
import { isCommitted, isDetached, noop, patch } from './commit.js';
import { coalesceProvider } from './compare.js';
import { captureOwnerStack, nameOf } from './debug.js';

export class RenderError extends Error {
  static withScope(scope: Scope, message: string, options?: ErrorOptions) {
    DEBUG: {
      message += '\n' + formatOwnerStack(captureOwnerStack(scope));
    }
    return new RenderError(message, options);
  }
}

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

export function reconcileChildren(
  oldParent: RenderNode,
  newParent: RenderNode,
  newElements: VElement[],
  provider: Provider | null,
  dispatcher: Dispatcher,
): Mutation[] {
  const oldChildren: (RenderNode | undefined)[] = oldParent.children.slice();
  const newChildren = newParent.children;
  const oldKeys = oldChildren.map((child) => child!.key);
  const newKeys = newElements.map((element) => element.key);
  const newMutations: Mutation[] = [];

  let oldHead = 0;
  let newHead = 0;
  let oldTail = oldKeys.length - 1;
  let newTail = newKeys.length - 1;
  let oldKeyToIndexMap: Map<unknown, number> | undefined;
  let newKeyToIndexMap: Map<unknown, number> | undefined;

  while (true) {
    if (newHead > newTail) {
      while (oldHead <= oldTail) {
        const oldChild = oldChildren[oldHead];
        if (oldChild !== undefined) {
          newMutations.push({
            type: MutationType.Remove,
            node: oldChild,
          });
        }
        oldHead++;
      }
      break;
    }
    if (oldHead > oldTail) {
      while (newHead <= newTail) {
        const newChild = dispatcher.build(
          newElements[newHead]!,
          provider,
          newHead,
          newParent,
          newParent.part.splitPart(),
        );
        newMutations.push({
          type: MutationType.Insert,
          node: newChild,
          afterNode: newChildren[newTail + 1],
        });
        newChildren[newHead] = newChild;
        newHead++;
      }
      break;
    }
    if (oldChildren[oldHead] === undefined) {
      oldHead++;
    } else if (oldChildren[oldTail] === undefined) {
      oldTail--;
    } else if (oldKeys[oldHead] === newKeys[newHead]) {
      const oldChild = oldChildren[oldHead]!;
      const newChild = dispatcher.diff(
        oldChild,
        newElements[newHead]!,
        provider,
        newHead,
        newParent,
      );
      newMutations.push({
        type: MutationType.Update,
        oldNode: oldChild,
        newNode: newChild,
        index: newHead,
      });
      newChildren[newHead] = newChild;
      oldHead++;
      newHead++;
    } else if (oldKeys[oldTail] === newKeys[newTail]) {
      const oldChild = oldChildren[oldTail]!;
      const newChild = dispatcher.diff(
        oldChild,
        newElements[newTail]!,
        provider,
        newTail,
        newParent,
      );
      newMutations.push({
        type: MutationType.Update,
        oldNode: oldChild,
        newNode: newChild,
        index: newTail,
      });
      newChildren[newTail] = newChild;
      oldTail--;
      newTail--;
    } else if (
      oldKeys[oldHead] === newKeys[newTail] &&
      oldKeys[oldTail] === newKeys[newHead]
    ) {
      const tailChild = dispatcher.diff(
        oldChildren[oldTail]!,
        newElements[newHead]!,
        provider,
        newHead,
        newParent,
      );
      const headChild = dispatcher.diff(
        oldChildren[oldHead]!,
        newElements[newTail]!,
        provider,
        newTail,
        newParent,
      );
      newMutations.push({
        type: MutationType.UpdateAndMove,
        oldNode: oldChildren[oldTail]!,
        newNode: tailChild,
        afterNode: oldChildren[oldHead],
        index: newHead,
      });
      newMutations.push({
        type: MutationType.UpdateAndMove,
        oldNode: oldChildren[oldHead]!,
        newNode: headChild,
        afterNode: newChildren[newTail + 1],
        index: newTail,
      });
      newChildren[newHead] = tailChild;
      newChildren[newTail] = headChild;
      oldHead++;
      newHead++;
      oldTail--;
      newTail--;
    } else {
      newKeyToIndexMap ??= buildKeyToIndexMap(newKeys, newHead, newTail);

      if (!newKeyToIndexMap.has(oldKeys[oldHead]!)) {
        const oldChild = oldChildren[oldHead]!;
        newMutations.push({
          type: MutationType.Remove,
          node: oldChild,
        });
        oldHead++;
      } else if (!newKeyToIndexMap.has(oldKeys[oldTail]!)) {
        const oldChild = oldChildren[oldTail]!;
        newMutations.push({
          type: MutationType.Remove,
          node: oldChild,
        });
        oldTail--;
      } else {
        oldKeyToIndexMap ??= buildKeyToIndexMap(oldKeys, oldHead, oldTail);
        const oldIndex = oldKeyToIndexMap.get(newKeys[newTail]!);

        if (
          oldIndex !== undefined &&
          oldIndex >= oldHead &&
          oldIndex <= oldTail &&
          oldChildren[oldIndex] !== undefined
        ) {
          const newChild = dispatcher.diff(
            oldChildren[oldIndex]!,
            newElements[newTail]!,
            provider,
            newTail,
            newParent,
          );
          newMutations.push({
            type: MutationType.UpdateAndMove,
            oldNode: oldChildren[oldIndex]!,
            newNode: newChild,
            afterNode: newChildren[newTail + 1],
            index: newTail,
          });
          newChildren[newTail] = newChild;
          oldChildren[oldIndex] = undefined;
        } else {
          const newChild = dispatcher.build(
            newElements[newTail]!,
            provider,
            newTail,
            newParent,
            newParent.part.splitPart(),
          );
          newMutations.push({
            type: MutationType.Insert,
            node: newChild,
            afterNode: newChildren[newTail + 1],
          });
          newChildren[newTail] = newChild;
        }

        newTail--;
      }
    }
  }

  return newMutations;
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

function buildKeyToIndexMap<T>(
  keys: T[],
  head: number,
  tail: number,
): Map<T, number> {
  const keyToIndexMap = new Map();
  for (let i = head; i <= tail; i++) {
    keyToIndexMap.set(keys[i]!, i);
  }
  return keyToIndexMap;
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
