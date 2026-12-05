// Pure price + product-data helpers shared by the website AND the build scripts (sitemap, Google feed,
// ChatGPT feed). Keeping one copy means a product card, the product page, the structured data and the
// feeds can never disagree about a price.

// ─── price calculation (moved unchanged from AppContext) ─────────────────────
export function calcPriceCore(prod, qty, selOpts = {}) {
  if (!prod) return { total: 0, unit: 0, sqft: 0 };

  // Helper: apply option add-ons to a base price
  function applyOpts(base, opts, selOpts, skipKey, sqftW, sqftH, qty, pieces, perPieceMode) {
    let total = base;
    (opts||[]).filter(g => g.key !== skipKey).forEach(g => {
      const o = g.opts?.find(o => o.id === selOpts?.[g.key]);
      if (!o) return;
      const t = o.price_type || 'multiplier';
      const v = parseFloat(o.price_val ?? o.m ?? 1) || 0;
      if      (t === 'multiplier') total *= v;
      else if (t === 'percent')    total += base * (v / 100);
      else if (t === 'fixed')      total += v;
      else if (t === 'per_unit') {
        // Price PER PIECE (e.g. a stake for every sign). Optional price breaks: "1:2.00, 25:1.50, 100:1.20"
        let rate = v;
        const brk = String(o.unit_tiers || '').split(',').map(x => x.split(':').map(n => parseFloat(n))).filter(a => a.length === 2 && a[0] > 0 && a[1] >= 0).sort((a, b) => a[0] - b[0]);
        brk.forEach(([bq, bp]) => { if ((pieces || 1) >= bq) rate = bp; });
        // Tiered products price the whole order, so multiply by pieces; sqft products price one piece (multiplied later)
        total += perPieceMode ? rate : rate * (pieces || 1);
      }
      else if (t === 'linear_ft') {
        // Linear footage = perimeter of the banner/sign: 2×(W+H)
        const custW = parseFloat(selOpts?._custW) || 0;
        const custH = parseFloat(selOpts?._custH) || 0;
        const w = custW || sqftW || 0;
        const h = custH || sqftH || 0;
        const perimeter = (w > 0 && h > 0) ? 2 * (w + h) : (w || h || qty || 1);
        total += v * perimeter;
      }
    });
    return total;
  }

  if (prod.sqft?.enabled) {
    let sqftVal = 0;
    let sqftW = 0, sqftH = 0;
    const selSizeId = selOpts?.size;
    if (selSizeId === 'custom') {
      sqftW = parseFloat(selOpts?._custW) || 0;
      sqftH = parseFloat(selOpts?._custH) || 0;
      sqftVal = sqftW * sqftH;
    } else {
      const sizeOpt = prod.opts?.find(g => g.key==='size')?.opts?.find(o => o.id===selSizeId);
      sqftVal = sizeOpt?.sqft || 0;
      if (sizeOpt?.w) {
        // Explicit w/h stored in admin
        sqftW = sizeOpt.w;
        sqftH = sizeOpt.h || (sqftVal / sqftW);
      } else {
        // Parse from label e.g. "2×4 ft", "2x4", "2×4"
        const match = (sizeOpt?.l || sizeOpt?.id || '').match(/(\d+(?:\.\d+)?)\s*[x×]\s*(\d+(?:\.\d+)?)/i);
        if (match) {
          sqftW = parseFloat(match[1]);
          sqftH = parseFloat(match[2]);
        } else {
          sqftW = 0;
          sqftH = 0;
        }
      }
    }
    const baseUnit = Math.max(sqftVal, prod.sqft.min||1) * (prod.sqft.rate||6.5);
    const unitCost = applyOpts(baseUnit, prod.opts, selOpts, 'size', sqftW, sqftH, sqftW, Math.max(qty||1, 1), true);
    const pieces = Math.max(qty||1, 1);
    // Bulk discount: find the highest qty threshold this order qualifies for
    const bulkTiers = [...(prod.sqft.bulk_discounts || [])].sort((a, b) => a.qty - b.qty);
    let discountPct = 0;
    for (const t of bulkTiers) { if (pieces >= t.qty) discountPct = t.pct; }
    const discountedUnitCost = unitCost * (1 - discountPct / 100);
    return { total: +(discountedUnitCost * pieces).toFixed(2), unit: +discountedUnitCost.toFixed(4), sqft: sqftVal, discountPct };
  }
  const sortedTiers = [...(prod.pricing || [])].sort((a, b) => a.q - b.q);
  if (!sortedTiers.length) return { total: 0, unit: 0, sqft: 0 };
  let tier = sortedTiers.find(t => t.q === qty);
  let interpolatedBase = null;
  if (!tier) {
    // Quantity doesn't match a tier exactly — interpolate between the two nearest tiers
    // instead of silently defaulting to the first (cheapest) tier's price.
    const q = Math.max(sortedTiers[0].q, Math.min(qty || sortedTiers[0].q, sortedTiers[sortedTiers.length - 1].q));
    let lo = sortedTiers[0], hi = sortedTiers[sortedTiers.length - 1];
    for (let i = 0; i < sortedTiers.length - 1; i++) {
      if (q >= sortedTiers[i].q && q <= sortedTiers[i + 1].q) { lo = sortedTiers[i]; hi = sortedTiers[i + 1]; break; }
    }
    const frac = hi.q === lo.q ? 0 : (q - lo.q) / (hi.q - lo.q);
    interpolatedBase = lo.p + (hi.p - lo.p) * frac;
    tier = lo;
  }
  const ti = sortedTiers.indexOf(tier);
  // Check if selected size has its own direct prices
  const sizeGroup = prod.opts?.find(g => g.key === 'size');
  const sizeOpt = sizeGroup?.opts?.find(o => o.id === selOpts?.size);
  const sizePrice = sizeOpt?.size_prices?.[ti];
  if (sizePrice > 0) {
    // Use direct size price, then apply non-size option multipliers
    const base = sizePrice;
    const total = +applyOpts(base, prod.opts, selOpts, 'size', 0, 0, qty, qty || 1, false).toFixed(2);
    return { total, unit: +(total/(qty||1)).toFixed(4), sqft: 0 };
  }
  const total = +applyOpts(interpolatedBase ?? tier.p, prod.opts, selOpts, null, 0, 0, qty, qty || 1, false).toFixed(2);
  return { total, unit: +(total/(qty||1)).toFixed(4), sqft: 0 };
}

// The options the product page selects when it first opens: the first enabled option in each group.
export function defaultOpts(prod) {
  const d = {};
  (prod?.opts || []).forEach(g => { const f = g.opts?.find(o => !o.disabled); if (f) d[g.key] = f.id; });
  return d;
}

// Label and sticker products use their own configurator: first quantity tier × size factor of the first listed size
// (same maths as LabelConfigurator.jsx).
function labelStartingPrice(prod) {
  const first = prod?.pricing?.[0];
  const base = Number(first?.p);
  if (!(base > 0)) return 0;
  const sizes = Array.isArray(prod.lbl_sizes) && prod.lbl_sizes.length ? prod.lbl_sizes : ['2" × 2"'];
  const parts = String(sizes[0]).replace(/"/g, '').split(/[×x]/i).map(x => parseFloat(x.trim()));
  const area = parts.length === 2 && !isNaN(parts[0]) && !isNaN(parts[1]) && !String(sizes[0]).includes('Custom') ? parts[0] * parts[1] : 1;
  const factor = !area || area <= 0 ? 1 : Math.max(1, Math.sqrt(area));
  return +(base * factor).toFixed(2);
}

// The price the product page shows when it first opens (default options, smallest quantity).
// Product cards, structured data and the Google / ChatGPT feeds all use this.
export function startingPrice(prod) {
  try {
    if (prod?.label_configurator) return labelStartingPrice(prod);
    const qty = prod?.pricing?.[0]?.q ?? 1;
    const t = calcPriceCore(prod, qty, defaultOpts(prod)).total;
    if (Number.isFinite(t) && t > 0) return t;
  } catch { /* fall through to the table price */ }
  const base = Number(prod?.pricing?.[0]?.p);
  return Number.isFinite(base) && base > 0 ? base : 0;
}

// Lowest and highest price across the quantity tiers with default options (for AggregateOffer).
export function priceRange(prod) {
  const defs = defaultOpts(prod);
  const vals = (prod?.pricing || []).map(t => { try { return calcPriceCore(prod, t.q, defs).total; } catch { return 0; } })
    .filter(n => Number.isFinite(n) && n > 0);
  const low = startingPrice(prod);
  const all = low > 0 ? vals.concat(low) : vals;
  return all.length ? { low: Math.min(...all), high: Math.max(...all) } : { low: 0, high: 0 };
}

// ─── defence against malformed data saved in Admin ──────────────────────────
const num = v => {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(/[^0-9.\-]/g, ''));
  return Number.isFinite(n) ? n : NaN;
};
const strList = (v, fb) => {
  const a = Array.isArray(v) ? v : typeof v === 'string' ? v.split(',') : null;
  if (!a) return fb;
  const out = a.map(x => String(x ?? '').trim()).filter(Boolean);
  return out.length ? out : fb;
};

// A tier with no quantity, or a price that is not a number, used to crash the whole page ("Something went wrong").
// This keeps only usable tiers, turns "100"/"$44.80" into numbers, and falls back to the built-in data if nothing is usable.
export function cleanProduct(p, fb) {
  const out = { ...p };
  const tiers = (Array.isArray(p.pricing) ? p.pricing : [])
    .map(t => ({ ...t, q: num(t?.q), p: num(t?.p) }))
    .filter(t => t.q > 0 && t.p >= 0);
  out.pricing = tiers.length ? tiers : (fb?.pricing || []);
  out.imgs = Array.isArray(p.imgs) ? p.imgs.filter(x => typeof x === 'string' && x.length)
    : (typeof p.imgs === 'string' && p.imgs ? [p.imgs] : []);
  out.opts = Array.isArray(p.opts) ? p.opts.filter(g => g && Array.isArray(g.opts)) : (fb?.opts || []);
  if (p.sqft !== undefined && (p.sqft === null || typeof p.sqft !== 'object')) out.sqft = fb?.sqft;
  ['lbl_shapes', 'lbl_sizes', 'lbl_stocks', 'lbl_ink', 'lbl_finishing'].forEach(k => {
    if (p[k] !== undefined) out[k] = strList(p[k], fb?.[k]);
  });
  return out;
}
