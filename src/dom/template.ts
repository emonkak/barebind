import type { TemplateMode } from '../core/abstractions.js';
import { DOMBlock } from './block.js';
import {
  NODE_TYPE_COMMENT,
  NODE_TYPE_ELEMENT,
  NODE_TYPE_TEXT,
} from './constants.js';
import { DOMAdapterError } from './error.js';
import {
  AttributePart,
  CharacterDataPart,
  ChildNodePart,
  ClassPart,
  type DOMPart,
  ElementPart,
  EventPart,
  LivePart,
  PropertyPart,
  StylePart,
} from './part.js';

const TOKEN_PATTERN = /^[0-9a-z_-]+$/;

const LEADING_NEWLINE_PATTERN = /^\s*\n/;
const TRAILING_NEWLINE_PATTERN = /\n\s*$/;

// https://html.spec.whatwg.org/multipage/syntax.html#attributes-2
const ATTRIBUTE_NAME_CLASS = String.raw`[^ "'>/=\p{Control}\p{Noncharacter_Code_Point}]`;
// https://infra.spec.whatwg.org/#ascii-whitespace
const WHITESPACE_CLASS = String.raw`[\t\n\f\r ]`;
const QUOTE_CLASS = `["']`;
const ATTRIBUTE_NAME_PATTERN = new RegExp(
  `${ATTRIBUTE_NAME_CLASS}+(?=${WHITESPACE_CLASS}*=${WHITESPACE_CLASS}*${QUOTE_CLASS}?$)`,
  'u',
);

const enum HoleType {
  Attribute = 0,
  ChildNode = 1,
  Element = 2,
  Event = 3,
  Live = 4,
  Property = 5,
  Text = 6,
}

interface Cursor {
  node: Node;
  path: number[];
}

type Hole =
  | Hole.AttributeHole
  | Hole.ChildNodeHole
  | Hole.ElementHole
  | Hole.EventHole
  | Hole.LiveHole
  | Hole.PropertyHole
  | Hole.TextHole;

namespace Hole {
  export interface AttributeHole {
    type: HoleType.Attribute;
    path: number[];
    name: string;
  }

  export interface ChildNodeHole {
    type: HoleType.ChildNode;
    path: number[];
  }

  export interface ElementHole {
    type: HoleType.Element;
    path: number[];
  }

  export interface EventHole {
    type: HoleType.Event;
    path: number[];
    name: string;
  }

  export interface LiveHole {
    type: HoleType.Live;
    path: number[];
    name: string;
  }

  export interface PropertyHole {
    type: HoleType.Property;
    path: number[];
    name: string;
  }

  export interface TextHole {
    type: HoleType.Text;
    path: number[];
  }
}

type NodeTypeMap = {
  [Node.ELEMENT_NODE]: Element;
  [Node.TEXT_NODE]: Text;
  [Node.COMMENT_NODE]: Comment;
};

export class DOMTemplate {
  private readonly _template: HTMLTemplateElement;
  private readonly _holes: Hole[];

  static parse(
    strings: readonly string[],
    values: readonly unknown[],
    mode: TemplateMode,
    token: string,
    document: Document,
  ) {
    DEBUG: {
      if (!TOKEN_PATTERN.test(token)) {
        throw new DOMAdapterError(
          `Tokens must match pattern /${TOKEN_PATTERN.source}/, but got "${token}".`,
        );
      }
    }

    const template = document.createElement('template');
    const marker = createMarker(token);
    const html = stripWhitespaces(strings.join(marker));

    if (mode === 'html') {
      template.setHTMLUnsafe(html);
    } else {
      template.setHTMLUnsafe(`<${mode}>${html}</${mode}>`);
      template.content.replaceChildren(
        ...template.content.firstChild!.childNodes,
      );
    }

    return parseTemplate(strings, values, template, marker);
  }

  constructor(template: HTMLTemplateElement, holes: Hole[]) {
    this._template = template;
    this._holes = holes;
  }

  render(): DOMBlock {
    const fragment = this._template.content.cloneNode(true) as DocumentFragment;
    const holes = this._holes;
    const parts: DOMPart[] = new Array(holes.length);
    let currentNode: Node | null = fragment;
    let currentPath: number[] = [];

    for (let i = 0, l = holes.length; i < l; i++) {
      const hole = holes[i]!;
      const nextNode = navigateNode(currentNode, currentPath, hole.path);
      if (nextNode === null) {
        throw DOMAdapterError.withNode(
          currentNode,
          'There is no node indicated by the hole, possibly because the template has been modified.',
        );
      }
      currentNode = nextNode;
      currentPath = hole.path;
      parts[i] = resolvePart(hole, currentNode);
    }

    if (
      fragment.childNodes.length === 0 ||
      (holes.length > 0 && isFirstRootNodeHole(holes[0]!))
    ) {
      // DOMBlock requires its `childNodes` to be non-empty. Insert
      // a placeholder comment as a static anchor when the template has no
      // children, or when the first child is a hole (comment placeholder that
      // will be replaced) so ChildNodePart has a preceding node for block
      // insertion and replacement.
      fragment.prepend(fragment.ownerDocument.createComment(''));
    }

    return new DOMBlock(
      fragment,
      { startNode: fragment.firstChild!, endNode: fragment.lastChild! },
      parts,
    );
  }
}

function advanceNode(cursor: Cursor): Node | null {
  let currentNode: Node | null = cursor.node;
  let nextNode: Node | null;
  if ((nextNode = currentNode.firstChild) !== null) {
    cursor.path.push(0);
  } else {
    while ((nextNode = currentNode.nextSibling) === null) {
      if ((currentNode = currentNode.parentNode) === null) {
        return null;
      }
      cursor.path.pop();
    }
    cursor.path[cursor.path.length - 1]!++;
  }
  cursor.node = nextNode;
  return nextNode;
}

function collectAttributeHoles(
  element: Element,
  strings: readonly string[],
  marker: string,
  holes: Hole[],
  path: number[],
): void {
  for (const name of element.getAttributeNames()) {
    const value = element.getAttribute(name)!;
    let hole: Hole;

    if (name === marker && value === '') {
      hole = {
        type: HoleType.Element,
        path: path.slice(),
      };
    } else if (value === marker) {
      const caseSensitiveName = extractAttributeName(strings[holes.length]!);

      DEBUG: {
        if (caseSensitiveName?.toLowerCase() !== name) {
          throw DOMAdapterError.withNode(
            element.getAttributeNode(name)!,
            `The attribute name must be "${name}", but got "${caseSensitiveName}". There are unclosed tags or duplicate attributes.`,
          );
        }
      }

      switch (caseSensitiveName[0]) {
        case '@':
          hole = {
            type: HoleType.Event,
            path: path.slice(),
            name: caseSensitiveName.slice(1),
          };
          break;
        case '$':
          hole = {
            type: HoleType.Live,
            path: path.slice(),
            name: caseSensitiveName.slice(1),
          };
          break;
        case '.':
          hole = {
            type: HoleType.Property,
            path: path.slice(),
            name: caseSensitiveName.slice(1),
          };
          break;
        default:
          hole = {
            type: HoleType.Attribute,
            path: path.slice(),
            name: caseSensitiveName,
          };
          break;
      }
    } else {
      DEBUG: {
        if (name.includes(marker)) {
          throw DOMAdapterError.withNode(
            element.getAttributeNode(name)!,
            'Expressions are not allowed as an attribute name.',
          );
        }
        if (value.includes(marker)) {
          throw DOMAdapterError.withNode(
            element.getAttributeNode(name)!,
            'Expressions inside an attribute must make up the entire attribute value.',
          );
        }
      }
      continue;
    }

    holes.push(hole);
    element.removeAttribute(name);
  }
}

function createCursor(node: Node): Cursor {
  return {
    node,
    path: [],
  };
}

function createMarker(token: string): string {
  return `?$${token}`;
}

function discardNode(cursor: Cursor): Node | null {
  const currentNode: Node | null = cursor.node;
  cursor.path[cursor.path.length - 1]!--;
  const nextNode: Node | null = advanceNode(cursor);
  (currentNode as ChildNode).remove();
  return nextNode;
}

function ensureNodeType<K extends keyof NodeTypeMap>(
  node: Node,
  expectedType: K,
): asserts node is NodeTypeMap[K] {
  if (node.nodeType !== expectedType) {
    throw DOMAdapterError.withNode(
      node,
      `Expected node of type ${expectedType}, but received ${node.nodeType}.`,
    );
  }
}

function extractAttributeName(s: string): string | undefined {
  return s.match(ATTRIBUTE_NAME_PATTERN)?.[0];
}

function isFirstRootNodeHole(hole: Hole): boolean {
  return (
    hole.type === HoleType.ChildNode &&
    hole.path.length === 1 &&
    hole.path[0] === 0
  );
}

function navigateNode(
  sourceNode: Node,
  sourcePath: number[],
  targetPath: number[],
): Node | null {
  const sourceLevel = sourcePath.length;
  const targetLevel = targetPath.length;
  let targetNode: Node | null = sourceNode;

  // Find the first level where paths differ.
  let prefixIndex = 0;
  while (
    prefixIndex < sourceLevel &&
    prefixIndex < targetLevel &&
    sourcePath[prefixIndex] === targetPath[prefixIndex]
  ) {
    prefixIndex++;
  }

  // Go up from current node to the common ancestor.
  let pivotNode: Node | null = null;
  let pivotIndex: number = 0;
  for (let i = sourceLevel - 1; i >= prefixIndex; i--) {
    pivotIndex = sourcePath[i]!;
    pivotNode = targetNode;
    // SAFETY: The traversal always starts from the fragment root, and
    // currentPath is the path from a previous successful traversal, so
    // currentNode is always a descendant of the fragment. We never ascend
    // past the fragment itself.
    targetNode = targetNode.parentNode!;
  }

  // Move horizontally from the old child to the new target at the divergence
  // level.
  if (
    pivotNode !== null &&
    prefixIndex < targetLevel &&
    pivotIndex < targetPath[prefixIndex]!
  ) {
    const targetIndex = targetPath[prefixIndex]!;
    targetNode = pivotNode;
    for (let i = pivotIndex; i < targetIndex; i++) {
      if ((targetNode = targetNode.nextSibling) === null) {
        return null;
      }
    }
    prefixIndex++;
  }

  // Descend from current node to the target.
  for (let i = prefixIndex, l = targetPath.length; i < l; i++) {
    if ((targetNode = targetNode.firstChild) === null) {
      return null;
    }
    const targetIndex = targetPath[i]!;
    for (let j = 0; j < targetIndex; j++) {
      if ((targetNode = targetNode.nextSibling) === null) {
        return null;
      }
    }
  }

  return targetNode;
}

function parseTemplate(
  strings: readonly string[],
  values: readonly unknown[],
  template: HTMLTemplateElement,
  marker: string,
): DOMTemplate {
  const cursor = createCursor(template.content);
  const holes: Hole[] = [];
  let currentNode = advanceNode(cursor);

  while (currentNode !== null) {
    switch (currentNode.nodeType) {
      case NODE_TYPE_ELEMENT:
        DEBUG: {
          if ((currentNode as Element).localName.includes(marker)) {
            throw DOMAdapterError.withNode(
              currentNode,
              'Expressions are not allowed as a tag name.',
            );
          }
        }
        if ((currentNode as Element).hasAttributes()) {
          collectAttributeHoles(
            currentNode as Element,
            strings,
            marker,
            holes,
            cursor.path,
          );
        }
        break;
      case NODE_TYPE_TEXT: {
        const components = (currentNode as Text).data
          .split(marker)
          .map(stripWhitespaces);
        const suffixIndex = components.length - 1;
        const suffixComponent = components[suffixIndex]!;

        for (let i = 0; i < suffixIndex; i++) {
          const prefixComponent = components[i]!;
          if (prefixComponent !== '') {
            const prefixNode = currentNode;
            currentNode = (currentNode as Text).splitText(0);
            (prefixNode as Text).data = prefixComponent;
            advanceNode(cursor);
          }
          holes.push({
            type: HoleType.Text,
            path: cursor.path.slice(),
          });
          currentNode = (currentNode as Text).splitText(0);
          advanceNode(cursor);
        }

        if (suffixComponent === '') {
          currentNode = discardNode(cursor);
          continue;
        }

        (currentNode as Text).data = suffixComponent;
        break;
      }
      case NODE_TYPE_COMMENT:
        if (
          stripTrailingSlash((currentNode as Comment).data).trim() === marker
        ) {
          holes.push({
            type: HoleType.ChildNode,
            path: cursor.path.slice(),
          });
          (currentNode as Comment).data = '';
        } else {
          DEBUG: {
            if ((currentNode as Comment).data.includes(marker)) {
              throw DOMAdapterError.withNode(
                currentNode,
                'Expressions inside a tag must represent the entire tag',
              );
            }
          }
        }
        break;
    }
    currentNode = advanceNode(cursor);
  }

  if (holes.length !== values.length) {
    throw DOMAdapterError.withNode(
      template.content,
      `The number of holes must be ${values.length}, but got ${holes.length}. Multiple holes indicate the same attribute.`,
    );
  }

  return new DOMTemplate(template, holes);
}

function resolvePart(hole: Hole, node: Node): DOMPart {
  switch (hole.type) {
    case HoleType.Attribute:
      ensureNodeType(node, NODE_TYPE_ELEMENT);
      switch (hole.name.toLowerCase()) {
        case 'class':
          return new ClassPart(node, hole.name);
        case 'style':
          return new StylePart(node, hole.name);
        default:
          return new AttributePart(node, hole.name);
      }
    case HoleType.Event:
      ensureNodeType(node, NODE_TYPE_ELEMENT);
      return new EventPart(node, hole.name);
    case HoleType.ChildNode:
      ensureNodeType(node, NODE_TYPE_COMMENT);
      return new ChildNodePart(node);
    case HoleType.Element:
      ensureNodeType(node, NODE_TYPE_ELEMENT);
      return new ElementPart(node);
    case HoleType.Live:
      ensureNodeType(node, NODE_TYPE_ELEMENT);
      return new LivePart(node, hole.name);
    case HoleType.Property:
      ensureNodeType(node, NODE_TYPE_ELEMENT);
      return new PropertyPart(node, hole.name);
    case HoleType.Text:
      ensureNodeType(node, NODE_TYPE_TEXT);
      return new CharacterDataPart(node);
  }
}

function stripTrailingSlash(s: string): string {
  return s.at(-1) === '/' ? s.slice(0, -1) : s;
}

function stripWhitespaces(s: string): string {
  if (LEADING_NEWLINE_PATTERN.test(s)) {
    s = s.trimStart();
  }
  if (TRAILING_NEWLINE_PATTERN.test(s)) {
    s = s.trimEnd();
  }
  return s;
}
