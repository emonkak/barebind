import type { RenderNode, Scope } from './abstractions.js';

export function captureOwnerStack(scope: Scope): object[] {
  const ownerStack: object[] = [];
  let current: Scope | RenderNode | null = scope;

  do {
    switch (typeof current.type) {
      case 'object':
      case 'function':
        ownerStack.push(current.type);
    }
    current = current.parent;
  } while (current !== null);

  return ownerStack.reverse();
}

export function nameOf(owner: object): string {
  return typeof owner === 'function' ? owner.name : owner.constructor.name;
}
