import {
  Bind,
  type HostNode,
  MutationType,
  type RenderNode,
  RenderNodeFlag,
  type RenderRoot,
} from './abstractions.js';

export function isCommitted(node: RenderNode): boolean {
  return (node.flags & RenderNodeFlag.Committed) !== RenderNodeFlag.NoFlags;
}

export function isDetached(node: RenderNode): boolean {
  return (node.flags & RenderNodeFlag.Detached) !== RenderNodeFlag.NoFlags;
}

export function isRetained(node: RenderNode): boolean {
  return (node.flags & RenderNodeFlag.Retained) !== RenderNodeFlag.NoFlags;
}

export function mount(node: RenderNode): void {
  mountChild(node, null);
  afterCommit(node);
}

export function noop() {}

export function patch(oldNode: RenderNode, newNode: RenderNode) {
  applyPatch(oldNode, newNode, newNode.index, newNode.parent);
  afterCommit(newNode);
}

export function unmount(node: RenderNode): void {
  unmountChild(node);
}

function afterCommit(node: RenderNode): void {
  if (!isCommitted(node)) {
    for (const child of node.children) {
      afterCommit(child);
    }
    if (typeof node.type === 'function') {
      node.state.renderer.afterCommit();
      node.state.connectedNode = node;
    }
    node.flags |= RenderNodeFlag.Committed;
  }
}

function applyPatch(
  oldNode: RenderNode,
  newNode: RenderNode,
  index: number,
  parent: RenderRoot | RenderNode | null,
): void {
  if (oldNode === newNode) {
    reparentChild(oldNode, index, parent);
    return;
  }
  if (oldNode.type !== newNode.type || oldNode.key !== newNode.key) {
    unmountChild(oldNode);
    mountChild(newNode, getSiblingHostNode(newNode));
  } else if (newNode.type === Bind) {
    newNode.part.commitUpdate(
      (oldNode as RenderNode.BindNode).props.value,
      newNode.props.value,
    );
  } else if (typeof newNode.type === 'object') {
    const oldChildren = oldNode.children;
    const newChildren = newNode.children;
    for (let i = 0, l = newChildren.length; i < l; i++) {
      applyPatch(oldChildren[i]!, newChildren[i]!, i, newNode);
    }
  } else if (typeof newNode.type === 'function') {
    applyPatch(oldNode.children[0]!, newNode.children[0]!, 0, newNode);
  } else {
    for (const mutation of newNode.state.splice(0)) {
      switch (mutation.type) {
        case MutationType.Insert:
          mountChild(
            mutation.node,
            mutation.afterNode !== undefined
              ? getChildHostNode(mutation.afterNode)
              : null,
          );
          break;
        case MutationType.Update:
          applyPatch(
            mutation.oldNode,
            mutation.newNode,
            mutation.index,
            newNode,
          );
          break;
        case MutationType.UpdateAndMove:
          applyPatch(
            mutation.oldNode,
            mutation.newNode,
            mutation.index,
            newNode,
          );
          moveChild(
            mutation.newNode,
            mutation.afterNode !== undefined
              ? getChildHostNode(mutation.afterNode)
              : null,
          );
          break;
        case MutationType.Remove:
          unmountChild(mutation.node);
          break;
      }
    }
  }
  oldNode.flags &= ~RenderNodeFlag.Committed;
}

function getChildHostNode(node: RenderNode): HostNode | null {
  if (typeof node.type === 'object') {
    return node.state.hostNodes[0]!;
  }
  for (const child of node.children) {
    const hostNode = getChildHostNode(child);
    if (hostNode !== null) {
      return hostNode;
    }
  }
  return getSiblingHostNode(node);
}

function getSiblingHostNode(node: RenderNode): HostNode | null {
  const ownPart = node.part;
  let current: RenderNode = node;
  let parent: RenderRoot | RenderNode | null = node.parent;
  // A null parent means either the node is detached or it is the root node.
  while (parent !== null) {
    const children = parent.children;
    for (let i = current.index + 1, l = children.length; i < l; i++) {
      const child = children[i]!;
      if (child.part !== ownPart) {
        break;
      }
      const hostNode = getChildHostNode(child);
      if (hostNode !== null) {
        return hostNode;
      }
    }
    if (parent.parent === null) {
      break;
    }
    current = parent;
    parent = current.parent;
  }
  return null;
}

function mountChild(child: RenderNode, afterNode: HostNode | null): void {
  if (child.type === Bind) {
    child.part.commitMount(child.props.value);
  } else if (typeof child.type === 'object') {
    for (const grandchild of child.children) {
      mountChild(grandchild, null);
    }
    child.part.mountBlock(child.state, afterNode);
  } else {
    for (const grandchild of child.children) {
      mountChild(grandchild, afterNode);
    }
  }
}

function moveChild(child: RenderNode, afterNode: HostNode | null): void {
  if (typeof child.type === 'object') {
    child.part.moveBlock(child.state, afterNode);
  } else {
    for (const grandchild of child.children) {
      moveChild(grandchild, afterNode);
    }
  }
}

function reparentChild(
  child: RenderNode,
  index: number,
  parent: RenderRoot | RenderNode | null,
): void {
  child.index = index;
  child.parent = parent;
}

function unmountChild(child: RenderNode, cascade: boolean = false): void {
  if (child.type === Bind) {
    child.part.commitUnmount(child.props.value, cascade);
  } else if (typeof child.type === 'object') {
    child.part.unmountBlock(child.state, cascade);
    for (const grandchild of child.children) {
      unmountChild(grandchild, true);
    }
  } else {
    if (typeof child.type === 'function') {
      child.state.renderer.beforeUnmount();
      child.state.connectedNode = null;
    }
    for (const grandchild of child.children) {
      unmountChild(grandchild, cascade);
    }
  }
  child.flags |= RenderNodeFlag.Detached;
  child.parent = null;
  child.alternate = null;
}
