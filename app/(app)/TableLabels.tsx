'use client';

import { useEffect } from 'react';

/** React marks a node it has hydrated (or created) with a __reactFiber$ key. */
const hydrated = (el: Element) => Object.keys(el).some((k) => k.startsWith('__reactFiber$'));

let retry: ReturnType<typeof setTimeout> | undefined;

/**
 * Copies each column's header text onto its cells as data-label, so tables can stack into cards on narrow screens.
 * Rows React hasn't hydrated yet are left alone (changing them first causes a hydration mismatch) and retried shortly.
 */
function label() {
  let waiting = false;
  document.querySelectorAll('.table-wrap table').forEach((table) => {
    const heads = [...table.querySelectorAll('thead th')].map((th) => (th.textContent ?? '').replace(/\*/g, '').trim());
    table.querySelectorAll('tbody tr, tfoot tr').forEach((tr) => {
      if (!hydrated(tr)) { waiting = true; return; }
      let col = 0;
      for (const td of Array.from(tr.children) as HTMLTableCellElement[]) {
        const l = heads[col] ?? '';
        if (td.dataset.label !== l) td.dataset.label = l;
        col += td.colSpan || 1;
      }
    });
  });
  clearTimeout(retry);
  if (waiting) retry = setTimeout(label, 100);
}

export default function TableLabels() {
  useEffect(() => {
    label();
    let queued = false;
    const obs = new MutationObserver(() => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => { queued = false; label(); });
    });
    obs.observe(document.body, { childList: true, subtree: true });
    return () => { obs.disconnect(); clearTimeout(retry); };
  }, []);
  return null;
}
