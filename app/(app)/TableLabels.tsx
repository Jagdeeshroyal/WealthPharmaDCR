'use client';

import { useEffect } from 'react';

/** Copies each column's header text onto its cells as data-label, so tables can stack into cards on narrow screens. */
function label() {
  document.querySelectorAll('.table-wrap table').forEach((table) => {
    const heads = [...table.querySelectorAll('thead th')].map((th) => (th.textContent ?? '').replace(/\*/g, '').trim());
    table.querySelectorAll('tbody tr, tfoot tr').forEach((tr) => {
      let col = 0;
      for (const td of Array.from(tr.children) as HTMLTableCellElement[]) {
        const l = heads[col] ?? '';
        if (td.dataset.label !== l) td.dataset.label = l;
        col += td.colSpan || 1;
      }
    });
  });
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
    return () => obs.disconnect();
  }, []);
  return null;
}
