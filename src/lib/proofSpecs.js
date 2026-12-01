// Turns the order's one-line item summary into a tidy list for the proof page.
// Input looks like: "100x Business Cards (Matte + 3.5" x 2") — Express, 50x Flyers (Gloss)"
// (written by buildItemsStr in TransactionalPages.jsx: items split by ", ", options joined by " + ").
export function parseOrderItems(str) {
  return String(str || '').split(',').map(s => s.trim()).filter(Boolean).map(raw => {
    let s = raw, speed = '', qty = '', options = [];
    const sp = s.match(/\s+[—–-]\s+(Express|Rush)\s*$/i);
    if (sp) { speed = sp[1][0].toUpperCase() + sp[1].slice(1).toLowerCase(); s = s.slice(0, sp.index); }
    const q = s.match(/^(\d[\d,]*)\s*x\s+/i);
    if (q) { qty = q[1].replace(/,/g, ''); s = s.slice(q[0].length); }
    s = s.trim();
    if (s.endsWith(')')) {
      let depth = 0, i = s.length - 1;
      for (; i >= 0; i--) {
        if (s[i] === ')') depth++;
        else if (s[i] === '(') { depth--; if (depth === 0) break; }
      }
      if (i > 0) { options = s.slice(i + 1, -1).split(' + ').map(x => x.trim()).filter(Boolean); s = s.slice(0, i).trim(); }
    }
    return { qty, name: s || raw, options, speed };
  });
}
