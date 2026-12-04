import { useState, useEffect, useRef, lazy, Suspense } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp, sendEmailJS, sendTelegram, imgUrl } from '../context/AppContext';
import { buildEmail, buildAlertEmail, alertRecipients } from '../lib/emailBuilder';
import { SHOP } from '../data/shop';
import { getTaxInfo, DEFAULT_TAX } from '../data/products';
import ICONS from '../components/Icons';

// Loaded only when a customer actually uploads an image in the artwork step —
// keeps this off the initial bundle for every other page on the site.
const BackgroundRemover = lazy(() => import('../components/BackgroundRemover'));

// Turns a customer's own filename into a storage-safe name. Keeps what they
// called it ("front", "back", "logo-final") but strips characters that break
// URLs (spaces, brackets, accents, slashes).
function safeFileName(name) {
  const dot = name.lastIndexOf('.');
  const ext = ((dot > 0 ? name.slice(dot + 1) : '') || 'pdf').toLowerCase().replace(/[^a-z0-9]/g, '') || 'pdf';
  const base = (dot > 0 ? name.slice(0, dot) : name)
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9._-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[_.-]+|[_.-]+$/g, '')
    .slice(0, 80) || 'artwork';
  return { base, ext };
}
// Unique name within one order's folder, so two files both called "front.png"
// don't overwrite each other.
function uniqueFileName(originalName, used) {
  const { base, ext } = safeFileName(originalName);
  let name = `${base}.${ext}`, i = 2;
  while (used.has(name.toLowerCase())) name = `${base}-${i++}.${ext}`;
  used.add(name.toLowerCase());
  return name;
}
// Today's date in Toronto (YYYY-MM-DD) — uploads are grouped by day so they
// sort chronologically in Supabase.
function torontoDate() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Toronto' });
}

// ── CART ──────────────────────────────────────────────────────────────────────
// One receipt line per item, plus a "Price:" line that itemises the base price and each option's cost.
function receiptItemLines(c) {
  const head = `• ${c.qty}x ${c.name}${c.opts?.length ? ' (' + c.opts.join(' + ') + ')' : ''}${c.turnaround && c.turnaround !== 'standard' ? ' — ' + (c.turnaround === 'express' ? 'Express' : 'Rush') : ''}`;
  const bd = c.breakdown;
  if (!bd) return [head];
  const m = n => `${n >= 0 ? '+' : '-'}$${Math.abs(n).toFixed(2)}`;
  const parts = [`Base $${bd.base.toFixed(2)}`, ...bd.lines.map(l => `${l.label} ${m(l.amount)}`)];
  if (c.taFee > 0) parts.push(`${c.turnaround === 'rush' ? 'Rush' : 'Express'} ${m(c.taFee)}`);
  return parts.length > 1 ? [head, `   Price: ${parts.join(', ')}`] : [head];
}

export function CartPage() {
  const { cart, removeFromCart, pricing, cartSubtotal } = useApp();
  const navigate = useNavigate();
  // Province isn't known yet at this step (chosen during checkout) — show
  // GST-only as a conservative estimate; the real, correct rate is applied
  // once the customer enters their shipping province at checkout.
  const hst = +(cartSubtotal * DEFAULT_TAX.rate).toFixed(2);
  const total = +(cartSubtotal + hst).toFixed(2);

  if (cart.length === 0) return (
    <div style={{ minHeight: '52vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14, textAlign: 'center', padding: 40 }}>
      <div style={{ display: 'flex', justifyContent: 'center', color: 'var(--mu)' }}>{ICONS.cart(56)}</div>
      <div className="D" style={{ fontSize: 28 }}>Your Cart is Empty</div>
      <p style={{ fontSize: 13, color: 'var(--mu)' }}>Browse our products and add items to get started.</p>
      <button className="btn btn-primary" onClick={() => navigate('/products')}>Shop All Products →</button>
    </div>
  );

  return (
    <div style={{ padding: '36px 0 76px' }}>
      <div className="W">
        <h1 className="D" style={{ fontSize: 'clamp(28px,4vw,46px)', marginBottom: 24 }}>Your Cart</h1>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 330px', gap: 24, alignItems: 'start' }} className="cart-layout">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {cart.map(item => {
              const thumb = item.imgs?.find(x=>x?.length) || item.img || '';
              return (
              <div key={item.cartId} style={{ display: 'flex', alignItems: 'center', gap: 14, background: 'var(--sf)', border: '1px solid var(--bd)', borderRadius: 'var(--rl)', padding: 14 }}>
                <div style={{ width: 60, height: 60, borderRadius: 8, overflow: 'hidden', flexShrink: 0, background: 'var(--s2)', border: '1px solid var(--bd)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  {thumb ? <img src={imgUrl(thumb, 120)} alt={item.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} loading="lazy" /> : <span style={{ display: 'flex', color: 'var(--mu)' }}>{ICONS.printer(22)}</span>}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 5 }}>{item.name}</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, alignItems: 'center' }}>
                    <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--mu)' }}>Qty: {item.qty}</span>
                    {(item.opts || []).map((o, i) => <span key={i} style={{ fontSize: 10, background: 'var(--s2)', border: '1px solid var(--bd)', borderRadius: 4, padding: '2px 7px', color: 'var(--mu)' }}>{o}</span>)}
                  </div>
                </div>
                <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 800, fontSize: 22, color: 'var(--o)', flexShrink: 0, minWidth: 72, textAlign: 'right' }}>${item.price.toFixed(2)}</div>
                <button onClick={() => removeFromCart(item.cartId)} style={{ color: 'var(--mu)', padding: 6, borderRadius: 6, fontSize: 15, cursor: 'pointer', background: 'none', border: 'none', flexShrink: 0 }}
                  onMouseEnter={e => { e.currentTarget.style.color = '#ef4444'; e.currentTarget.style.background = 'rgba(239,68,68,.1)'; }}
                  onMouseLeave={e => { e.currentTarget.style.color = 'var(--mu)'; e.currentTarget.style.background = 'none'; }}
                >{ICONS.close(15)}</button>
              </div>
            );})}
            <div style={{ background: 'rgba(249,115,22,.06)', border: '1px solid rgba(249,115,22,.15)', borderRadius: 10, padding: '13px 17px', fontSize: 13, color: 'var(--mu)' }}>
              <strong style={{ color: 'var(--tx)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>{ICONS.paperclip(13)} Artwork:</strong> You can upload your files at checkout, or email them to <strong style={{ color: 'var(--o)' }}>info@nexacustoms.ca</strong> after ordering. We accept PDF, AI, EPS, PNG/JPG (300dpi+).
            </div>
          </div>
          <div style={{ background: 'var(--sf)', border: '1px solid var(--bd)', borderRadius: 'var(--rl)', padding: 22, position: 'sticky', top: 76 }} className="cart-sum">
            <div className="D" style={{ fontSize: 20, marginBottom: 16 }}>Order Summary</div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--mu)', marginBottom: 7 }}><span>Subtotal</span><span>${cartSubtotal.toFixed(2)}</span></div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--mu)', marginBottom: 7 }}><span>Shipping</span><span style={{ color: 'var(--gr)' }}>Calculated at checkout</span></div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--mu)', marginBottom: 7 }}><span>Tax (est.)</span><span>${hst.toFixed(2)}</span></div>
            <div style={{ height: 1, background: 'var(--bd)', margin: '12px 0' }} />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontWeight: 700, fontSize: 14 }}>Est. Total</span>
              <span style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 900, fontSize: 26, color: 'var(--o)' }}>${total.toFixed(2)}</span>
            </div>
            <button className="btn btn-primary" style={{ width: '100%', justifyContent: 'center', fontSize: 15, padding: 14, marginTop: 18, borderRadius: 'var(--r)' }} onClick={() => navigate('/checkout')}>Proceed to Checkout →</button>
            <div style={{ textAlign: 'center', fontSize: 11, color: 'var(--mu)', marginTop: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5 }}>{ICONS.lock(12)} Secure checkout · SSL encrypted</div>
            <button onClick={() => navigate('/products')} style={{ display: 'block', width: '100%', textAlign: 'center', fontSize: 12, color: 'var(--mu)', marginTop: 10, cursor: 'pointer', background: 'none', border: 'none' }}>← Continue Shopping</button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── CHECKOUT ──────────────────────────────────────────────────────────────────
export function CheckoutPage() {
  const { cart, cartSubtotal, pricing, clearCart, showToast, ls, cfg, store, prods, notify } = useApp();
  const navigate = useNavigate();

  useEffect(() => { if (cart.length === 0) navigate('/products'); }, [cart.length]);

  // Builds an order-summary string that includes each item's selected options
  // (finish, size, grommets, hemming, etc.) — not just quantity and name.
  // Used everywhere an order gets saved or a notification gets sent, so those
  // selections are never silently dropped. Options within one item are
  // joined with ' + ' (not ', ') since Admin's print view does a naive
  // split(',') on this field to separate different cart items.
  function buildItemsStr() {
    return cart.map(i => `${i.qty}x ${i.name}${i.opts?.length ? ' (' + i.opts.join(' + ') + ')' : ''}${i.turnaround === 'express' ? ' — Express' : i.turnaround === 'rush' ? ' — Rush' : ''}`).join(', ');
  }

  useEffect(() => {
    if (cart.length > 0 && typeof window.gtag === 'function') {
      window.gtag('event', 'begin_checkout', { currency: 'CAD', value: cartSubtotal, items: cart.map(i => ({ item_id: i.id, item_name: i.name, quantity: i.qty || 1, price: i.unitPrice || 0 })) });
    }
  }, []);

  const [step, setStep] = useState(1);
  const [form, setForm] = useState({ fn: '', ln: '', email: '', phone: '', company: '', notes: '' });
  const [errors, setErrors] = useState({});
  const [shipping, setShipping] = useState({ address: '', city: '', province: 'ON', postal: '', country: 'Canada' });
  const [turnaround, setTurnaround] = useState('standard');
  const [payMethod, setPayMethod] = useState('stripe');
  const [stripeReady, setStripeReady] = useState(false);
  const [stripeCheckDone, setStripeCheckDone] = useState(false);
  const [stripeErr, setStripeErr] = useState('');
  const [placing, setPlacing] = useState(false);
  const [artworkFiles, setArtworkFiles] = useState([]);
  const [artworkUploading, setArtworkUploading] = useState(false);
  const [imageQueue, setImageQueue] = useState([]); // image files awaiting a bg-removal decision
  const [activeImage, setActiveImage] = useState(null);
  const [delivery, setDelivery] = useState('pickup');
  const [billing, setBilling] = useState({
    sameAsContact: true,
    name: '',
    fn: '', ln: '',
    address: '', city: 'Mississauga',
    province: 'ON', postal: '', country: 'Canada',
  });
  // Order number is created as soon as checkout opens (not when the order is
  // placed) so uploaded artwork can be filed under it right away.
  const [orderNo] = useState(() => 'NCX-' + Math.floor(1000000 + Math.random() * 9000000));
  const artworkNamesRef = useRef(new Set());
  const artworkRef = useRef(null);
  const stripeRef = useRef(null);
  const placingRef = useRef(false);        // synchronous lock: React state alone lets a fast double/triple click through
  const cardInfoRef = useRef(null);        // { brand, last4 } of the card used — for the receipt (never the full number)
  const retryPmRef = useRef(null);         // { id, amount } of a payment whose outcome we never heard back about
  const cardRef = useRef(null);

  // Cart items don't carry the full product record (just id/name/price/qty),
  // so look each one up to check its shipping rules. LabelsStickers items
  // have a timestamp appended to their id ('prodid-1234567'), so fall back
  // to a prefix match for those.
  function findProductFor(item) {
    return prods.find(p => p.id === item.id) || prods.find(p => p.cat === item.cat && item.id.startsWith(p.id + '-'));
  }
  const cartHasPickupOnlyItem = cart.some(item => findProductFor(item)?.pickupOnly);
  const pickupOnlyItemNames = cart.filter(item => findProductFor(item)?.pickupOnly).map(item => item.name);
  const shipSurcharge = cart.reduce((sum, item) => {
    const prod = findProductFor(item);
    if (!prod) return sum;
    return sum + (prod.shipSurcharge || 0) + (prod.shipSurchargePerUnit || 0) * (item.qty || 1);
  }, 0);

  // Pickup-only items force the whole order to pickup — can't split shipping
  // methods across items in a single order with this checkout flow.
  useEffect(() => {
    if (cartHasPickupOnlyItem && delivery !== 'pickup') setDelivery('pickup');
  }, [cartHasPickupOnlyItem]);

  const shipCost = delivery === 'pickup' ? 0 : (delivery === 'post' ? pricing.shipping_post : pricing.shipping_courier) + shipSurcharge;
  // Rush/express fee is now baked into item prices at the product configurator — no global surcharge
  const rushFee = 0;
  const taFeeTotal = +cart.reduce((s, i) => s + (i.taFee || 0), 0).toFixed(2);   // Express/Rush fees already inside item prices — for display only
  const carrierName = delivery === 'post' ? (store?.shipping_carrier || 'Canada Post') : (store?.courier_carrier_name || 'Courier');
  const subtotal = +(cartSubtotal + shipCost).toFixed(2);
  // Pickup orders are always taxed at Ontario's rate (goods supplied/picked up
  // in Mississauga regardless of the customer's home province). Shipped orders
  // are taxed based on the destination province the customer enters below.
  const taxInfo = getTaxInfo(delivery === 'pickup' ? 'ON' : shipping.province);
  const hst = +(subtotal * taxInfo.rate).toFixed(2);
  const total = +(subtotal + hst).toFixed(2);

  useEffect(() => {
    if (payMethod !== 'stripe' || step !== 4) return;
    setStripeReady(false);
    setStripeCheckDone(false);

    async function initStripe() {
      const pk = cfg.stripePk();
      if (!pk || pk.length < 10) { setStripeCheckDone(true); return; }
      // Load Stripe dynamically if not already loaded (saves 253KB on non-checkout pages)
      if (typeof window.Stripe === 'undefined') {
        await new Promise((resolve, reject) => {
          const s = document.createElement('script');
          s.src = 'https://js.stripe.com/v3/';
          s.onload = resolve;
          s.onerror = reject;
          document.head.appendChild(s);
        });
      }
      try {
        const stripe = window.Stripe(pk);
        const elements = stripe.elements({ appearance: { theme: 'night', variables: { colorPrimary: '#f97316', colorBackground: '#242429', colorText: '#f0ede8', borderRadius: '9px' } } });
        const card = elements.create('card', {
          hidePostalCode: true,
          style: { base: { color: '#f0ede8', fontSize: '14px', fontFamily: 'DM Sans,sans-serif', '::placeholder': { color: '#7c7c8a' } } }
        });
        setTimeout(() => {
          try { card.mount('#stripe-card-el'); setStripeReady(true); } catch(e) { console.warn('Card mount:', e.message); }
          setStripeCheckDone(true);
        }, 300);
        card.on('change', e => setStripeErr(e.error?.message || ''));
        stripeRef.current = stripe; cardRef.current = card;
        return true;
      } catch (e) { console.warn('Stripe init:', e.message); setStripeCheckDone(true); return true; }
    }

    // Try immediately, then poll every 200ms for up to 8 seconds
    if (!initStripe()) {
      let attempts = 0;
      const interval = setInterval(() => {
        attempts++;
        if (initStripe() || attempts > 40) {
          clearInterval(interval);
          if (attempts > 40) setStripeCheckDone(true);
        }
      }, 200);
      return () => clearInterval(interval);
    }
  }, [payMethod, step]);

  const upd = k => e => { setForm(f => ({ ...f, [k]: e.target.value })); setErrors(er => ({ ...er, [k]: '' })); };

  function validateStep1() {
    const errs = {};
    if (!form.fn.trim()) errs.fn = 'First name is required';
    if (!form.email.trim() || !form.email.includes('@')) errs.email = 'Valid email is required';
    if (!form.phone.trim()) errs.phone = 'Phone number is required';
    setErrors(errs);
    return Object.keys(errs).length === 0;
  }

  function validateStep2() {
    if (delivery === 'pickup') return true;
    const errs = {};
    if (!shipping.address.trim()) errs.ship_address = 'Street address is required';
    if (!shipping.city.trim()) errs.ship_city = 'City is required';
    if (!shipping.postal.trim()) errs.ship_postal = 'Postal code is required';
    else if (!/^[A-Za-z]\d[A-Za-z][\s]?\d[A-Za-z]\d$/.test(shipping.postal.trim())) errs.ship_postal = 'Enter a valid Canadian postal code (e.g. A1A 1A1)';
    setErrors(errs);
    return Object.keys(errs).length === 0;
  }

  function goNext() {
    if (step === 1 && !validateStep1()) return;
    if (step === 2 && !validateStep2()) return;
    if (step === 3 && typeof window.gtag === 'function') {
      window.gtag('event', 'add_payment_info', { currency: 'CAD', value: cartSubtotal });
    }
    setStep(s => Math.min(s + 1, 4));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  function goBack() { setStep(s => Math.max(s - 1, 1)); window.scrollTo({ top: 0, behavior: 'smooth' }); }

  async function uploadArtwork(file) {
    const supaUrl = cfg.supaUrl(); const supaKey = cfg.supaKey();
    if (!supaUrl || !supaKey || supaKey.length < 10) return null;
    // artwork/<date>/<order number>/<customer's own filename>
    const safeName = `artwork/${torontoDate()}/${orderNo}/${uniqueFileName(file.name, artworkNamesRef.current)}`;
    try {
      const res = await fetch(`${supaUrl}/storage/v1/object/nexa-media/${safeName}`, {
        method: 'POST', headers: { apikey: supaKey, Authorization: `Bearer ${supaKey}`, 'Content-Type': file.type || 'application/octet-stream' }, body: file,
      });
      if (res.ok) return `${supaUrl}/storage/v1/object/public/nexa-media/${safeName}`;
      const res2 = await fetch(`${supaUrl}/storage/v1/object/nexa-media/${safeName}`, {
        method: 'POST', headers: { 'Content-Type': file.type || 'application/octet-stream' }, body: file,
      });
      if (res2.ok) return `${supaUrl}/storage/v1/object/public/nexa-media/${safeName}`;
      return null;
    } catch { return null; }
  }

  async function handleArtworkSelect(e) {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    const allowed = ['pdf','ai','eps','psd','png','jpg','jpeg','svg','tiff','tif','zip'];
    const invalid = files.filter(f => !allowed.includes(f.name.split('.').pop().toLowerCase()));
    if (invalid.length) { showToast('Unsupported: ' + invalid[0].name); return; }
    const tooBig = files.filter(f => f.size > 50 * 1024 * 1024);
    if (tooBig.length) { showToast('Max 50MB per file'); return; }

    // Background removal / outline tool is only relevant to stickers & labels —
    // skip it entirely for other orders (banners, business cards, etc.)
    const isStickerOrder = cart.some(i => i.cat === 'labels-stickers');
    const bgEligible = isStickerOrder ? ['png','jpg','jpeg'] : [];
    const images = files.filter(f => bgEligible.includes(f.name.split('.').pop().toLowerCase()));
    const others = files.filter(f => !images.includes(f));

    if (others.length) {
      setArtworkUploading(true);
      const uploaded = [];
      for (const file of others) {
        const url = await uploadArtwork(file);
        uploaded.push({ name: file.name, size: file.size, url, file });
      }
      setArtworkUploading(false);
      setArtworkFiles(prev => [...prev, ...uploaded]);
      const ok = uploaded.filter(x => x.url).length;
      showToast(ok > 0 ? `${ok} file(s) uploaded!` : 'Upload failed — email files after ordering');
    }

    if (images.length) setImageQueue(q => [...q, ...images]);
    if (e.target) e.target.value = '';
  }

  // Pull the next queued image into the bg-removal widget once the previous one is done
  useEffect(() => {
    if (!activeImage && imageQueue.length > 0) {
      setActiveImage(imageQueue[0]);
      setImageQueue(q => q.slice(1));
    }
  }, [imageQueue, activeImage]);

  async function finishImageUpload(finalFile) {
    setActiveImage(null);
    setArtworkUploading(true);
    const url = await uploadArtwork(finalFile);
    setArtworkUploading(false);
    setArtworkFiles(prev => [...prev, { name: finalFile.name, size: finalFile.size, url, file: finalFile }]);
    showToast(url ? `${finalFile.name} uploaded!` : 'Upload failed — email files after ordering');
  }

  async function saveOrder(no, pmId = '') {
    const supaUrl = cfg.supaUrl(); const supaKey = cfg.supaKey();
    const itemsStr = buildItemsStr();
    if (supaUrl && supaKey && supaKey.length > 10) {
      const orderData = {
        id: no,
        order_number: no,
        customer_name: (form.fn + ' ' + form.ln).trim(),
        customer_email: form.email,
        customer_phone: form.phone,
        company: form.company || '',
        items: itemsStr,
        total,
        delivery,
        turnaround: [...new Set(cart.map(i => i.turnaround || 'standard'))].join(', '),   // per-item values (the old single value was always "standard")
        status: 'Order Received',
        source: 'Website',
        payment_method: payMethod,
        stripe_pm_id: pmId || '',
        artwork_urls: artworkFiles.filter(f => f.url).map(f => f.url).join(', '),
        artwork_files: artworkFiles.map(f => f.name).join(', '),
        notes: form.notes || '',
        created_at: new Date().toISOString(),
      };
      // Save with retries — the customer has already paid at this point, so a
      // brief network drop or 5xx must not lose the order. A repeat attempt that
      // returns 409 (duplicate id) means an earlier attempt actually went through.
      const postOrder = async (body) => {
        let lastErr = '';
        for (let attempt = 1; attempt <= 3; attempt++) {
          try {
            const ctrl = new AbortController();
            const timer = setTimeout(() => ctrl.abort(), 20000);
            const res = await fetch(supaUrl + '/rest/v1/orders', {
              method: 'POST',
              signal: ctrl.signal,
              headers: { 'Content-Type': 'application/json', apikey: supaKey, Authorization: 'Bearer ' + supaKey, Prefer: 'return=minimal' },
              body: JSON.stringify(body),
            });
            clearTimeout(timer);
            if (res.ok) return { ok: true };
            if (res.status === 409 && attempt > 1) return { ok: true };
            lastErr = await res.text();
            if (res.status < 500 && res.status !== 408 && res.status !== 429) return { ok: false, err: lastErr };
          } catch (e) { lastErr = e.message; }
          await new Promise(r => setTimeout(r, 800 * attempt));
        }
        return { ok: false, err: lastErr };
      };
      try {
        const full = await postOrder({
          ...orderData,
          billing_name: billing.sameAsContact ? (form.fn + ' ' + form.ln).trim() : (billing.fn + ' ' + billing.ln).trim(),
          billing_address: billing.sameAsContact ? '' : `${billing.address}, ${billing.city}, ${billing.province} ${billing.postal}`,
          shipping_address: delivery !== 'pickup' ? `${shipping.address}, ${shipping.city}, ${shipping.province} ${shipping.postal}` : 'Pickup',
        });
        if (!full.ok) {
          console.error('Supabase order save error:', full.err);
          // Fallback: save without the newer columns in case they don't exist yet
          const basic = await postOrder(orderData);
          if (!basic.ok) {
            console.error('Supabase fallback save error:', basic.err);
            showToast('Order placed! Note: database save failed — ' + String(basic.err).slice(0, 80));
          }
        }
      } catch (e) {
        console.error('Supabase network error:', e.message);
      }
    }
    const tok = cfg.tgToken(); const cid = cfg.tgChat();
    if (tok && cid && notify.alerts.onOrder !== false) {
      const artInfo = artworkFiles.length > 0
        ? '\n\nFILES:\n' + artworkFiles.map(f => f.url ? `${f.name}: ${f.url}` : `${f.name} (upload failed — customer may email this separately)`).join('\n')
        : '';
      const itemsStr2 = buildItemsStr();
      sendTelegram(tok, cid, `NEW ORDER ${no} | ${(form.fn + ' ' + form.ln).trim()} | ${form.email} | ${form.phone} | ${itemsStr2} | $${total.toFixed(2)} | ${payMethod}${artInfo}`);
    }
    const ejsSvc = cfg.ejsSvc(); const ejsTpl = cfg.ejsTpl(); const ejsKey = cfg.ejsKey(); const ejsTo = cfg.ejsTo();
    if (ejsSvc && ejsTpl && ejsKey && notify.alerts.onOrder !== false) {
      const p = {
        to_email:       alertRecipients(notify, ejsTo),
        from_name:      'Nexa Customs Website',
        reply_to:       form.email,
        order_number:   no,
        order_id:       no,
        customer_name:  (form.fn + ' ' + form.ln).trim(),
        customer_email: form.email,
        customer_phone: form.phone || 'N/A',
        company:        form.company || 'N/A',
        order_items:    buildItemsStr(),
        total:          '$' + total.toFixed(2),
        delivery:       delivery === 'pickup' ? 'Free Pickup — Mississauga' : delivery === 'post' ? `${store?.shipping_carrier || 'Canada Post'} — ${shipping.address}, ${shipping.city}, ${shipping.province} ${shipping.postal}` : `${store?.courier_carrier_name || 'Courier'} — ${shipping.address}, ${shipping.city}, ${shipping.province} ${shipping.postal}`,
        turnaround:     cart.map(i => i.turnaround || 'standard').join(', '),
        payment_method: payMethod,
        notes:          (form.notes || '') + (delivery !== 'pickup' ? `\nShip To: ${shipping.address}, ${shipping.city}, ${shipping.province} ${shipping.postal}` : ''),
        subject:        `New Order ${no} — ${(form.fn + ' ' + form.ln).trim()}`,
        message:        `New order!\n\nOrder: ${no}\nCustomer: ${(form.fn + ' ' + form.ln).trim()}\nEmail: ${form.email}\nPhone: ${form.phone}\nItems: ${buildItemsStr()}\nTotal: $${total.toFixed(2)}\nDelivery: ${delivery}${delivery !== 'pickup' ? `\nShip To: ${shipping.address}, ${shipping.city}, ${shipping.province} ${shipping.postal}` : ' (Pickup at 6033 Shawson Dr)'}\nPayment: ${payMethod}`,
      };
      p.email_html = buildAlertEmail(`New order ${no} — ${(form.fn + ' ' + form.ln).trim()}`, p, notify);
      sendEmailJS(ejsSvc, ejsTpl, ejsKey, p)
        .then(() => console.log('Order email sent'))
        .catch(err => { console.error('Order email failed:', err.message); showToast('Order saved! Email error: ' + err.message); });
    } else {
      console.warn('EmailJS not configured — skipping order email');
    }

    // Customer-facing invoice — real HTML rows with product images, sent to
    // the customer directly, separate from the internal new-order alert
    // above (which only ever goes to the shop inbox).
    const ejsStatusTpl = cfg.ejsStatusTpl();
    if (ejsSvc && ejsStatusTpl && ejsKey && form.email) {
      const custName = (form.fn + ' ' + form.ln).trim();
      const firstName = form.fn || 'there';
      const orderDate = new Date().toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' });

      // Rough delivery/ready estimate — adds N business days (Mon–Fri) to
      // today based on turnaround + delivery method. Doesn't account for
      // statutory holidays, so it's an estimate, not a guarantee.
      function addBusinessDays(days) {
        const d = new Date();
        let added = 0;
        while (added < days) {
          d.setDate(d.getDate() + 1);
          if (d.getDay() !== 0 && d.getDay() !== 6) added++;
        }
        return d.toLocaleDateString('en-CA', { weekday: 'long', month: 'long', day: 'numeric' });
      }
      const prodDays = cart.some(i => i.turnaround === 'express') ? 1 : cart.some(i => i.turnaround === 'rush') ? 3 : 6;
      const shipDays = delivery === 'pickup' ? 0 : delivery === 'courier' ? 2 : 5;
      const estimateLabel = delivery === 'pickup' ? 'Ready for pickup by' : 'Estimated delivery by';
      const estimateDate = addBusinessDays(prodDays + shipDays);

      // One real <tr> per cart item — real product photo when available,
      // a plain icon box when not (LabelConfigurator/sticker items always
      // carry one now too, but this stays as a safety net either way).
      const itemsHtml = cart.map(i => {
        const thumb = i.imgs?.[0] ? imgUrl(i.imgs[0], 120) : '';
        const unit = i.unitPrice != null ? i.unitPrice : (i.price / (i.qty || 1));
        const nameCell = i.cat
          ? `<a href="https://nexacustoms.ca/products/${i.cat}" style="color:#0c0c0e; text-decoration:none; font-weight:700;">${i.name}</a>`
          : `<span style="color:#0c0c0e; font-weight:700;">${i.name}</span>`;
        const imgCell = thumb
          ? `<img src="${thumb}" width="56" height="56" alt="${i.name}" style="display:block; border-radius:8px; object-fit:cover; width:56px; height:56px;" />`
          : `<div style="width:56px; height:56px; border-radius:8px; background-color:#f4f4f5; border:1px solid #ececec;"></div>`;
        // What the customer actually chose (paper, sides, size, coating, add-ons) and how fast
        const taNames = { standard: 'Standard (5–7 business days)', rush: 'Rush (2–3 business days)', express: 'Express (same / next day)' };
        const optLine = (i.opts && i.opts.length) ? `<br/><span style="color:#6b6b76; font-size:12px;">${i.opts.join(' &middot; ')}</span>` : '';
        const money = n => `${n >= 0 ? '+' : '&minus;'}$${Math.abs(n).toFixed(2)}`;
        const bdParts = i.breakdown ? [`Base $${i.breakdown.base.toFixed(2)}`, ...i.breakdown.lines.map(l => `${l.label} ${money(l.amount)}`)] : [];
        if (i.taFee > 0) bdParts.push(`${i.turnaround === 'rush' ? 'Rush' : 'Express'} ${money(i.taFee)}`);
        const bdLine = bdParts.length > 1 ? `<br/><span style="color:#6b6b76; font-size:12px;">Price: ${bdParts.join(' &middot; ')}</span>` : '';
        const taLine = `<br/><span style="color:#6b6b76; font-size:12px;">Turnaround: ${taNames[i.turnaround || 'standard'] || i.turnaround}${i.taFee > 0 ? ` (+$${i.taFee.toFixed(2)})` : ''}</span>`;
        return `<tr>
          <td style="padding:10px 10px 10px 0; width:56px;">${imgCell}</td>
          <td style="padding:10px; font-family:Arial, Helvetica, sans-serif; font-size:13px;">
            ${nameCell}${optLine}${taLine}${bdLine}<br/>
            <span style="color:#9a9aa5; font-size:12px;">Qty ${i.qty} &middot; $${unit.toFixed(2)} each</span>
          </td>
          <td style="padding:10px 0; text-align:right; font-family:Arial, Helvetica, sans-serif; font-size:13px; font-weight:700; color:#0c0c0e; white-space:nowrap;">$${i.price.toFixed(2)}</td>
        </tr>
        <tr><td colspan="3" style="border-bottom:1px solid #ececec; padding:0;"></td></tr>`;
      }).join('');

      // Bottom price breakdown — only the rows that actually apply.
      const breakdownRows = [
        [`Items (${cart.reduce((s,i)=>s+i.qty,0)} pcs)`, `$${(cartSubtotal - taFeeTotal).toFixed(2)}`, false],
        taFeeTotal > 0 ? ['Express / Rush turnaround', `$${taFeeTotal.toFixed(2)}`, false] : null,
        shipCost > 0 ? [`Shipping (${carrierName})`, `$${shipCost.toFixed(2)}`, false] : ['Pickup (Mississauga)', '$0.00', false],
        rushFee > 0 ? ['Rush/Express fee', `$${rushFee.toFixed(2)}`, false] : null,
        [taxInfo.label, `$${hst.toFixed(2)}`, false],
        ['Order Total', `$${total.toFixed(2)}`, true],
      ].filter(Boolean);
      const breakdownHtml = breakdownRows.map(([label, val, bold]) => `<tr>
        <td style="padding:4px 0; font-family:Arial, Helvetica, sans-serif; font-size:${bold ? 14 : 13}px; color:${bold ? '#0c0c0e' : '#6b6b76'}; font-weight:${bold ? 800 : 400};">${label}</td>
        <td style="padding:4px 0; text-align:right; font-family:Arial, Helvetica, sans-serif; font-size:${bold ? 14 : 13}px; color:${bold ? '#f97316' : '#0c0c0e'}; font-weight:${bold ? 800 : 700};">${val}</td>
      </tr>`).join('');

      const deliveryValue = delivery === 'pickup'
        ? `Free Pickup<br/>${store?.address || SHOP.street}<br/>${store?.city || SHOP.cityLine}`
        : `${delivery === 'post' ? (store?.shipping_carrier || 'Canada Post') : (store?.courier_carrier_name || 'Courier')}<br/>${shipping.address}<br/>${shipping.city}, ${shipping.province} ${shipping.postal}`;

      // ── Customer information block (addresses, payment, shipping method) — like a standard store receipt.
      // Everything a customer typed is HTML-escaped before it goes into the email.
      const esc = v => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
      const brandNames = { visa: 'Visa', mastercard: 'Mastercard', amex: 'American Express', discover: 'Discover', diners: 'Diners Club', jcb: 'JCB', unionpay: 'UnionPay' };
      const cardInfo = cardInfoRef.current;
      const payText = (payMethod === 'stripe' && cardInfo?.last4)
        ? `${brandNames[cardInfo.brand] || 'Card'} ending with ${esc(cardInfo.last4)}`
        : (payMethod === 'stripe' ? 'Credit / debit card' : esc(payMethod));
      const fullName = esc((form.fn + ' ' + form.ln).trim());
      const shipLines = delivery === 'pickup'
        ? ['Pickup order', 'Nexa Customs Inc.', store?.address || SHOP.street, store?.city || SHOP.cityLine, 'Canada']
        : [fullName, esc(shipping.address), esc(`${shipping.city}, ${shipping.province} ${shipping.postal}`), 'Canada'];
      const billLines = billing.sameAsContact
        ? (delivery === 'pickup' ? [fullName, esc(form.email)] : [fullName, esc(shipping.address), esc(`${shipping.city}, ${shipping.province} ${shipping.postal}`), 'Canada'])
        : [esc((billing.fn + ' ' + billing.ln).trim()), esc(billing.address), esc(`${billing.city}, ${billing.province} ${billing.postal}`), esc(billing.country || 'Canada')];
      const lbl = 'font-family:Arial, Helvetica, sans-serif; font-size:13px; font-weight:700; color:#0c0c0e; padding:0 0 6px 0;';
      const txt = 'font-family:Arial, Helvetica, sans-serif; font-size:13px; line-height:1.6; color:#55555f; padding:0 16px 18px 0; vertical-align:top;';
      const shipMethodText = delivery === 'pickup'
        ? 'Free pickup — Mississauga'
        : `${esc(carrierName)}${shipCost > 0 ? ` &middot; $${shipCost.toFixed(2)}` : ''}`;
      const customerInfoHtml = `<table width="100%" cellpadding="0" cellspacing="0" style="margin-top:8px; border-top:1px solid #e6e6ea;">
        <tr><td colspan="2" style="font-family:Arial, Helvetica, sans-serif; font-size:17px; color:#0c0c0e; padding:22px 0 14px 0;">Customer information</td></tr>
        <tr>
          <td style="${lbl}" width="50%">${delivery === 'pickup' ? 'Pickup location' : 'Shipping address'}</td>
          <td style="${lbl}" width="50%">Billing address</td>
        </tr>
        <tr>
          <td style="${txt}">${shipLines.join('<br/>')}</td>
          <td style="${txt}">${billLines.join('<br/>')}</td>
        </tr>
        <tr><td style="${lbl}">Payment</td><td style="${lbl}">${delivery === 'pickup' ? 'Pickup' : 'Shipping method'}</td></tr>
        <tr>
          <td style="${txt}">${payText}</td>
          <td style="${txt}">${shipMethodText}<br/>${esc(estimateLabel)} ${esc(estimateDate)}</td>
        </tr>
      </table>`;

      // The customer email is built from Admin → Notifications (wording, layout, sections).
      // `email_html` is the finished email; the older field names below keep the previous EmailJS template working.
      const rawBrandName = (billing.fn + ' ' + billing.ln).trim();
      const emailData = {
        order_number: no, order_date: orderDate, customer_name: custName, customer_email: form.email,
        delivery, total, logoUrl: store?.logo_img || '', estimateLabel, estimateDate,
        items: cart.map(i => ({
          name: i.name, cat: i.cat, qty: i.qty, unit: i.unitPrice != null ? i.unitPrice : i.price / (i.qty || 1), price: i.price,
          img: i.imgs?.[0] ? imgUrl(i.imgs[0], 120) : '', opts: i.opts || [], turnaround: i.turnaround || 'standard', taFee: i.taFee || 0, breakdown: i.breakdown || null,
        })),
        totals: { pieces: cart.reduce((n, i) => n + i.qty, 0), items: cartSubtotal - taFeeTotal, express: taFeeTotal, shipping: shipCost, shippingLabel: carrierName, taxLabel: taxInfo.label, tax: hst, total },
        shipLines: delivery === 'pickup'
          ? ['Pickup order', 'Nexa Customs Inc.', store?.address || SHOP.street, store?.city || SHOP.cityLine, 'Canada']
          : [custName, shipping.address, `${shipping.city}, ${shipping.province} ${shipping.postal}`, 'Canada'],
        billLines: billing.sameAsContact
          ? (delivery === 'pickup' ? [custName, form.email] : [custName, shipping.address, `${shipping.city}, ${shipping.province} ${shipping.postal}`, 'Canada'])
          : [rawBrandName, billing.address, `${billing.city}, ${billing.province} ${billing.postal}`, billing.country || 'Canada'],
        paymentText: (payMethod === 'stripe' && cardInfo?.last4) ? `${brandNames[cardInfo.brand] || 'Card'} ending with ${cardInfo.last4}` : (payMethod === 'stripe' ? 'Credit / debit card' : String(payMethod || '')),
        shipMethodText: delivery === 'pickup' ? 'Free pickup — Mississauga' : `${carrierName}${shipCost > 0 ? ` · $${shipCost.toFixed(2)}` : ''}`,
      };
      const built = buildEmail(notify, 'confirmation', emailData);
      if (notify.messages.confirmation.enabled === false) {
        console.log('Order confirmation email is switched off in Admin → Notifications');
      } else
      sendEmailJS(ejsSvc, ejsStatusTpl, ejsKey, {
        to_email: form.email,
        from_name: notify.brand.senderName || 'Nexa Customs',
        reply_to: notify.brand.replyTo || 'info@nexacustoms.ca',
        customer_name: custName || 'there',
        order_number: no,
        subject: built.subject,
        email_html: built.html,
        status_headline: built.headline,
        status_message: built.message,
        order_date: orderDate,
        order_total: `$${total.toFixed(2)}`,
        delivery_value: deliveryValue,
        // Headings and divider lines live inside these blocks, so emails that send them empty
        // (e.g. the "ready for pickup" status email) show no stray heading or line.
        items_html: itemsHtml ? `<tr><td colspan="3" style="font-family:Arial, Helvetica, sans-serif; font-size:17px; color:#0c0c0e; padding:6px 0 10px 0; border-bottom:1px solid #e6e6ea;">Order summary</td></tr>${itemsHtml}` : '',
        breakdown_html: breakdownHtml ? `<tr><td colspan="2" style="border-top:1px solid #e6e6ea; height:8px; line-height:8px; font-size:0;">&nbsp;</td></tr>${breakdownHtml}` : '',
        customer_info_html: customerInfoHtml,
        payment_method: payText,
        tracking_line: '',
        logo_url: store?.logo_img || '',
      })
        .then(() => console.log('Invoice email sent to customer'))
        .catch(err => console.error('Invoice email failed:', err.message));
    } else if (!ejsStatusTpl) {
      console.warn('VITE_EJS_STATUS_TPL not set — customer invoice email skipped');
    }
  }

  async function handlePlace() {
    if (cart.length === 0) { showToast('Your cart is empty'); return; }
    if (cartHasPickupOnlyItem && delivery !== 'pickup') { showToast('This order contains a pickup-only item — please select pickup'); return; }
    if (placingRef.current) return;          // ignore 2nd/3rd click while a payment is in flight
    if (typeof navigator !== 'undefined' && navigator.onLine === false) { showToast('You appear to be offline — check your connection and try again. You have not been charged.'); return; }
    placingRef.current = true;
    const no = orderNo;
    setPlacing(true);
    setStripeErr('');
    try {
      if (payMethod === 'stripe') {
        const pk = cfg.stripePk();
        if (pk && pk.length > 10 && stripeRef.current && cardRef.current) {
          // Step 1 — tokenize the card
          const billingName = billing.sameAsContact
            ? (form.fn + ' ' + form.ln).trim()
            : (billing.fn + ' ' + billing.ln).trim() || (form.fn + ' ' + form.ln).trim();
          const billingAddress = billing.sameAsContact ? null : {
            line1: billing.address,
            city: billing.city,
            state: billing.province,
            postal_code: billing.postal,
            country: billing.country === 'Canada' ? 'CA' : 'US',
          };
          const amountNow = Math.round(total * 100);
          const reuse = retryPmRef.current && retryPmRef.current.amount === amountNow ? retryPmRef.current : null;
          const { error: pmError, paymentMethod } = reuse ? { error: null, paymentMethod: { id: reuse.id } } : await stripeRef.current.createPaymentMethod({
            type: 'card',
            card: cardRef.current,
            billing_details: {
              name: billingName,
              email: form.email,
              phone: form.phone,
              ...(billingAddress ? { address: billingAddress } : {}),
            },
          });
          if (pmError) { setStripeErr(pmError.message); setPlacing(false); return; }
          if (paymentMethod?.card) cardInfoRef.current = { brand: paymentMethod.card.brand, last4: paymentMethod.card.last4 };
          else if (reuse?.card) cardInfoRef.current = reuse.card;

          // Step 2 — actually charge via Edge Function
          const amountInCents = Math.round(total * 100);
          const itemsStr = buildItemsStr();
          const edgeUrl = `${cfg.supaUrl()}/functions/v1/process-stripe-payment`;
          let chargeData = {};
          try {
            const ctrl = new AbortController();
            const chargeTimer = setTimeout(() => ctrl.abort(), 45000);
            const res = await fetch(edgeUrl, {
              method: 'POST',
              signal: ctrl.signal,
              headers: {
                'Content-Type': 'application/json',
                'apikey': cfg.supaKey(),
                'Authorization': `Bearer ${cfg.supaKey()}`,
              },
              body: JSON.stringify({
                payment_method_id: paymentMethod.id,
                idempotency_key: `${no}:${amountInCents}:${paymentMethod.id}`,
                amount: amountInCents,
                currency: 'cad',
                customer_name: (form.fn + ' ' + form.ln).trim(),
                customer_email: form.email,
                order_number: no,
                description: [`Nexa Customs order ${no}`, ...cart.flatMap(receiptItemLines), `• Items $${(cartSubtotal - taFeeTotal).toFixed(2)}`, ...(taFeeTotal > 0 ? [`• Express/Rush turnaround $${taFeeTotal.toFixed(2)}`] : []), shipCost > 0 ? `• Shipping (${carrierName}) $${shipCost.toFixed(2)}` : '• Pickup (Mississauga) $0.00', `• ${taxInfo.label} $${hst.toFixed(2)}`, `• TOTAL $${total.toFixed(2)} CAD`].join('\n').slice(0, 900),
                subtotal: Math.round(subtotal * 100),
                tax_amount: Math.round(hst * 100),
                billing_details: {
                  name: billingName,
                  email: form.email,
                  ...(billingAddress ? { address: billingAddress } : {}),
                },
              }),
            });
            clearTimeout(chargeTimer);
            chargeData = await res.json();
            retryPmRef.current = null;           // we heard a definite answer
          } catch (fetchErr) {
            console.error('Edge function unreachable:', fetchErr);
            // We do not know whether the card was charged. Remember this payment so a retry
            // reuses it (the server de-duplicates), instead of risking a second charge.
            retryPmRef.current = { id: paymentMethod.id, amount: amountInCents, card: cardInfoRef.current };
            setStripeErr('We could not confirm your payment (slow or lost connection). Please do not enter your card again — click Place Order once more to safely retry, or call us at (437) 997-9921.');
            showToast('Connection problem — please click Place Order again to retry safely.');
            placingRef.current = false;
            setPlacing(false);
            return;
          }

          // Step 3 — handle 3D Secure if required
          if (chargeData.requires_action && chargeData.payment_intent_client_secret) {
            const { error: actionErr } = await stripeRef.current.handleNextAction({
              clientSecret: chargeData.payment_intent_client_secret,
            });
            if (actionErr) {
              setStripeErr(actionErr.message || '3D Secure verification failed. Please try again.');
              setPlacing(false);
              return;
            }
          }

          // Step 4 — surface any charge error with the bank's exact message
          if (chargeData.error) {
            setStripeErr(chargeData.error);
            setPlacing(false);
            return;
          }

          // Step 5 — payment confirmed, now save order
          await saveOrder(no, chargeData.payment_intent_id || paymentMethod.id);
        } else {
          // Stripe not configured — save as invoice/quote
          await saveOrder(no);
        }
      } else {
        await saveOrder(no);
      }
      if (typeof window.gtag === 'function') {
        window.gtag('event', 'purchase', {
          transaction_id: no,
          currency: 'CAD',
          value: total,
          items: cart.map(i => ({ item_id: i.id, item_name: i.name, quantity: i.qty || 1, price: i.unitPrice || 0 })),
        });
        // Google Ads purchase conversion — fired here (payment already confirmed),
        // not on button click, so failed/declined payments never get counted.
        window.gtag('event', 'conversion', {
          send_to: 'AW-166288554686/2K6HCFLq1MYbEJ7foPk9',
          transaction_id: no,
          currency: 'CAD',
          value: total,
        });
      }
      sessionStorage.setItem('last_order_no', no);
      sessionStorage.setItem('last_delivery', delivery);
      sessionStorage.setItem('last_ship_addr', delivery !== 'pickup' ? `${shipping.address}, ${shipping.city}, ${shipping.province} ${shipping.postal}` : '');
      clearCart();
      sessionStorage.setItem('last_order_items', cart.map(i => i.qty+'x '+i.name).join('|'));
      sessionStorage.setItem('last_order_total', '$'+total.toFixed(2));
      navigate('/order-confirmed');
    } catch (err) {
      console.error('Checkout error:', err);
      showToast('Something went wrong — please try again or call us at (437) 997-9921');
    } finally { placingRef.current = false; setPlacing(false); }
  }

  const STEPS = ['Contact', 'Delivery', 'Artwork', 'Payment'];

  return (
    <div style={{ padding: '32px 0 80px', minHeight: '80vh' }}>
      <div className="W" style={{ maxWidth: 900 }}>
        {/* Header + step bar */}
        <div style={{ marginBottom: 28 }}>
          <h1 className="D" style={{ fontSize: 'clamp(26px,4vw,42px)', marginBottom: 18 }}>Checkout</h1>
          <div style={{ display: 'flex', alignItems: 'center' }} className="ck-steps">
            {STEPS.map((s, i) => {
              const n = i + 1; const done = step > n; const active = step === n;
              return (
                <div key={s} style={{ display: 'flex', alignItems: 'center', flex: i < STEPS.length - 1 ? 1 : 'none' }}>
                  <div onClick={() => done && setStep(n)} style={{ display: 'flex', alignItems: 'center', gap: 7, cursor: done ? 'pointer' : 'default', flexShrink: 0 }}>
                    <div className="ck-step-dot" style={{ width: 28, height: 28, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 800, flexShrink: 0, transition: 'all .2s', background: done ? 'var(--gr)' : active ? 'var(--o)' : 'var(--s2)', color: done || active ? '#000' : 'var(--mu)', border: `2px solid ${done ? 'var(--gr)' : active ? 'var(--o)' : 'var(--bd)'}` }}>
                      {done ? '✓' : n}
                    </div>
                    <span className={active ? 'ck-step-lbl ck-step-lbl-active' : 'ck-step-lbl'} style={{ fontSize: 12, fontWeight: active ? 700 : 500, color: active ? 'var(--tx)' : done ? 'var(--gr)' : 'var(--mu)', whiteSpace: 'nowrap' }}>{s}</span>
                  </div>
                  {i < STEPS.length - 1 && <div className="ck-step-line" style={{ flex: 1, height: 2, background: done ? 'var(--gr)' : 'var(--bd)', margin: '0 10px', transition: 'background .3s', minWidth: 20 }} />}
                </div>
              );
            })}
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 300px', gap: 20, alignItems: 'start' }} className="ck-layout">
          {/* Left - steps */}
          <div>

            {/* STEP 1 — Contact */}
            {step === 1 && (
              <div style={{ background: 'var(--sf)', border: '1px solid var(--bd)', borderRadius: 'var(--rl)', padding: 26 }}>
                <div className="D" style={{ fontSize: 22, marginBottom: 4 }}>Your Information</div>
                <p style={{ fontSize: 12, color: 'var(--mu)', marginBottom: 22, lineHeight: 1.6 }}>We will use this to send your order confirmation and artwork proof.</p>
                <div className="frow">
                  <div className="fgrp">
                    <label className="flbl" htmlFor="fn">First Name *</label>
                    <input className="finp" placeholder="John" value={form.fn} id="fn" onChange={upd('fn')} style={{ borderColor: errors.fn ? '#ef4444' : '' }} />
                    {errors.fn && <div style={{ fontSize: 11, color: '#ef4444', marginTop: 4 }} role="alert">* {errors.fn}</div>}
                  </div>
                  <div className="fgrp">
                    <label className="flbl" htmlFor="ln">Last Name</label>
                    <input className="finp" placeholder="Doe" value={form.ln} id="ln" onChange={upd('ln')} />
                  </div>
                </div>
                <div className="frow">
                  <div className="fgrp">
                    <label className="flbl" htmlFor="email">Email Address *</label>
                    <input className="finp" type="email" placeholder="you@email.com" value={form.email} id="email" onChange={upd('email')} style={{ borderColor: errors.email ? '#ef4444' : '' }} />
                    {errors.email && <div style={{ fontSize: 11, color: '#ef4444', marginTop: 4 }} role="alert">* {errors.email}</div>}
                  </div>
                  <div className="fgrp">
                    <label className="flbl" htmlFor="phone">Phone Number *</label>
                    <input className="finp" type="tel" placeholder="(555) 123-4567" value={form.phone} id="phone" onChange={upd('phone')} style={{ borderColor: errors.phone ? '#ef4444' : '' }} />
                    {errors.phone && <div style={{ fontSize: 11, color: '#ef4444', marginTop: 4 }} role="alert">* {errors.phone}</div>}
                  </div>
                </div>
                <div className="fgrp">
                  <label className="flbl" htmlFor="company">Company Name (optional)</label>
                  <input className="finp" placeholder="Your Company Inc." value={form.company} id="company" onChange={upd('company')} />
                </div>
                <div className="fgrp">
                  <label className="flbl" htmlFor="notes">Special Instructions (optional)</label>
                  <textarea className="ftxt" rows="3" placeholder="Deadline, colour references, special requirements..." value={form.notes} id="notes" onChange={upd('notes')} />
                </div>
                <button onClick={goNext} className="btn btn-primary" style={{ width: '100%', justifyContent: 'center', fontSize: 15, padding: '14px 20px', borderRadius: 'var(--r)', marginTop: 6 }}>
                  Continue to Delivery →
                </button>
              </div>
            )}

            {/* STEP 2 — Delivery & Turnaround */}
            {step === 2 && (
              <div>
                <div style={{ background: 'var(--sf)', border: '1px solid var(--bd)', borderRadius: 'var(--rl)', padding: 26, marginBottom: 14 }}>
                  <div className="D" style={{ fontSize: 22, marginBottom: 4 }}>Delivery Method</div>
                  <p style={{ fontSize: 12, color: 'var(--mu)', marginBottom: 20, lineHeight: 1.6 }}>Choose how you want to receive your order.</p>
                  {cartHasPickupOnlyItem && (
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8, background: 'rgba(249,115,22,.08)', border: '1px solid var(--o)', borderRadius: 10, padding: '10px 14px', marginBottom: 14, fontSize: 12, color: 'var(--tx)' }}>
                      {ICONS.store ? ICONS.store(14) : null}
                      <span><strong>{pickupOnlyItemNames.join(', ')}</strong> can only be picked up in-store, so this order is pickup-only. Remove that item from your cart if you need shipping.</span>
                    </div>
                  )}
                  {[
                    { id: 'pickup', ico: ICONS.store(18), label: 'Free Local Pickup', sub: `${store?.address || SHOP.street}, Mississauga · Mon–Fri 10AM–8PM`, price: 'Free', tag: 'Most Popular' },
                    { id: 'post',   ico: ICONS.mailbox(18), label: `${store?.shipping_carrier || 'Canada Post'} Standard`, sub: '3–7 business days · Tracking included', price: `$${(pricing.shipping_post + shipSurcharge).toFixed(2)}`, tag: '' },
                    { id: 'courier',ico: ICONS.rocket(18), label: `${store?.courier_carrier_name || 'Courier'} Express`, sub: '1–2 business days · Fastest option', price: `$${(pricing.shipping_courier + shipSurcharge).toFixed(2)}`, tag: 'Fastest' },
                  ].filter(opt => opt.id === 'pickup' || !cartHasPickupOnlyItem).map(opt => (
                    <div key={opt.id} onClick={() => setDelivery(opt.id)} style={{ display: 'flex', alignItems: 'center', gap: 12, background: delivery === opt.id ? 'rgba(249,115,22,.08)' : 'var(--s2)', border: `2px solid ${delivery === opt.id ? 'var(--o)' : 'var(--bd)'}`, borderRadius: 12, padding: '14px 16px', cursor: 'pointer', transition: 'all .18s', marginBottom: 10 }}>
                      {/* Radio */}
                      <div style={{ width: 20, height: 20, borderRadius: '50%', border: `2px solid ${delivery === opt.id ? 'var(--o)' : 'var(--bd)'}`, background: delivery === opt.id ? 'var(--o)' : 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, transition: 'all .15s' }}>
                        {delivery === opt.id && <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#000' }} />}
                      </div>
                      {/* Icon */}
                      <div style={{ width: 36, height: 36, borderRadius: 9, background: delivery === opt.id ? 'rgba(249,115,22,.15)' : 'var(--dk)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--o)', flexShrink: 0 }}>{opt.ico}</div>
                      {/* Label */}
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 3, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          {opt.label}
                          {opt.tag && <span style={{ fontSize: 9, fontWeight: 800, padding: '2px 7px', borderRadius: 20, background: 'var(--ol)', color: 'var(--o)', border: '1px solid var(--o25)', textTransform: 'uppercase', letterSpacing: '.05em' }}>{opt.tag}</span>}
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--mu)', lineHeight: 1.4 }}>{opt.sub}</div>
                      </div>
                      {/* Price */}
                      <div style={{ fontWeight: 800, fontSize: 16, color: delivery === opt.id ? 'var(--o)' : 'var(--tx)', flexShrink: 0 }}>{opt.price}</div>
                    </div>
                  ))}
                </div>

                {/* Shipping address — only shown when post or courier selected */}
                {delivery !== 'pickup' && (
                  <div style={{ background: 'var(--sf)', border: `1px solid ${errors.ship_address || errors.ship_city || errors.ship_postal ? '#ef4444' : 'var(--bd)'}`, borderRadius: 'var(--rl)', padding: 26, marginBottom: 14 }}>
                    <div className="D" style={{ fontSize: 22, marginBottom: 4 }}>Shipping Address</div>
                    <p style={{ fontSize: 12, color: 'var(--mu)', marginBottom: 18, lineHeight: 1.6 }}>Enter the address where you want your order delivered.</p>
                    <div className="fgrp">
                      <label className="flbl" htmlFor="shipping_address">Street Address *</label>
                      <input className="finp" placeholder="123 Main Street, Unit 4" value={shipping.address}
                        onChange={e => { setShipping(s => ({...s, address: e.target.value})); setErrors(er => ({...er, ship_address: ''})); }}
                        style={{ borderColor: errors.ship_address ? '#ef4444' : '' }} />
                      {errors.ship_address && <div style={{ color: '#f87171', fontSize: 11, marginTop: 4 }} role="alert"><span style={{display:"inline-flex",verticalAlign:"middle",marginRight:4}}>{ICONS.warning(11)}</span>{errors.ship_address}</div>}
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                      <div className="fgrp">
                        <label className="flbl" htmlFor="shipping_city">City *</label>
                        <input className="finp" placeholder="Mississauga" value={shipping.city}
                          onChange={e => { setShipping(s => ({...s, city: e.target.value})); setErrors(er => ({...er, ship_city: ''})); }}
                          style={{ borderColor: errors.ship_city ? '#ef4444' : '' }} />
                        {errors.ship_city && <div style={{ color: '#f87171', fontSize: 11, marginTop: 4 }} role="alert"><span style={{display:"inline-flex",verticalAlign:"middle",marginRight:4}}>{ICONS.warning(11)}</span>{errors.ship_city}</div>}
                      </div>
                      <div className="fgrp">
                        <label className="flbl" htmlFor="shipping_province">Province</label>
                        <select className="fsel" id="shipping_province" value={shipping.province} onChange={e => setShipping(s => ({...s, province: e.target.value}))}>
                          {['AB','BC','MB','NB','NL','NS','NT','NU','ON','PE','QC','SK','YT'].map(p => <option key={p}>{p}</option>)}
                        </select>
                      </div>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                      <div className="fgrp">
                        <label className="flbl">Postal Code * <span style={{ color: 'var(--mu)', fontSize: 10 }}>(e.g. A1A 1A1)</span></label>
                        <input className="finp" placeholder="A1A 1A1" value={shipping.postal} maxLength={7}
                          onChange={e => { setShipping(s => ({...s, postal: e.target.value.toUpperCase()})); setErrors(er => ({...er, ship_postal: ''})); }}
                          style={{ borderColor: errors.ship_postal ? '#ef4444' : '', fontFamily: "'DM Mono',monospace", letterSpacing: '.1em' }} />
                        {errors.ship_postal && <div style={{ color: '#f87171', fontSize: 11, marginTop: 4 }} role="alert"><span style={{display:"inline-flex",verticalAlign:"middle",marginRight:4}}>{ICONS.warning(11)}</span>{errors.ship_postal}</div>}
                      </div>
                      <div className="fgrp">
                        <label className="flbl" htmlFor="shipping_country">Country</label>
                        <select className="fsel" id="shipping_country" value={shipping.country} onChange={e => setShipping(s => ({...s, country: e.target.value}))}>
                          <option>Canada</option>
                          <option>United States</option>
                        </select>
                      </div>
                    </div>
                  </div>
                )}

                <div style={{ background: 'var(--sf)', border: '1px solid var(--bd)', borderRadius: 'var(--rl)', padding: 26, marginBottom: 14 }}>
                  <div className="D" style={{ fontSize: 22, marginBottom: 4 }}>Turnaround Summary</div>
                  <p style={{ fontSize: 12, color: 'var(--mu)', marginBottom: 14, lineHeight: 1.6 }}>Turnaround was selected per item on the product page. Production starts after your artwork proof is approved.</p>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {cart.map((item, i) => {
                      const ta = item.turnaround || 'standard';
                      const ico = ta === 'express' ? ICONS.rocket(13) : ta === 'rush' ? ICONS.bolt(13) : ICONS.box(13);
                      const sub = ta === 'express' ? 'Same / next day' : ta === 'rush' ? '2–3 business days' : '5–7 business days';
                      return (
                        <div key={i} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 14px', background: 'var(--s2)', borderRadius: 8, border: '1px solid var(--bd)' }}>
                          <div style={{ fontSize: 13, fontWeight: 600 }}>{item.name}</div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
                            <span>{ico}</span>
                            <span style={{ fontWeight: 700, textTransform: 'capitalize', color: ta !== 'standard' ? 'var(--o)' : 'var(--tx)' }}>{ta}</span>
                            <span style={{ color: 'var(--mu)' }}>· {sub}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 10 }}>
                  <button onClick={goBack} className="btn btn-ghost" style={{ flex: 1, justifyContent: 'center' }}>← Back</button>
                  <button onClick={goNext} className="btn btn-primary" style={{ flex: 2, justifyContent: 'center', fontSize: 15, padding: '14px 20px', borderRadius: 'var(--r)' }}>Continue to Artwork →</button>
                </div>
              </div>
            )}

            {/* STEP 3 — Artwork */}
            {step === 3 && (
              <div style={{ background: 'var(--sf)', border: '1px solid var(--bd)', borderRadius: 'var(--rl)', padding: 26 }}>
                <div className="D" style={{ fontSize: 22, marginBottom: 4 }}>Artwork Upload</div>
                <p style={{ fontSize: 12, color: 'var(--mu)', marginBottom: 20, lineHeight: 1.65 }}>
                  Upload your print-ready files now, or skip and email them after ordering to{' '}
                  <strong style={{ color: 'var(--o)' }}>info@nexacustoms.ca</strong> with your order number.
                </p>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 18 }}>
                  {[['PDF','Preferred'],['AI',''],['EPS',''],['PSD',''],['PNG','300dpi+'],['JPG','300dpi+'],['ZIP','']].map(([f, note]) => (
                    <div key={f} style={{ background: 'var(--s2)', border: '1px solid var(--bd)', borderRadius: 6, padding: '4px 10px', display: 'flex', alignItems: 'center', gap: 5 }}>
                      <span style={{ fontSize: 11, fontWeight: 700, fontFamily: "'DM Mono',monospace" }}>{f}</span>
                      {note && <span style={{ fontSize: 10, color: 'var(--mu)' }}>{note}</span>}
                    </div>
                  ))}
                  <span style={{ fontSize: 11, color: 'var(--mu)', alignSelf: 'center' }}>· Max 50MB/file</span>
                </div>

                {activeImage && (
                  <Suspense fallback={<div style={{ padding: 20, fontSize: 12, color: 'var(--mu)' }}>Loading…</div>}>
                    <BackgroundRemover
                      file={activeImage}
                      onConfirm={finishImageUpload}
                      onSkip={() => finishImageUpload(activeImage)}
                    />
                  </Suspense>
                )}

                <div
                  onClick={() => artworkRef.current?.click()}
                  onDragOver={e => { e.preventDefault(); e.currentTarget.style.borderColor = 'var(--o)'; e.currentTarget.style.background = 'rgba(249,115,22,.04)'; }}
                  onDragLeave={e => { e.currentTarget.style.borderColor = 'var(--bd)'; e.currentTarget.style.background = 'transparent'; }}
                  onDrop={e => { e.preventDefault(); e.currentTarget.style.borderColor = 'var(--bd)'; e.currentTarget.style.background = 'transparent'; handleArtworkSelect({ target: { files: e.dataTransfer.files } }); }}
                  style={{ border: '2px dashed var(--bd)', borderRadius: 12, padding: '36px 20px', textAlign: 'center', cursor: 'pointer', transition: 'all .2s', marginBottom: 14 }}
                >
                  <div style={{ marginBottom: 12, display: 'flex', justifyContent: 'center', color: 'var(--mu)' }}>{artworkUploading ? ICONS.loader(38) : ICONS.folder(38)}</div>
                  <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 5 }}>
                    {artworkUploading ? 'Uploading your files…' : 'Click to browse or drag & drop'}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--mu)' }}>PDF, AI, EPS, PSD, PNG, JPG, ZIP accepted</div>
                  <input ref={artworkRef} type="file" multiple accept=".pdf,.ai,.eps,.psd,.png,.jpg,.jpeg,.svg,.tiff,.tif,.zip" style={{ display: 'none' }} onChange={handleArtworkSelect} />
                </div>

                {artworkFiles.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 16 }}>
                    {artworkFiles.map((f, i) => (
                      <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 12, background: f.url ? 'rgba(34,197,94,.06)' : 'var(--s2)', border: `1px solid ${f.url ? 'rgba(34,197,94,.2)' : 'var(--bd)'}`, borderRadius: 9, padding: '10px 14px' }}>
                        <span style={{ display: 'flex', flexShrink: 0, color: 'var(--mu)' }}>{f.name.match(/\.pdf$/i) ? ICONS.doc(20) : f.name.match(/\.zip$/i) ? ICONS.zip(20) : f.name.match(/\.(png|jpg|jpeg|tiff?)$/i) ? ICONS.image(20) : ICONS.paperclip(20)}</span>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 13, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.name}</div>
                          <div style={{ fontSize: 11, color: 'var(--mu)' }}>
                            {(f.size / 1024 / 1024).toFixed(1)} MB
                            {f.url ? <span style={{ color: 'var(--gr)', marginLeft: 8, display: 'inline-flex', alignItems: 'center', gap: 4 }}>{ICONS.check(12)} Uploaded</span> : <span style={{ color: '#f59e0b', marginLeft: 8, display: 'inline-flex', alignItems: 'center', gap: 4 }}>{ICONS.mail(12)} Email after order</span>}
                          </div>
                        </div>
                        <button onClick={() => setArtworkFiles(prev => prev.filter((_, idx) => idx !== i))} style={{ color: 'var(--mu)', background: 'none', border: 'none', cursor: 'pointer', fontSize: 16, padding: '2px 6px', borderRadius: 4 }}
                          onMouseEnter={e => e.currentTarget.style.color = '#ef4444'}
                          onMouseLeave={e => e.currentTarget.style.color = 'var(--mu)'}
                        >{ICONS.close(15)}</button>
                      </div>
                    ))}
                  </div>
                )}

                <div style={{ background: 'rgba(249,115,22,.06)', border: '1px solid rgba(249,115,22,.15)', borderRadius: 9, padding: '12px 14px', fontSize: 12, color: 'var(--mu)', marginBottom: 20, lineHeight: 1.6 }}>
                  No files ready? No problem — skip this step and email artwork to <strong style={{ color: 'var(--o)' }}>info@nexacustoms.ca</strong> after ordering. We will send a proof before printing.
                </div>

                <div style={{ display: 'flex', gap: 10 }}>
                  <button onClick={goBack} className="btn btn-ghost" style={{ flex: 1, justifyContent: 'center' }}>← Back</button>
                  <button onClick={goNext} className="btn btn-primary" style={{ flex: 2, justifyContent: 'center', fontSize: 15, padding: '14px 20px', borderRadius: 'var(--r)' }}>
                    {artworkFiles.length > 0 ? `Continue with ${artworkFiles.length} file(s) →` : 'Skip & Continue →'}
                  </button>
                </div>
              </div>
            )}

            {/* STEP 4 — Payment */}
            {step === 4 && (
              <div>
                {/* Order review */}
                <div style={{ background: 'var(--sf)', border: '1px solid var(--bd)', borderRadius: 'var(--rl)', padding: 22, marginBottom: 14 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
                    <div className="D" style={{ fontSize: 20 }}>Order Review</div>
                    <button onClick={() => setStep(1)} style={{ fontSize: 11, color: 'var(--o)', background: 'none', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4 }}>{ICONS.edit(11)} Edit Info</button>
                  </div>
                  {/* Items */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}>
                    {cart.map(item => (
                      <div key={item.cartId} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--s2)', borderRadius: 8, padding: '10px 14px' }}>
                        <div>
                          <div style={{ fontWeight: 600, fontSize: 13 }}>{item.name}</div>
                          <div style={{ fontSize: 11, color: 'var(--mu)' }}>Qty: {item.qty}{item.opts?.length > 0 ? ' · ' + item.opts.slice(0, 2).join(' · ') : ''}</div>
                        </div>
                        <div style={{ fontWeight: 700, color: 'var(--o)', fontFamily: "'DM Mono',monospace" }}>${item.price.toFixed(2)}</div>
                      </div>
                    ))}
                  </div>
                  {/* Summary rows */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '12px 0', borderTop: '1px solid var(--bd)' }}>
                    <div style={{ fontSize: 12, color: 'var(--mu)', display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>{ICONS.pin(12)} Delivery</span>
                      <span style={{ color: 'var(--tx)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 5 }}>
                        {delivery === 'pickup' ? <>{ICONS.store(12)} Free Pickup — Mississauga</> : delivery === 'post' ? <>{ICONS.mailbox(12)} {store?.shipping_carrier || 'Canada Post'} — ${shipCost.toFixed(2)}</> : <>{ICONS.rocket(12)} {store?.courier_carrier_name || 'Courier'} — ${shipCost.toFixed(2)}</>}
                      </span>
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--mu)', display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>{ICONS.clock(12)} Turnaround</span>
                      <span style={{ color: 'var(--tx)', fontWeight: 600, textTransform: 'capitalize' }}>
                        {[...new Set(cart.map(i => i.turnaround || 'standard'))].join(', ')}
                      </span>
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--mu)', display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>{ICONS.paperclip(12)} Artwork</span>
                      {artworkFiles.length > 0
                        ? <span style={{ color: 'var(--gr)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 5 }}>{ICONS.check(12)} {artworkFiles.length} file(s) uploaded</span>
                        : <span style={{ color: '#f59e0b', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 5 }}>{ICONS.mail(12)} Will email after ordering</span>}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--mu)', display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>{ICONS.person(12)} Customer</span>
                      <span style={{ color: 'var(--tx)', fontWeight: 600 }}>{form.fn} {form.ln} · {form.phone}</span>
                    </div>
                  </div>
                </div>

                {/* Payment method */}
                <div style={{ background: 'var(--sf)', border: '1px solid var(--bd)', borderRadius: 'var(--rl)', padding: 22, marginBottom: 14 }}>
                  <div className="D" style={{ fontSize: 20, marginBottom: 14 }}>Payment Method</div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, background: 'rgba(99,102,241,.08)', border: '2px solid rgba(99,102,241,.3)', borderRadius: 12, padding: '14px 18px', marginBottom: 18 }}>
                    <span style={{ display: 'flex', color: 'var(--mu)' }}>{ICONS.card(26)}</span>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 14 }}>Credit / Debit Card</div>
                      <div style={{ fontSize: 11, color: 'var(--mu)', display: 'flex', gap: 8, marginTop: 3, flexWrap: 'wrap' }}>
                        <span>Visa</span><span>·</span><span>Mastercard</span><span>·</span><span>Amex</span><span>·</span><span>Interac</span><span>·</span><span style={{ color: '#818cf8', display: 'inline-flex', alignItems: 'center', gap: 3 }}>{ICONS.lock(11)} Powered by Stripe</span>
                      </div>
                    </div>
                  </div>

                  {/* Stripe card + billing address */}
                  {payMethod === 'stripe' && (
                    <div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 14 }} className="bill-grid">
                        <div className="fgrp" style={{ gridColumn: '1/-1' }}>
                          <label className="flbl" htmlFor="billing_name">Cardholder Name</label>
                          <input className="finp" id="billing_name" placeholder={`${form.fn} ${form.ln}`.trim() || 'Full name on card'} value={billing.name} onChange={e => setBilling(b => ({...b, name: e.target.value}))} />
                        </div>
                        <div className="fgrp" style={{ gridColumn: '1/-1' }}>
                          <label className="flbl">Card Details</label>
                          <div id="stripe-card-el" style={{ background: 'var(--s2)', border: `1px solid ${stripeErr ? '#ef4444' : 'var(--bd)'}`, borderRadius: 9, padding: 14, minHeight: 44, transition: 'border-color .2s' }} />
                          {stripeErr && <div style={{ color: '#f87171', fontSize: 11, marginTop: 5, display: 'flex', alignItems: 'center', gap: 4 }} role="alert">{ICONS.warning(11)} {stripeErr}</div>}
                          {cfg.stripePk() && stripeCheckDone && !stripeReady && (
                            <div style={{ fontSize: 12, color: '#f87171', marginTop: 8, background: 'rgba(239,68,68,.06)', border: '1px solid rgba(239,68,68,.2)', borderRadius: 7, padding: '10px 12px', lineHeight: 1.6 }}>
                              <span style={{display:'inline-flex',verticalAlign:'middle',marginRight:4}}>{ICONS.warning(13)}</span><strong>Payment form not loading.</strong> Try disabling any ad blocker for this page and refreshing, or <a href="tel:4379979921" style={{ color: 'var(--o)', fontWeight: 700 }}>call us at (437) 997-9921</a>.
                            </div>
                          )}
                          {!cfg.stripePk() && <div style={{ fontSize: 11, color: 'var(--mu)', marginTop: 8, background: 'rgba(249,115,22,.06)', border: '1px solid rgba(249,115,22,.15)', borderRadius: 7, padding: '8px 12px', display: 'flex', alignItems: 'center', gap: 6 }}>{ICONS.bulb(13)} Stripe not configured — order will be processed as invoice.</div>}
                        </div>
                      </div>

                      {/* Billing address */}
                      <div style={{ borderTop: '1px solid var(--bd)', paddingTop: 14 }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                          <label className="flbl" style={{ margin: 0 }}>Billing Address</label>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <input type="checkbox" id="same-addr" checked={billing.sameAsContact} onChange={e => setBilling(b => ({...b, sameAsContact: e.target.checked}))} style={{ width: 14, height: 14, cursor: 'pointer' }} />
                            <label htmlFor="same-addr" style={{ fontSize: 12, color: 'var(--mu)', cursor: 'pointer' }}>Same as contact info</label>
                          </div>
                        </div>
                        {!billing.sameAsContact && (
                          <div>
                            <div className="frow" style={{ marginBottom: 0 }}>
                              <div className="fgrp">
                                <label className="flbl" htmlFor="billing_fn">First Name</label>
                                <input className="finp" id="billing_fn" value={billing.fn} onChange={e => setBilling(b => ({...b, fn: e.target.value}))} placeholder="First name" />
                              </div>
                              <div className="fgrp">
                                <label className="flbl" htmlFor="billing_ln">Last Name</label>
                                <input className="finp" id="billing_ln" value={billing.ln} onChange={e => setBilling(b => ({...b, ln: e.target.value}))} placeholder="Last name" />
                              </div>
                            </div>
                            <div className="fgrp">
                              <label className="flbl" htmlFor="billing_address">Street Address</label>
                              <input className="finp" id="billing_address" value={billing.address} onChange={e => setBilling(b => ({...b, address: e.target.value}))} placeholder="123 Main Street, Unit 4" />
                            </div>
                            <div className="frow">
                              <div className="fgrp">
                                <label className="flbl" htmlFor="billing_city">City</label>
                                <input className="finp" id="billing_city" value={billing.city} onChange={e => setBilling(b => ({...b, city: e.target.value}))} placeholder="Mississauga" />
                              </div>
                              <div className="fgrp">
                                <label className="flbl" htmlFor="billing_province">Province</label>
                                <select className="fsel" id="billing_province" value={billing.province} onChange={e => setBilling(b => ({...b, province: e.target.value}))}>
                                  {['ON','QC','BC','AB','MB','SK','NS','NB','NL','PE','YT','NT','NU'].map(p => <option key={p}>{p}</option>)}
                                </select>
                              </div>
                            </div>
                            <div className="frow">
                              <div className="fgrp">
                                <label className="flbl" htmlFor="billing_postal">Postal Code</label>
                                <input className="finp" id="billing_postal" value={billing.postal} onChange={e => setBilling(b => ({...b, postal: e.target.value.toUpperCase()}))} placeholder="A1A 1A1" maxLength={7} />
                              </div>
                              <div className="fgrp">
                                <label className="flbl" htmlFor="billing_country">Country</label>
                                <select className="fsel" id="billing_country" value={billing.country} onChange={e => setBilling(b => ({...b, country: e.target.value}))}>
                                  <option>Canada</option>
                                  <option>United States</option>
                                </select>
                              </div>
                            </div>
                          </div>
                        )}
                        {billing.sameAsContact && (
                          <div style={{ background: 'var(--s2)', border: '1px solid var(--bd)', borderRadius: 8, padding: '10px 14px', fontSize: 12, color: 'var(--mu)' }}>
                            <span style={{display:'inline-flex',verticalAlign:'middle',marginRight:4}}>{ICONS.check(12)}</span>Billing name: <strong style={{ color: 'var(--tx)' }}>{form.fn} {form.ln}</strong> · Contact info used for billing
                          </div>
                        )}
                      </div>
                    </div>
                  )}




                </div>

                {/* Trust badges */}
                <div style={{ display: 'flex', gap: 16, justifyContent: 'center', marginBottom: 16, flexWrap: 'wrap', padding: '6px 0' }}>
                  {[[ICONS.lock(14),'SSL Encrypted'],[ICONS.check(14),'Free Proof Included'],[ICONS.shield(14),'Quality Guaranteed'],[ICONS.phone(14),'(437) 997-9921']].map(([ico, l]) => (
                    <div key={l} style={{ fontSize: 11, color: 'var(--mu)', display: 'flex', alignItems: 'center', gap: 5 }}><span>{ico}</span>{l}</div>
                  ))}
                </div>

                {/* Place order */}
                <button onClick={handlePlace} disabled={placing} style={{ width: '100%', background: placing ? 'var(--bd)' : 'var(--o)', color: placing ? 'var(--mu)' : '#000', border: 'none', borderRadius: 'var(--r)', padding: '16px 20px', fontSize: 16, fontWeight: 800, cursor: placing ? 'not-allowed' : 'pointer', fontFamily: "'DM Sans',sans-serif", transition: 'all .2s', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, marginBottom: 10 }}>
                  {placing
                    ? <><span style={{ display: 'inline-block', animation: 'spin 0.8s linear infinite' }}>⏳</span> Placing Order…</>
                    : <>{ICONS.lock(15)} Place Order — ${total.toFixed(2)}</>
                  }
                </button>
                <div style={{ textAlign: 'center', fontSize: 11, color: 'var(--mu)' }}>
                  By placing this order you agree to our <span onClick={() => window.open('/terms','_blank')} style={{ color: 'var(--o)', cursor: 'pointer' }}>Terms & Conditions</span>
                </div>

                <button onClick={goBack} style={{ display: 'block', width: '100%', textAlign: 'center', marginTop: 12, fontSize: 12, color: 'var(--mu)', background: 'none', border: 'none', cursor: 'pointer' }}>← Back to Artwork</button>
              </div>
            )}
          </div>

          {/* Right — sticky summary */}
          <div style={{ position: 'sticky', top: 80 }} className="ck-sum">
            <div style={{ background: 'var(--sf)', border: '1px solid var(--bd)', borderRadius: 'var(--rl)', padding: 20 }}>
              <div className="D" style={{ fontSize: 18, marginBottom: 14 }}>Order Summary</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 7, marginBottom: 14, maxHeight: 220, overflowY: 'auto' }}>
                {cart.map(item => (
                  <div key={item.cartId} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 12 }}>
                    <span style={{ color: 'var(--mu)', flex: 1, lineHeight: 1.4 }}>{item.name} <strong style={{ color: 'var(--tx)' }}>x{item.qty}</strong></span>
                    <span style={{ color: 'var(--tx)', fontWeight: 700, flexShrink: 0 }}>${item.price.toFixed(2)}</span>
                  </div>
                ))}
              </div>
              <div style={{ height: 1, background: 'var(--bd)', marginBottom: 10 }} />
              {[[`Subtotal`, `$${cartSubtotal.toFixed(2)}`], shipCost > 0 ? [`Shipping`, `$${shipCost.toFixed(2)}`] : null, rushFee > 0 ? [`${turnaround} fee`, `$${rushFee.toFixed(2)}`] : null, [taxInfo.label, `$${hst.toFixed(2)}`]].filter(Boolean).map(([l, v]) => (
                <div key={l} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--mu)', marginBottom: 6 }}><span>{l}</span><span>{v}</span></div>
              ))}
              <div style={{ height: 1, background: 'var(--bd)', margin: '10px 0' }} />
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontWeight: 700, fontSize: 14 }}>Total</span>
                <span style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 900, fontSize: 28, color: 'var(--o)' }}>${total.toFixed(2)}</span>
              </div>

              {step > 1 && form.fn && (
                <div style={{ marginTop: 14, paddingTop: 14, borderTop: '1px solid var(--bd)', fontSize: 12 }}>
                  <div style={{ color: 'var(--mu)', marginBottom: 4, fontSize: 10, textTransform: 'uppercase', letterSpacing: '.06em', fontWeight: 700 }}>Ordering as</div>
                  <div style={{ fontWeight: 600 }}>{form.fn} {form.ln}</div>
                  <div style={{ color: 'var(--mu)' }}>{form.email}</div>
                  <div style={{ color: 'var(--mu)' }}>{form.phone}</div>
                  <button onClick={() => setStep(1)} style={{ fontSize: 11, color: 'var(--o)', background: 'none', border: 'none', cursor: 'pointer', padding: '4px 0', marginTop: 4, display: 'flex', alignItems: 'center', gap: 4 }}>{ICONS.edit(11)} Edit</button>
                </div>
              )}

              <div style={{ marginTop: 14, paddingTop: 14, borderTop: '1px solid var(--bd)', display: 'flex', justifyContent: 'center', gap: 14 }}>
                <span style={{ fontSize: 11, color: 'var(--mu)', display: 'inline-flex', alignItems: 'center', gap: 3 }}>{ICONS.lock(10)} Secure</span>
                <span style={{ fontSize: 11, color: 'var(--mu)', display: 'inline-flex', alignItems: 'center', gap: 3 }}>{ICONS.check(10)} Free Proof</span>
                <a href="tel:+14379979921" style={{ fontSize: 11, color: 'var(--o)', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 3 }}>{ICONS.phone(10)} Help</a>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── SUCCESS ───────────────────────────────────────────────────────────────────
export function SuccessPage() {
  const navigate = useNavigate();
  const orderNo      = sessionStorage.getItem('last_order_no') || '';
  const deliveryType = sessionStorage.getItem('last_delivery') || 'pickup';
  const shipAddr     = sessionStorage.getItem('last_ship_addr') || '';
  const itemsRaw     = sessionStorage.getItem('last_order_items') || '';
  const totalRaw     = sessionStorage.getItem('last_order_total') || '';
  const items = itemsRaw ? itemsRaw.split('|').filter(Boolean) : [];

  return (
    <div style={{ minHeight: '70vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: '60px 20px' }}>
      <div style={{ marginBottom: 20, display: 'flex', justifyContent: 'center', color: 'var(--o)' }}>{ICONS.celebrate(64)}</div>
      <h1 className="D" style={{ fontSize: 'clamp(32px,5vw,54px)', marginBottom: 10, color: 'var(--gr)' }}>Order Confirmed!</h1>
      <p style={{ fontSize: 14, color: 'var(--mu)', maxWidth: 460, margin: '0 auto 12px', lineHeight: 1.7 }}>Your order has been received. We will be in touch within 1 business day with your proof.</p>
      <div style={{ fontFamily: "'DM Mono',monospace", fontSize: 20, color: 'var(--o)', marginBottom: 20, background: 'rgba(249,115,22,.1)', border: '1px solid rgba(249,115,22,.2)', borderRadius: 8, padding: '10px 28px', display: 'inline-block', letterSpacing: '.05em' }}>{orderNo || 'NCX—'}</div>
      <div style={{ maxWidth: 480, width: '100%', marginBottom: 24 }}>
        {items.length > 0 && (
          <div style={{ background: 'var(--sf)', border: '1px solid var(--bd)', borderRadius: 12, padding: '16px 20px', marginBottom: 12, textAlign: 'left' }}>
            <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: '.1em', textTransform: 'uppercase', color: 'var(--mu)', marginBottom: 10 }}>Order Summary</div>
            {items.map((it, i) => (
              <div key={i} style={{ fontSize: 13, paddingBottom: 7, marginBottom: 7, borderBottom: i < items.length - 1 ? '1px solid var(--bd)' : 'none', color: 'var(--tx)' }}>{it}</div>
            ))}
            {totalRaw && (
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 15, fontWeight: 800, paddingTop: 8, borderTop: '1px solid var(--bd)', marginTop: 4 }}>
                <span>Total Paid</span><span style={{ color: 'var(--o)' }}>{totalRaw}</span>
              </div>
            )}
          </div>
        )}
        <div style={{ background: 'var(--sf)', border: '1px solid var(--bd)', borderRadius: 12, padding: '16px 20px', textAlign: 'left' }}>
          <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: '.1em', textTransform: 'uppercase', color: 'var(--mu)', marginBottom: 10 }}>Next Steps</div>
          {[
            [ICONS.paperclip(14), 'Artwork', 'Email files to info@nexacustoms.ca with your order number'],
            deliveryType === 'pickup'
              ? [ICONS.pin(14), 'Pickup', `${SHOP.street}, Mississauga · Mon–Fri 10AM–8PM`]
              : [ICONS.box(14), 'Shipping', shipAddr + ' · ' + (deliveryType === 'post' ? `${store?.shipping_carrier || 'Canada Post'} 3–7 days` : `${store?.courier_carrier_name || 'Courier'} 1–2 days`)],
            [ICONS.phone(14), 'Questions?', 'Call or text (437) 997-9921'],
          ].map(([icon, k, v]) => (
            <div key={k} style={{ display: 'flex', gap: 12, fontSize: 13, marginBottom: 8, paddingBottom: 8, borderBottom: '1px solid var(--bd)' }}>
              <span style={{ color: 'var(--o)', flexShrink: 0, fontWeight: 600, minWidth: 90, display: 'flex', alignItems: 'center', gap: 6 }}>{icon} {k}</span>
              <span style={{ color: 'var(--mu)' }}>{v}</span>
            </div>
          ))}
        </div>
      </div>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', justifyContent: 'center', marginBottom: 12 }}>
        <button className="btn btn-primary" onClick={() => navigate('/products')}>Continue Shopping</button>
        <button className="btn btn-ghost" onClick={() => navigate('/order-status')} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>{ICONS.box(14)} Track Your Order</button>
      </div>
      <div style={{ fontSize: 12, color: 'var(--mu)' }}>A confirmation has been sent to your email.</div>
    </div>
  );
}

// ── QUOTE ─────────────────────────────────────────────────────────────────────
export function QuotePage() {
  const { showToast, cats, cfg, store, notify } = useApp();
  const navigate = useNavigate();
  const [form, setForm] = useState({ fname: '', lname: '', email: '', phone: '', company: '', cat: 'Business Cards', qty: '', deadline: '', desc: '' });
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [quoteFile, setQuoteFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const upd = k => e => setForm(f => ({ ...f, [k]: e.target.value }));

  async function uploadQuoteFile(file, quoteId) {
    if (!file) return null;
    const supaUrl = cfg.supaUrl(); const supaKey = cfg.supaKey();
    if (!supaUrl || !supaKey) return null;
    setUploading(true);
    const { base, ext } = safeFileName(file.name);
    // quotes/<date>/<quote number>/<customer's own filename>
    const fname = `quotes/${torontoDate()}/${quoteId}/${base}.${ext}`;
    try {
      const res = await fetch(supaUrl + '/storage/v1/object/nexa-media/' + fname, {
        method: 'POST',
        headers: { apikey: supaKey, Authorization: 'Bearer ' + supaKey, 'Content-Type': file.type },
        body: file,
      });
      setUploading(false);
      if (res.ok) return supaUrl + '/storage/v1/object/public/nexa-media/' + fname;
    } catch(e) { console.error('Quote file upload:', e); }
    setUploading(false);
    return null;
  }

  async function submit() {
    if (!form.fname || !form.email || !form.desc) { showToast('Please fill in required fields'); return; }
    setSending(true);
    const id = 'QUO-' + Math.floor(10000 + Math.random() * 90000);
    const fileUrl = quoteFile ? await uploadQuoteFile(quoteFile, id) : null;

    // Save to Supabase
    const supaUrl = cfg.supaUrl(); const supaKey = cfg.supaKey();
    if (supaUrl && supaKey && supaKey.length > 10) {
      fetch(supaUrl + '/rest/v1/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: supaKey, Authorization: 'Bearer ' + supaKey, Prefer: 'return=minimal' },
        body: JSON.stringify({ id, order_number: id, customer_name: form.fname + ' ' + form.lname, customer_email: form.email, customer_phone: form.phone, company: form.company || '', items: form.cat + ': ' + form.desc.slice(0, 200), total: 0, status: 'Quote', source: 'Quote Form', notes: form.desc + (fileUrl ? '\n\nArtwork: ' + fileUrl : ''), created_at: new Date().toISOString() })
      }).catch(e => console.error('Supabase quote save:', e));
    }

    // Telegram
    const tok = cfg.tgToken(); const cid = cfg.tgChat();
    if (tok && cid && notify.alerts.onQuote !== false) {
      sendTelegram(tok, cid, `📋 QUOTE REQUEST\n\nName: ${form.fname} ${form.lname}\nCompany: ${form.company || 'N/A'}\nEmail: ${form.email}\nPhone: ${form.phone || 'N/A'}\nCategory: ${form.cat}\nQty: ${form.qty || 'N/A'}\nDeadline: ${form.deadline || 'N/A'}\nFile: ${fileUrl || 'None'}\n\n${form.desc.slice(0, 200)}`);
    }

    // EmailJS
    const ejsSvc = cfg.ejsSvc(); const ejsKey = cfg.ejsKey(); const ejsTo = cfg.ejsTo();
    const ejsTpl = cfg.ejsCtTpl() || cfg.ejsTpl();
    if (ejsSvc && ejsTpl && ejsKey && notify.alerts.onQuote !== false) {
      const params = {
        to_email:       alertRecipients(notify, ejsTo),
        from_name:      form.fname + ' ' + form.lname,
        from_email:     form.email,
        reply_to:       form.email,
        customer_name:  form.fname + ' ' + form.lname,
        customer_email: form.email,
        customer_phone: form.phone || 'N/A',
        order_number:   id,
        order_id:       id,
        order_items:    `${form.cat} — Qty: ${form.qty || 'N/A'} — Deadline: ${form.deadline || 'N/A'}`,
        total:          'Quote Request',
        payment_method: 'Quote',
        notes:          form.desc,
        message:        `QUOTE REQUEST\n\nName: ${form.fname} ${form.lname}\nEmail: ${form.email}\nPhone: ${form.phone || 'N/A'}\nCategory: ${form.cat}\nQty: ${form.qty || 'N/A'}\nDeadline: ${form.deadline || 'N/A'}\n\nDescription:\n${form.desc}`,
        subject:        `Quote Request from ${form.fname} ${form.lname} — ${form.cat}`,
        phone:          form.phone || 'N/A',
        company:        'N/A',
        delivery:       'N/A',
        turnaround:     'N/A',
      };
      params.email_html = buildAlertEmail(`Quote request — ${form.fname} ${form.lname}`, params, notify);
      try {
        const res = await fetch('https://api.emailjs.com/api/v1.0/email/send', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ service_id: ejsSvc, template_id: ejsTpl, user_id: ejsKey, template_params: params }),
        });
        if (res.ok) { console.log('Quote email sent'); }
        else { const t = await res.text(); console.error('Quote email failed:', t); showToast('Quote saved! Email error: ' + t); }
      } catch (e) { console.error('Quote email error:', e.message); }
    }

    setSending(false);
    setSent(true);
  }

  if (sent) {
    return (
      <div className="W" style={{ padding: '80px 28px', textAlign: 'center' }}>
        <div style={{ marginBottom: 20, display: 'flex', justifyContent: 'center', color: 'var(--o)' }}>{ICONS.clipboard(64)}</div>
        <h1 className="D" style={{ fontSize: 'clamp(28px,4vw,48px)', marginBottom: 12 }}>Quote Request Received!</h1>
        <p style={{ fontSize: 14, color: 'var(--mu)', maxWidth: 460, margin: '0 auto 12px', lineHeight: 1.75 }}>
          Thanks <strong>{form.fname}</strong>! We have received your quote request and will get back to you at <strong>{form.email}</strong> within 1 business day.
        </p>
        <p style={{ fontSize: 13, color: 'var(--mu)', marginBottom: 32 }}>
          For urgent requests call us at <a href="tel:4379979921" style={{ color: 'var(--o)', fontWeight: 700 }}>(437) 997-9921</a>
        </p>
        <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
          <button className="btn btn-primary" onClick={() => setSent(false)}>Submit Another Quote</button>
          <button className="btn btn-ghost" onClick={() => navigate('/')}>Back to Home</button>
        </div>
      </div>
    );
  }

  return (
    <div className="W" style={{ padding: '40px 28px 76px' }}>
      <div style={{ textAlign: 'center', marginBottom: 36 }}>
        <div className="badge-orange" style={{ marginBottom: 12 }}>Free Consultation</div>
        <h1 className="D" style={{ fontSize: 'clamp(32px,5vw,56px)', marginBottom: 8 }}>Request a Quote</h1>
        <p style={{ fontSize: 13, color: 'var(--mu)', maxWidth: 440, margin: '0 auto' }}>Tell us about your project. We will get back to you within 1 business day.</p>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 300px', gap: 24 }} className="qp-layout">
        <div>
          <div style={{ background: 'var(--sf)', border: '1px solid var(--bd)', borderRadius: 'var(--rl)', padding: 24, marginBottom: 14 }}>
            <div className="D" style={{ fontSize: 18, marginBottom: 16 }}>Your Information</div>
            <div className="frow">
              <div className="fgrp"><label className="flbl" htmlFor="fname">First Name *</label><input className="finp" placeholder="John" value={form.fname} id="fname" onChange={upd('fname')} /></div>
              <div className="fgrp"><label className="flbl" htmlFor="lname">Last Name</label><input className="finp" placeholder="Doe" value={form.lname} id="lname" onChange={upd('lname')} /></div>
            </div>
            <div className="frow">
              <div className="fgrp"><label className="flbl" htmlFor="email">Email *</label><input className="finp" type="email" placeholder="ravi@nexacustoms.ca" value={form.email} id="email" onChange={upd('email')} /></div>
              <div className="fgrp"><label className="flbl" htmlFor="phone">Phone</label><input className="finp" type="tel" placeholder="(555) 123-4567" value={form.phone} id="phone" onChange={upd('phone')} /></div>
            </div>
            <div className="fgrp"><label className="flbl" htmlFor="company">Company Name</label><input className="finp" placeholder="Your Company Inc." value={form.company} id="company" onChange={upd('company')} /></div>
          </div>
          <div style={{ background: 'var(--sf)', border: '1px solid var(--bd)', borderRadius: 'var(--rl)', padding: 24, marginBottom: 14 }}>
            <div className="D" style={{ fontSize: 18, marginBottom: 16 }}>Project Details</div>
            <div className="fgrp"><label className="flbl" htmlFor="cat">Product Category</label>
              <select className="fsel" value={form.cat} id="cat" onChange={upd('cat')}>
                {cats.map(c => <option key={c.id}>{c.l}</option>)}
                <option>Other / Custom</option>
              </select>
            </div>
            <div className="frow">
              <div className="fgrp"><label className="flbl" htmlFor="qty">Quantity</label><input className="finp" placeholder="e.g. 500" value={form.qty} id="qty" onChange={upd('qty')} /></div>
              <div className="fgrp"><label className="flbl" htmlFor="deadline">Deadline</label><input className="finp" type="date" value={form.deadline} id="deadline" onChange={upd('deadline')} /></div>
            </div>
            <div className="fgrp"><label className="flbl" htmlFor="desc">Project Description *</label><textarea className="ftxt" rows="4" placeholder="Sizes, finishes, deadline, special requirements..." value={form.desc} id="desc" onChange={upd('desc')} /></div>
          </div>
          <div style={{ background: 'var(--sf)', border: '1px solid var(--bd)', borderRadius: 'var(--rl)', padding: 20, marginBottom: 14 }}>
            <div className="D" style={{ fontSize: 16, marginBottom: 4 }}>Attach Artwork <span style={{ fontSize: 12, fontWeight: 400, color: 'var(--mu)' }}>(optional)</span></div>
            <p style={{ fontSize: 12, color: 'var(--mu)', marginBottom: 12 }}>Upload your logo, artwork, or reference file. PDF, AI, EPS, PNG, JPG accepted. Max 20MB.</p>
            <label style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px', border: '2px dashed var(--bd)', borderRadius: 10, cursor: 'pointer',
              background: quoteFile ? 'rgba(34,197,94,.05)' : 'var(--s2)', borderColor: quoteFile ? 'rgba(34,197,94,.4)' : 'var(--bd)' }}>
              <input type="file" accept=".pdf,.ai,.eps,.png,.jpg,.jpeg,.psd,.svg,.tiff" style={{ display: 'none' }}
                onChange={e => setQuoteFile(e.target.files[0] || null)} />
              <span style={{ display: 'flex', color: quoteFile ? 'var(--gr)' : 'var(--mu)' }}>{quoteFile ? ICONS.check(22) : ICONS.paperclip(22)}</span>
              <div>
                <div style={{ fontSize: 13, fontWeight: 600, color: quoteFile ? '#22c55e' : 'var(--tx)' }}>
                  {quoteFile ? quoteFile.name : 'Click to attach a file'}
                </div>
                {quoteFile && <div style={{ fontSize: 11, color: 'var(--mu)', marginTop: 2 }}>{(quoteFile.size / 1024 / 1024).toFixed(2)} MB · Click to change</div>}
              </div>
            </label>
            {uploading && <div style={{ fontSize: 12, color: 'var(--o)', marginTop: 8 }}>⏳ Uploading file…</div>}
          </div>
          <button className="btn btn-primary" onClick={submit} disabled={sending || uploading}
            style={{ width: '100%', justifyContent: 'center', fontSize: 14, padding: 14, borderRadius: 'var(--r)', opacity: (sending || uploading) ? 0.7 : 1 }}>
            {sending ? 'Sending…' : uploading ? 'Uploading…' : 'Send Quote Request →'}
          </button>
        </div>
        <div>
          <div style={{ background: 'var(--sf)', border: '1px solid var(--bd)', borderRadius: 'var(--rl)', padding: 20, marginBottom: 12 }}>
            <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: '.1em', textTransform: 'uppercase', color: 'var(--o)', marginBottom: 12 }}>Why Nexa Customs?</div>
            {['Response within 1 business day','Free digital proof before printing','Same-day pickup in Mississauga','Quality guaranteed — reprint if not satisfied','Locally owned in Mississauga'].map(t => (
              <div key={t} style={{ display: 'flex', gap: 8, fontSize: 12, marginBottom: 8, color: 'var(--mu)' }}><span style={{ color: 'var(--o)' }}>✓</span>{t}</div>
            ))}
          </div>
          <div style={{ background: 'var(--sf)', border: '1px solid var(--bd)', borderRadius: 'var(--rl)', padding: 20 }}>
            <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: '.1em', textTransform: 'uppercase', color: 'var(--o)', marginBottom: 12 }}>Contact Directly</div>
            {[[ICONS.phone(14),'(437) 997-9921','tel:+14379979921'],[ICONS.mail(14),'info@nexacustoms.ca','mailto:info@nexacustoms.ca'],[ICONS.pin(14), `${store.address}, ${store.city}`, null]].map(([ico, val, href]) => (
              <div key={val} style={{ fontSize: 12, color: 'var(--mu)', display: 'flex', gap: 9, marginBottom: 10 }}>
                {ico} {href ? <a href={href} style={{ color: 'var(--o)' }}>{val}</a> : val}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}


// ── CONTACT ───────────────────────────────────────────────────────────────────
export function ContactPage() {
  const { store, showToast, cfg, notify } = useApp();
  const [form, setForm] = useState({ name: '', email: '', phone: '', msg: '' });
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const upd = k => e => setForm(f => ({ ...f, [k]: e.target.value }));

  async function handleSend() {
    if (!form.name.trim()) { showToast('Please enter your name'); return; }
    if (!form.email.trim() || !form.email.includes('@')) { showToast('Please enter a valid email'); return; }
    if (!form.msg.trim()) { showToast('Please enter a message'); return; }
    setSending(true);

    const ejsSvc = cfg.ejsSvc();
    const ejsKey = cfg.ejsKey();
    const ejsTo  = cfg.ejsTo();
    // Use dedicated contact template if set, otherwise fall back to order template
    const ejsTpl = cfg.ejsCtTpl() || cfg.ejsTpl();

    if (ejsSvc && ejsTpl && ejsKey && notify.alerts.onContact !== false) {
      const params = {
        to_email:    alertRecipients(notify, ejsTo),
        from_name:   form.name,
        from_email:  form.email,
        reply_to:    form.email,
        phone:       form.phone || 'Not provided',
        message:     form.msg,
        subject:     `New Contact Message from ${form.name}`,
        customer_name:  form.name,
        customer_email: form.email,
        customer_phone: form.phone || 'Not provided',
        order_number:   'Contact Form',
        order_items:    'N/A',
        total:          'N/A',
        payment_method: 'N/A',
        notes:          form.msg,
      };
      params.email_html = buildAlertEmail(`New message from ${form.name}`, params, notify);
      try {
        await sendEmailJS(ejsSvc, ejsTpl, ejsKey, params);
        console.log('Contact email sent');
        setSent(true);
        setForm({ name: '', email: '', phone: '', msg: '' });
      } catch (err) {
        console.error('Contact email failed:', err.message);
        showToast('Email error: ' + err.message);
      }
    } else {
      console.warn('EmailJS not configured');
      // Still show success to user so they know we got their message
      setSent(true);
      setForm({ name: '', email: '', phone: '', msg: '' });
    }
    setSending(false);
  }

  return (
    <div className="W" style={{ padding: '40px 28px 76px' }}>
      <div style={{ textAlign: 'center', marginBottom: 36 }}>
        <h1 className="D" style={{ fontSize: 'clamp(32px,5vw,56px)', marginBottom: 8 }}>{store.contact_title || 'Get In Touch'}</h1>
        <p style={{ fontSize: 13, color: 'var(--mu)' }}>{store.contact_intro || 'We are here to help with any print project, big or small.'}</p>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 24 }} className="ct-grid">
        {[
          { ico: ICONS.phone(28), t: 'Call Us', val: store.phone, href: `tel:+${store.phone_raw}`, sub: store.contact_call_sub ?? 'Mon–Fri 10AM–8PM · Closed weekends' },
          { ico: ICONS.mail(28), t: 'Email Us', val: store.email, href: `mailto:${store.email}`, sub: store.contact_email_sub ?? 'Response within 1 business day' },
          { ico: ICONS.pin(28), t: 'Visit Us', val: `${store.address}\n${store.city}`, href: null, sub: store.contact_visit_sub || null },
          { ico: ICONS.chat(28), t: 'WhatsApp', val: store.phone, href: `https://wa.me/${store.phone_raw}`, sub: store.contact_wa_sub ?? 'Send photos of your project' },
        ].map(c => (
          <div key={c.t} className="card" style={{ padding: 24 }}>
            <div style={{ marginBottom: 12, display: 'flex', justifyContent: 'center', color: 'var(--o)' }}>{c.ico}</div>
            <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 5 }}>{c.t}</div>
            {c.href ? <a href={c.href} style={{ color: 'var(--o)', fontSize: 14, fontWeight: 700 }}>{c.val}</a> : <div style={{ fontSize: 13, color: 'var(--mu)', whiteSpace: 'pre-line' }}>{c.val}</div>}
            {c.sub && <p style={{ fontSize: 11, color: 'var(--mu)', marginTop: 5 }}>{c.sub}</p>}
          </div>
        ))}
      </div>
      <div style={{ background: 'var(--sf)', border: '1px solid var(--bd)', borderRadius: 'var(--rl)', padding: 24, maxWidth: 560, margin: '0 auto' }}>
        <div className="D" style={{ fontSize: 18, marginBottom: 16 }}>{store.contact_form_title || 'Send Us a Message'}</div>

        {sent ? (
          <div style={{ textAlign: 'center', padding: '32px 16px' }}>
            <div style={{ marginBottom: 16, display: 'flex', justifyContent: 'center', color: 'var(--gr)' }}>{ICONS.check(48)}</div>
            <div style={{ fontWeight: 800, fontSize: 20, marginBottom: 8 }}>Message Sent!</div>
            <p style={{ fontSize: 13, color: 'var(--mu)', lineHeight: 1.7, marginBottom: 20 }}>
              Thanks for reaching out, <strong>{form.name || 'there'}</strong>! We will reply to your email within 1 business day.<br />
              For urgent orders call us at <a href="tel:4379979921" style={{ color: 'var(--o)', fontWeight: 700 }}>(437) 997-9921</a>.
            </p>
            <button className="btn btn-ghost" onClick={() => setSent(false)} style={{ fontSize: 13 }}>Send Another Message</button>
          </div>
        ) : (
          <>
            <div className="frow">
              <div className="fgrp"><label className="flbl" htmlFor="name">Name *</label><input className="finp" placeholder="Your name" value={form.name} id="name" onChange={upd('name')} /></div>
              <div className="fgrp"><label className="flbl" htmlFor="email">Email *</label><input className="finp" placeholder="your@email.com" value={form.email} id="email" onChange={upd('email')} /></div>
            </div>
            <div className="fgrp"><label className="flbl" htmlFor="phone">Phone (optional)</label><input className="finp" placeholder="(416) 555-0000" value={form.phone} id="phone" onChange={upd('phone')} /></div>
            <div className="fgrp"><label className="flbl" htmlFor="msg">Message *</label><textarea className="ftxt" rows="4" placeholder="Tell us about your project..." value={form.msg} id="msg" onChange={upd('msg')} /></div>
            <button className="btn btn-primary" onClick={handleSend} disabled={sending}
              style={{ width: '100%', justifyContent: 'center', fontSize: 14, padding: 13, borderRadius: 'var(--r)', opacity: sending ? 0.7 : 1, cursor: sending ? 'wait' : 'pointer' }}>
              {sending ? 'Sending…' : 'Send Message →'}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

// ── ORDER STATUS PAGE ─────────────────────────────────────────────────────────
export function OrderStatusPage() {
  const { cfg, store } = useApp();
  const navigate = useNavigate();
  const [orderNo, setOrderNo] = useState('');
  const [email,   setEmail]   = useState('');
  const [loading, setLoading] = useState(false);
  const [order,   setOrder]   = useState(null);
  const [error,   setError]   = useState('');

  const STATUSES = ['Order Received','Proof Sent','Printing','Printed','Shipped','Delivered'];
  const STATUS_INFO = {
    'Order Received': { icon: ICONS.clipboard(44), label: 'Order Received', desc: 'We have your order and are reviewing your artwork.' },
    'Proof Sent':      { icon: ICONS.image(44),     label: 'Proof Sent',     desc: 'Check your email — we\'ve sent a proof for your approval before we print.' },
    'Printing':        { icon: ICONS.printer(44),   label: 'Printing',       desc: 'Your order is on the press right now.' },
    'Printed':         { icon: ICONS.box(44),       label: 'Printed',        desc: 'Printing is done — your order is being finished and packed.' },
    'Shipped':         { icon: ICONS.truck(44),     label: 'Shipped',        desc: "Your order is on its way." },
    'Delivered':       { icon: ICONS.celebrate(44), label: 'Delivered',      desc: 'Order delivered. Thank you for choosing Nexa Customs!' },
    'Cancelled':       { icon: ICONS.closeCircle(44), label: 'Cancelled',    desc: 'This order has been cancelled. Contact us if you have questions.' },
  };

  async function lookup() {
    const no = orderNo.trim().toUpperCase();
    const em = email.trim().toLowerCase();
    if (!no || !em) { setError('Please enter your order number and email.'); return; }
    if (!no.startsWith('NCX-') && !no.startsWith('QUO-')) { setError('Order numbers start with NCX- or QUO-'); return; }
    setLoading(true); setError(''); setOrder(null);
    const supaUrl = cfg.supaUrl(); const supaKey = cfg.supaKey();
    if (!supaUrl || !supaKey) { setError('Order tracking unavailable — store not configured.'); setLoading(false); return; }
    try {
      // Server-side lookup: the database only returns an order when BOTH the order number and email match
      const res = await fetch(supaUrl + '/rest/v1/rpc/track_order', {
        method: 'POST',
        headers: { apikey: supaKey, Authorization: 'Bearer ' + supaKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_order: no, p_email: em }),
      });
      if (!res.ok) throw new Error('lookup failed ' + res.status);
      const match = await res.json();
      if (!match || !match.order_number) { setError("We couldn't find an order with that number and email. Please double-check both and try again."); setLoading(false); return; }
      setOrder(match);
    } catch(e) { setError('Could not connect. Please try again.'); }
    setLoading(false);
  }

  const isPickup = order?.delivery === 'pickup';
  const st = order ? (() => {
    const base = STATUS_INFO[order.status] || STATUS_INFO['Order Received'];
    if (order.status === 'Shipped' && isPickup) return { ...base, label: 'Ready for Pickup', desc: 'Your order is ready — come pick it up at ' + SHOP.street + ', Mississauga.' };
    if (order.status === 'Delivered' && isPickup) return { ...base, label: 'Picked Up', desc: 'Order picked up. Thank you for choosing Nexa Customs!' };
    return base;
  })() : null;
  const activeIdx = order ? STATUSES.indexOf(order.status) : -1;

  return (
    <div style={{ padding: '48px 0 80px' }}>
      <div className="W" style={{ maxWidth: 580, margin: '0 auto' }}>
        <div style={{ textAlign: 'center', marginBottom: 36 }}>
          <div className="badge-orange" style={{ marginBottom: 12 }}>Order Tracking</div>
          <h1 className="D" style={{ fontSize: 'clamp(28px,5vw,48px)', marginBottom: 10 }}>Track Your Order</h1>
          <p style={{ fontSize: 13, color: 'var(--mu)' }}>Enter your order number (like NCX-1234567) and email to check your production status.</p>
        </div>

        <div style={{ background: 'var(--sf)', border: '1px solid var(--bd)', borderRadius: 14, padding: 24, marginBottom: 24 }}>
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.08em', color: 'var(--mu)', display: 'block', marginBottom: 6 }}>Order Number</label>
            <input style={{ width: '100%', background: 'var(--s2)', border: '1px solid var(--bd)', color: 'var(--tx)', padding: '11px 14px', borderRadius: 8, fontSize: 14, outline: 'none', fontFamily: "'DM Mono',monospace", letterSpacing: '.05em', boxSizing: 'border-box' }}
              placeholder="NCX-12345" value={orderNo}
              onChange={e => setOrderNo(e.target.value.toUpperCase())}
              onKeyDown={e => e.key === 'Enter' && lookup()} />
          </div>
          <div style={{ marginBottom: 18 }}>
            <label style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.08em', color: 'var(--mu)', display: 'block', marginBottom: 6 }}>Email Address</label>
            <input type="email" style={{ width: '100%', background: 'var(--s2)', border: '1px solid var(--bd)', color: 'var(--tx)', padding: '11px 14px', borderRadius: 8, fontSize: 14, outline: 'none', boxSizing: 'border-box' }}
              placeholder="you@example.com" value={email}
              onChange={e => setEmail(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && lookup()} />
          </div>
          {error && <div style={{ fontSize: 12, color: '#f87171', marginBottom: 12, padding: '8px 12px', background: 'rgba(239,68,68,.08)', borderRadius: 7 }}>{error}</div>}
          <button onClick={lookup} disabled={loading}
            style={{ width: '100%', padding: '13px', borderRadius: 9, background: 'var(--o)', color: '#000', border: 'none', fontWeight: 700, fontSize: 14, cursor: loading ? 'wait' : 'pointer', opacity: loading ? 0.7 : 1, fontFamily: "'DM Sans',sans-serif" }}>
            <span style={{display:'inline-flex',alignItems:'center',gap:6}}>{ICONS.search(14)} {loading ? 'Looking up…' : 'Track Order'}</span>
          </button>
        </div>

        {order && st && (
          <div style={{ background: 'var(--sf)', border: '1px solid var(--bd)', borderRadius: 14, padding: 24 }}>
            <div style={{ textAlign: 'center', marginBottom: 28, padding: '20px', background: 'var(--s2)', borderRadius: 10 }}>
              <div style={{ marginBottom: 8, display: 'flex', justifyContent: 'center', color: 'var(--o)' }}>{st.icon}</div>
              <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 900, fontSize: 22, marginBottom: 6 }}>{st.label}</div>
              <div style={{ fontSize: 13, color: 'var(--mu)' }}>{st.desc}</div>
            </div>

            {order.status !== 'Cancelled' && (
              <div style={{ marginBottom: 24 }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6,1fr)', gap: 4 }}>
                  {STATUSES.map((s, i) => {
                    const done    = i <= activeIdx;
                    const current = i === activeIdx;
                    const shortLabel = s === 'Order Received' ? 'Received' : s === 'Proof Sent' ? 'Proof' : s === 'Printing' ? 'Printing' : s === 'Printed' ? 'Printed' : s === 'Shipped' ? (isPickup ? 'Ready' : 'Shipped') : (isPickup ? 'Picked Up' : 'Delivered');
                    return (
                      <div key={s} style={{ textAlign: 'center' }}>
                        <div style={{ height: 5, borderRadius: 4, background: done ? 'var(--o)' : 'var(--bd)', marginBottom: 6 }} />
                        <div style={{ fontSize: 9, fontWeight: current ? 700 : 400, color: current ? 'var(--o)' : done ? 'var(--tx)' : 'var(--mu)' }}>
                          {shortLabel}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {order.tracking_number && (
              <div style={{ textAlign: 'center', fontSize: 12, color: 'var(--mu)', marginBottom: 18, padding: '10px 14px', background: 'var(--s2)', borderRadius: 8 }}>
                Tracking #: <span style={{ fontFamily: "'DM Mono',monospace", color: 'var(--tx)', fontWeight: 700 }}>{order.tracking_number}</span>
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 0, marginBottom: 18 }}>
              {[
                ['Order #',  order.order_number],
                ['Name',     order.customer_name || '—'],
                ['Items',    order.items],
                ['Total',    order.total ? '$'+parseFloat(order.total).toFixed(2) : '—'],
                ['Delivery', order.delivery === 'pickup' ? 'Free Pickup — Mississauga' : order.delivery === 'post' ? (store?.shipping_carrier || 'Canada Post') : order.delivery === 'courier' ? (store?.courier_carrier_name || 'Courier') : order.delivery || '—'],
                ['Placed',   order.created_at ? new Date(order.created_at).toLocaleDateString('en-CA',{year:'numeric',month:'long',day:'numeric'}) : '—'],
              ].map(([k,v],i,arr) => (
                <div key={k} style={{ display:'grid', gridTemplateColumns:'110px 1fr', gap:10, padding:'10px 0', borderBottom: i<arr.length-1?'1px solid var(--bd)':'none', fontSize:13 }}>
                  <span style={{ color:'var(--mu)', fontWeight:600 }}>{k}</span>
                  <span style={{ color:'var(--tx)' }}>{v}</span>
                </div>
              ))}
            </div>

            <div style={{ padding: '12px 14px', background: 'rgba(249,115,22,.06)', borderRadius: 8, fontSize: 12, color: 'var(--mu)', borderLeft: '3px solid var(--o)' }}>
              <span style={{display:'inline-flex',verticalAlign:'middle',marginRight:5}}>{ICONS.phone(13)}</span>Questions? Call <a href="tel:+14379979921" style={{ color: 'var(--o)', fontWeight: 700 }}>(437) 997-9921</a> or email <a href="mailto:info@nexacustoms.ca" style={{ color: 'var(--o)' }}>info@nexacustoms.ca</a>
            </div>
          </div>
        )}

        <div style={{ textAlign: 'center', marginTop: 24 }}>
          <button onClick={() => navigate('/products')} style={{ background: 'none', border: 'none', color: 'var(--mu)', fontSize: 12, cursor: 'pointer' }}>← Back to Products</button>
        </div>
      </div>
    </div>
  );
}
