export const Bind = Symbol.for('barebind.Bind');
export const Fragment = Symbol.for('barebind.Fragment');
export const toVElement = Symbol.for('barebind.toVElement');

export const enum MutationType {
  Insert = 0,
  Update = 1,
  UpdateAndMove = 2,
  Remove = 3,
}

export const enum RenderNodeFlag {
  NoFlags /*   */ = 0b000,
  Committed /* */ = 0b001,
  Detached /*  */ = 0b010,
  Retained /*  */ = 0b100,
}

export interface Bindable {
  [toVElement](): VElement;
}

export interface Block {
  readonly parts: readonly Part[];
  readonly hostNodes: readonly HostNode[];
  mountBefore(afterNode: HostNode): void;
  mountInto(container: HostContainer, afterNode: HostNode | null): void;
  moveBefore(afterNode: HostNode): void;
  moveInto(container: HostContainer, afterNode: HostNode | null): void;
  unmount(): void;
}

export type Commit = () => void;

export type CommitHandler = (commit: Commit) => Promise<void> | void;

export interface Component<TProps> {
  (props: TProps): VComponent<TProps>;
  createRenderer(): ComponentRenderer<TProps>;
}

export interface ComponentRenderer<TProps> {
  afterCommit(): void;
  beforeUnmount(): void;
  render(
    node: RenderNode.ComponentNode<TProps>,
    dispatcher: Dispatcher,
  ): RenderResult;
  shouldUpdate(oldProps: TProps, newProps: TProps): boolean;
}

export interface ComponentState<TProps> {
  renderer: ComponentRenderer<TProps>;
  txId: number;
  version: number;
  pendingLanes: Lanes;
  connectedNode: RenderNode.ComponentNode<TProps> | null;
}

export interface Dispatcher {
  readonly renderLanes: Lanes;
  readonly txId: number;
  build(
    element: VElement,
    injection: Injection | null,
    index: number,
    parent: RenderRoot | RenderNode,
    part: Part,
  ): RenderNode;
  diff(
    oldNode: RenderNode,
    newElement: VElement,
    injection: Injection | null,
    index: number,
    parent: RenderRoot | RenderNode,
  ): RenderNode;
  nextIdentifier(): string;
  nextTransition(): number;
  schedule(unitOfWork: UnitOfWork, options?: UpdateOptions): UpdateHandle;
}

export interface HostAdapter {
  getIdentifier(): string;
  getRenderLanes(): Lanes;
  renderPortal(element: VPortal): Block;
  renderTemplate(element: VTemplate): Block;
  requestCommit(callback: () => void): Promise<void>;
  requestCallback(
    callback: () => void | PromiseLike<void>,
    options?: SchedulerPostTaskOptions,
  ): Promise<void>;
}

export type HostContainer = DocumentFragment | Element;

export type HostNode = unknown;

export interface Injectable<TInstance, TFallback> {
  new (...args: any[]): TInstance;
  getFallback?(): TFallback;
}

export interface Injection {
  instance: object;
  next: Injection | null;
}

export type Lanes = number;

export interface Middleware {
  handle(
    update: Update,
    dispatcher: Dispatcher,
    prepare: (update: Update, dispatcher: Dispatcher) => Commit,
  ): Commit;
}

export type Mutation =
  | {
      type: MutationType.Insert;
      node: RenderNode;
      afterNode: RenderNode | undefined;
    }
  | {
      type: MutationType.Update;
      oldNode: RenderNode;
      newNode: RenderNode;
      index: number;
    }
  | {
      type: MutationType.UpdateAndMove;
      oldNode: RenderNode;
      newNode: RenderNode;
      afterNode: RenderNode | undefined;
      index: number;
    }
  | {
      type: MutationType.Remove;
      node: RenderNode;
    };

export interface Part {
  splitPart(): Part;
  mountBlock(block: Block, afterNode: HostNode | null): void;
  moveBlock(block: Block, afterNode: HostNode | null): void;
  unmountBlock(block: Block, cascade: boolean): void;
  commitUpdate(oldValue: unknown, newValue: unknown): void;
  commitMount(value: unknown): void;
  commitUnmount(value: unknown, cascade: boolean): void;
}

export type RenderNode =
  | RenderNode.BindNode
  | RenderNode.BlockNode
  | RenderNode.ComponentNode
  | RenderNode.FragmentNode;

export namespace RenderNode {
  /**
   * All node variants share the same shape (monomorphic) — only `state`
   * differs by type. This avoids hidden-class transitions in JS engines.
   */
  interface Node<TElement extends VElement, TState> {
    type: TElement['type'];
    props: TElement['props'];
    key: TElement['key'];
    flags: number;
    injection: Injection | null;
    index: number;
    parent: RenderRoot | RenderNode | null;
    alternate: RenderNode | null;
    children: RenderNode[];
    part: Part;
    level: number;
    state: TState;
  }

  export interface BindNode extends Node<VBind, null> {}

  export interface BlockNode extends Node<VPortal | VTemplate, Block> {}

  export interface ComponentNode<TProps = unknown>
    extends Node<VComponent, ComponentState<TProps>> {}

  export interface FragmentNode extends Node<VFragment, Mutation[]> {}
}

export interface RenderResult {
  element: VElement;
  injection: Injection | null;
  finishedLanes: Lanes;
}

export interface RenderRoot {
  type: object;
  parent: null;
  children: RenderNode[];
  level: number;
}

export type Scope = RenderRoot | RenderNode.ComponentNode;

export type TemplateMode = 'html' | 'math' | 'svg' | 'textarea';

export interface UnitOfWork {
  readonly scope: Scope;
  readonly pendingLanes: Lanes;
  prepare(dispatcher: Dispatcher): Commit;
}

export interface Update {
  readonly id: number;
  readonly lanes: Lanes;
  readonly handler: CommitHandler | null;
  readonly controller: PromiseWithResolvers<void>;
  readonly unitOfWork: UnitOfWork;
}

export interface UpdateHandle {
  id: number;
  lanes: Lanes;
  finished: Promise<void>;
}

export interface UpdateOptions {
  delay?: number;
  flushSync?: boolean;
  handler?: CommitHandler;
  priority?: TaskPriority;
  transition?: number;
}

export type VBind<TValue = unknown> = VNode<typeof Bind, { value: TValue }, []>;

export type VComponent<TProps = any> = VNode<Component<TProps>, TProps, []>;

export type VElement = VComponent | VFragment | VBind | VPortal | VTemplate;

export type VFragment = VNode<typeof Fragment, {}, VElement[]>;

export type VPortal = VNode<HostContainer, {}, [VElement]>;

export type VTemplate = VNode<
  readonly string[],
  { mode: TemplateMode },
  VElement[]
>;

export class VNode<TType, TProps, const TChildren extends VElement[]> {
  readonly type: TType;
  readonly props: TProps;
  readonly children: TChildren;
  readonly key: unknown;
  readonly flags: number;

  constructor(
    type: TType,
    props: TProps,
    children: TChildren,
    key?: unknown,
    flags = RenderNodeFlag.NoFlags,
  ) {
    this.type = type;
    this.props = props;
    this.children = children;
    this.key = key;
    this.flags = flags;
    DEBUG: {
      Object.freeze(this);
    }
  }

  retain(): VNode<TType, TProps, TChildren> {
    return new VNode(
      this.type,
      this.props,
      this.children,
      this.key,
      this.flags | RenderNodeFlag.Retained,
    );
  }

  withKey(key: unknown): VNode<TType, TProps, TChildren> {
    return new VNode(this.type, this.props, this.children, key, this.flags);
  }
}
