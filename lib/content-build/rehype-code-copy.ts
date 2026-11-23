import { visit } from 'unist-util-visit';
import type { Element, Root } from 'hast';

const copySvgChildren: Element[] = [
  { type: 'element', tagName: 'path', properties: { d: 'M0 6.75C0 5.784.784 5 1.75 5h1.5a.75.75 0 0 1 0 1.5h-1.5a.25.25 0 0 0-.25.25v7.5c0 .138.112.25.25.25h7.5a.25.25 0 0 0 .25-.25v-1.5a.75.75 0 0 1 1.5 0v1.5A1.75 1.75 0 0 1 9.25 16h-7.5A1.75 1.75 0 0 1 0 14.25Z' }, children: [] },
  { type: 'element', tagName: 'path', properties: { d: 'M5 1.75C5 .784 5.784 0 6.75 0h7.5C15.216 0 16 .784 16 1.75v7.5A1.75 1.75 0 0 1 14.25 11h-7.5A1.75 1.75 0 0 1 5 9.25Zm1.75-.25a.25.25 0 0 0-.25.25v7.5c0 .138.112.25.25.25h7.5a.25.25 0 0 0 .25-.25v-7.5a.25.25 0 0 0-.25-.25Z' }, children: [] }
];

const copySvg: Element = {
  type: 'element',
  tagName: 'svg',
  properties: { 'aria-hidden': 'true', viewBox: '0 0 16 16', width: '1rem', height: '1rem', fill: 'currentColor' },
  children: copySvgChildren
};

export function rehypeCodeCopy() {
  return (tree: Root) => {
    visit(tree, 'element', (node: Element, index, parent) => {
      // Must be <pre> element
      if (node.tagName !== 'pre' || !parent || index === undefined) return;

      const wrapper: Element = {
        type: 'element',
        tagName: 'div',
        properties: { className: ['code-wrapper'] },
        children: [
          {
            type: 'element',
            tagName: 'button',
            properties: {
              className: ['copy-button'],
              'aria-label': 'Copy code',
              type: 'button',
            },
            children: [copySvg],
          },
          node, // Original <pre> element
        ],
      };
      parent.children[index] = wrapper;
    });
  };
}
