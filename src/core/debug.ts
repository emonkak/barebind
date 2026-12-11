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

export function formatOwnerStack(ownerStack: object[]): string {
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

export function nameOf(owner: object): string {
  return typeof owner === 'function' ? owner.name : owner.constructor.name;
}
