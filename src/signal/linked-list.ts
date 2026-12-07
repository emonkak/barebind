namespace LinkedList {
  export interface Node<T> {
    value: T;
    prev: LinkedList.Node<T> | null;
    next: LinkedList.Node<T> | null;
    owner: LinkedList<T> | null;
  }
}

export class LinkedList<T> implements Iterable<T> {
  private _head: LinkedList.Node<T> | null = null;
  private _tail: LinkedList.Node<T> | null = null;

  *[Symbol.iterator](): Generator<T> {
    for (let current = this._head; current !== null; current = current.next) {
      yield current.value;
    }
  }

  add(value: T): LinkedList.Node<T> {
    const node: LinkedList.Node<T> = {
      value,
      prev: this._tail,
      next: null,
      owner: this,
    };
    if (this._tail !== null) {
      this._tail.next = node;
    } else {
      this._head = node;
    }
    this._tail = node;
    return node;
  }

  delete(node: LinkedList.Node<T>): boolean {
    if (node.owner !== this) {
      return false;
    }
    if (node.prev !== null) {
      node.prev.next = node.next;
    } else {
      this._head = node.next;
    }
    if (node.next !== null) {
      node.next.prev = node.prev;
    } else {
      this._tail = node.prev;
    }
    node.prev = null;
    node.next = null;
    node.owner = null;
    return true;
  }
}
