import type {
  Block,
  HostContainer,
  HostNode,
  TemplateChunk,
} from '../core/abstractions.js';
import type { DOMPart } from './part.js';

const {
  appendChild,
  insertBefore,
  moveBefore = insertBefore,
} = Element.prototype;

export class DOMBlock implements Block {
  private readonly _fragment: DocumentFragment;
  private readonly _chunk: TemplateChunk;
  private readonly _parts: DOMPart[];

  constructor(
    fragment: DocumentFragment,
    chunk: TemplateChunk,
    parts: DOMPart[],
  ) {
    this._fragment = fragment;
    this._chunk = chunk;
    this._parts = parts;
  }

  get chunk(): TemplateChunk {
    return this._chunk;
  }

  get parts(): readonly DOMPart[] {
    return this._parts;
  }

  mountBefore(afterNode: HostNode): void {
    afterNode.before(this._fragment);
  }

  mountInto(container: HostContainer, afterNode: HostNode | null): void {
    insertBefore.call(container, this._fragment, afterNode);
  }

  moveBefore(afterNode: HostNode): void {
    for (const childNode of collectChildNodes(this._chunk)) {
      moveBefore.call(afterNode.parentNode, childNode, afterNode);
    }
  }

  moveInto(container: HostContainer, afterNode: HostNode | null): void {
    for (const childNode of collectChildNodes(this._chunk)) {
      moveBefore.call(container, childNode, afterNode);
    }
  }

  unmount(): void {
    for (const childNode of collectChildNodes(this._chunk)) {
      appendChild.call(this._fragment, childNode);
    }
  }
}

function collectChildNodes(chunk: TemplateChunk): ChildNode[] {
  const childNodes: ChildNode[] = [];

  for (
    let currentNode: ChildNode | null = chunk.startNode;
    currentNode !== null;
    currentNode = currentNode.nextSibling
  ) {
    childNodes.push(currentNode);
    if (currentNode === chunk.endNode) {
      break;
    }
  }

  return childNodes;
}
