// Clean-up for data that comes from Admin, Supabase or the visitor's browser storage.
// A single odd entry (a blank row, a number where text is expected) used to crash EVERY page with
// "Something went wrong". These helpers keep only usable entries and fill safe defaults instead.

const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const numOr = (v, d) => { const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(/[^0-9.\-]/g, '')); return Number.isFinite(n) ? n : d; };

// Lists of overrides keyed by id (products, categories)
export const cleanOverrideList = v => (Array.isArray(v) ? v.filter(o => isObj(o) && typeof o.id === 'string' && o.id) : []);

// Blog posts and custom pages
export function cleanPages(v) {
  return (Array.isArray(v) ? v : []).filter(p => isObj(p) && typeof p.slug === 'string' && p.slug).map(p => ({
    ...p,
    title: String(p.title ?? ''),
    content: typeof p.content === 'string' ? p.content : '',
    metaDesc: typeof p.metaDesc === 'string' ? p.metaDesc : '',
  }));
}

// Shopping cart kept in the visitor's browser
export function cleanCart(v) {
  return (Array.isArray(v) ? v : []).filter(isObj).map(i => {
    const price = numOr(i.price, 0);
    const bd = isObj(i.breakdown) && Number.isFinite(Number(i.breakdown.base)) && Array.isArray(i.breakdown.lines)
      ? i.breakdown : { base: price, lines: [] };
    return {
      ...i,
      name: String(i.name ?? 'Item'),
      qty: Math.max(1, numOr(i.qty, 1)),
      price,
      unitPrice: numOr(i.unitPrice, 0),
      taFee: numOr(i.taFee, 0),
      opts: Array.isArray(i.opts) ? i.opts.map(o => String(o ?? '')).filter(Boolean) : [],
      imgs: Array.isArray(i.imgs) ? i.imgs.filter(x => typeof x === 'string' && x) : [],
      breakdown: bd,
      cartId: i.cartId ?? (Date.now() + Math.random()),
    };
  });
}
