const OWNER = "[data-npc-id], [data-player-id]";

const focusKey = el => [
  el.tagName, el.name ?? "", JSON.stringify({ ...el.dataset }), JSON.stringify({ ...el.parentElement?.closest(OWNER)?.dataset })
].join("|");

export function markFocus(root) {
  const el = document.activeElement;
  return root && el && el !== root && root.contains(el) ? { tag: el.tagName, key: focusKey(el) } : null;
}

export function restoreFocus(root, mark) {
  if ( !mark || root.contains(document.activeElement) ) return;
  [...root.querySelectorAll(mark.tag)].find(el => focusKey(el) === mark.key)?.focus({ preventScroll: true });
}
