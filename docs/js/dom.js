// Small helpers for making page elements.

/** Makes an element. Text always goes in as text, never as HTML. */
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === 'class') node.className = value;
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else node[key] = value;
  }
  node.append(...children.filter((c) => c !== null && c !== undefined && c !== false && c !== ''));
  return node;
}

/** A name that may break after - _ / . and before a new capital. */
export const breakable = (name) => name.split(/(?<=[-_/.])(?=\w)|(?<=[a-z])(?=[A-Z])/).flatMap((part, i) => (i ? [el('wbr'), part] : [part]));

export const outside = { target: '_blank', rel: 'noopener' };
