import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp, imgUrl } from '../context/AppContext';
import { DEFAULT_STORE } from '../data/products';
import ProductCard from '../components/ProductCard';
import ICONS from '../components/Icons';
import { startingPrice } from '../lib/productPricing';

export default function HomePage() {
  const { cats, prods, store: _store, showProduct } = useApp();
  const store = { ...DEFAULT_STORE, ..._store };
  const TESTIMONIALS = (store.testimonials && store.testimonials.length > 0) ? store.testimonials : DEFAULT_STORE.testimonials;
  const navigate = useNavigate();
  const [slide, setSlide] = useState(0);
  const [tIdx, setTIdx] = useState(0);

  const defaultSlides = [
    { ico: 'idcard', title: 'Premium Business Cards', sub: 'From $24.32 · Same-week turnaround · Free design proof', img: '', link: '/products/business-cards' },
    { ico: 'signpost', title: 'Vinyl Banners & Signs', sub: 'Custom sizes · Full colour · Indoor & outdoor · Rush available', img: '', link: '/products/signs-banners' },
    { ico: 'car', title: 'Vehicle Wraps', sub: 'Full & partial wraps · Cast vinyl · 5–7 year life · Professional install', img: '', link: '/products/vehicle-graphics' },
    { ico: 'doc', title: 'Flyers & Postcards', sub: '1,000 flyers from $99 · Canada-wide shipping · 100lb gloss or matte', img: '', link: '/products/flyers-postcards' },
  ];
  const slides = (store.hero_slides && store.hero_slides.length > 0) ? store.hero_slides : defaultSlides;

  useEffect(() => { const t = setInterval(() => setSlide(i => (i + 1) % slides.length), 4000); return () => clearInterval(t); }, [slides.length]);

  const featured = prods.filter(p => !p.disabled && (p.badge === 'Most Popular' || p.badge === 'Best Seller')).slice(0, 8);
  const displayProds = featured.length >= 8 ? featured : [...featured, ...prods.filter(p => !p.disabled && !featured.includes(p))].slice(0, 8);

  // Hero collage: real photos of three popular products (business cards, banners/signs, flyers).
  // If fewer than two products have photos, the hero keeps its original single-column layout.
  const hasPhoto = x => !x.disabled && startingPrice(x) > 0 && (x.imgs || []).some(Boolean);
  const pickFrom = cat => prods.find(x => x.cat === cat && hasPhoto(x) && (x.badge === 'Most Popular' || x.badge === 'Best Seller')) || prods.find(x => x.cat === cat && hasPhoto(x));
  let collage = ['business-cards', 'signs-banners', 'flyers-postcards'].map(pickFrom).filter(Boolean);
  if (collage.length < 3) collage = [...collage, ...prods.filter(x => hasPhoto(x) && !collage.includes(x))].slice(0, 3);
  const autoCards = collage.map(x => ({ key: x.id, name: x.name, img: (x.imgs || []).find(Boolean), sub: `from $${startingPrice(x).toFixed(2)}`, href: `/products/${x.cat}/${x.id}` }));
  // Cards set in Admin → Appearance → Hero Cards (used when at least two have a photo); otherwise the automatic ones
  const customCards = (Array.isArray(store.hero_cards) ? store.hero_cards : []).filter(c => c && typeof c.img === 'string' && c.img).slice(0, 3)
    .map((c, i) => ({ key: 'c' + i, name: String(c.title || ''), img: c.img, sub: String(c.sub || ''), href: String(c.link || '').trim() }));
  const cards = customCards.length >= 2 ? customCards : autoCards;
  const showCollage = cards.length >= 2;
  function openCard(e, href) {
    if (!href) { e.preventDefault(); return; }
    if (/^https?:\/\//i.test(href) || e.metaKey || e.ctrlKey || e.shiftKey) return;     // outside links and new-tab clicks work as normal
    e.preventDefault(); navigate(href.startsWith('/') ? href : '/' + href); window.scrollTo(0, 0);
  }

  return (
    <div>
      {/* HERO */}
      <section style={{ position: 'relative', padding: '76px 0 100px' }}>
        <div style={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none' }}>
          {store.hero_bg && <img src={imgUrl(store.hero_bg, 500, 35)} alt="" width="500" height="500" decoding="async" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', opacity: 0.18 }} />}
          <div style={{ position: 'absolute', inset: 0, backgroundImage: 'linear-gradient(rgba(249,115,22,.04) 1px,transparent 1px),linear-gradient(90deg,rgba(249,115,22,.04) 1px,transparent 1px)', backgroundSize: '54px 54px' }} />
          <div style={{ position: 'absolute', top: -120, right: -60, width: 640, height: 640, borderRadius: '50%', background: 'radial-gradient(circle,rgba(249,115,22,.1) 0%,transparent 68%)' }} />
        </div>
        <div className="W">
          <div className={showCollage ? 'hero-grid' : undefined} style={{ marginBottom: 40, position: 'relative', zIndex: 1 }}>
          <div>
            <div className="badge-orange" style={{ marginBottom: 18 }}>{store.hero_badge || "Mississauga's Print Experts"}</div>
            <h1 className="D" style={{ fontSize: showCollage ? 'clamp(40px,4.6vw,68px)' : 'clamp(44px,6vw,76px)', marginBottom: 20, lineHeight: 1.03, maxWidth: showCollage ? 'none' : 780 }}>
              {store.hero1}<br />
              <span style={{ color: 'var(--o)' }}>{store.hero_accent}</span><br />
              {store.hero2}
            </h1>
            <p style={{ fontSize: 15, color: 'var(--mu)', maxWidth: 480, marginBottom: 30, lineHeight: 1.78 }}>{store.hero_sub}</p>
            <div style={{ display: 'flex', gap: 10, marginBottom: 36, flexWrap: 'wrap' }}>
              <button className="btn btn-primary" onClick={() => navigate('/products')}>Shop All Products →</button>
              <button className="btn btn-ghost" onClick={() => navigate('/quote')}>Get a Free Quote</button>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 22, flexWrap: 'wrap' }}>
              {[['10K+', 'Orders Completed'], ['500+', 'Happy Clients'], ['24hr', 'Rush Available'], [`${store.google_rating || '5.0'}★`, 'Google Rating']].map(([n, l], i, arr) => (
                <div key={l} style={{ display: 'flex', alignItems: 'center', gap: 22 }}>
                  <div>
                    <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 800, fontSize: 26, lineHeight: 1 }}>{n}</div>
                    <div style={{ fontSize: 11, color: 'var(--mu)' }}>{l}</div>
                  </div>
                  {i < arr.length - 1 && <div style={{ width: 1, height: 34, background: 'var(--bd)' }} />}
                </div>
              ))}
            </div>
          </div>
          {showCollage && (
            <div className="hero-collage" aria-label="Popular products">
              <div className="hero-collage-glow" />
              {cards.map((c, i) => (
                <a key={c.key} href={c.href || undefined} className={`hero-card hero-card-${i + 1}`} onClick={e => openCard(e, c.href)} aria-label={[c.name, c.sub].filter(Boolean).join(', ') || 'Featured'}>
                  <img src={imgUrl(c.img, 640, 70)} alt={c.name} width="640" height="480" decoding="async" loading={i === 0 ? 'eager' : 'lazy'} />
                  {(c.name || c.sub) && <span className="hero-card-cap"><strong>{c.name}</strong><em>{c.sub}</em></span>}
                </a>
              ))}
            </div>
          )}
          </div>

          {/* Big full-width slide showcase */}
          <div style={{ position: 'relative', zIndex: 1 }}>
            <div className="hero-slide-box" style={{ background: 'var(--sf)', border: '1px solid var(--bd)', borderRadius: 20, overflow: 'hidden', boxShadow: '0 40px 100px rgba(0,0,0,.55)', minHeight: 480, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', position: 'relative', cursor: slides[slide]?.link ? 'pointer' : 'default' }}
              onClick={() => slides[slide]?.link && navigate(slides[slide].link)}>
              {slides[slide]?.link && (
                <div style={{ position: 'absolute', top: 18, right: 18, background: 'var(--o)', color: '#000', fontSize: 12, fontWeight: 800, padding: '7px 16px', borderRadius: 20, zIndex: 2, letterSpacing: '.05em', textTransform: 'uppercase' }}>Shop Now →</div>
              )}
              {slides[slide]?.img
                ? (
                  <div style={{ position: 'relative', width: '100%', height: '100%' }}>
                    <img src={imgUrl(slides[slide].img, 1800)} alt={slides[slide].title} width="1800" height="480" className="hero-slide-img" style={{ width: '100%', height: 480, objectFit: 'cover', display: 'block' }} fetchpriority="high" />
                    {(slides[slide]?.title || slides[slide]?.sub) && (
                      <div className="hero-slide-caption" style={{ position: 'absolute', bottom: 0, left: 0, right: 0, background: 'linear-gradient(transparent, rgba(0,0,0,0.8))', padding: '80px 40px 32px', textAlign: 'left' }}>
                        {slides[slide]?.title && <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 900, fontSize: 'clamp(22px,3.4vw,40px)', textTransform: 'uppercase', color: '#fff', marginBottom: 6 }}>{slides[slide].title}</div>}
                        {slides[slide]?.sub && <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.85)', lineHeight: 1.6, maxWidth: 520 }}>{slides[slide].sub}</div>}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="hero-slide-fallback" style={{ padding: 48, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', width: '100%' }}>
                    <div className="hero-slide-fallback-icon" style={{ marginBottom: 22, color: 'var(--mu)', display: 'flex' }}>{(ICONS[slides[slide]?.ico] || ICONS.printer)(96)}</div>
                    <div style={{ fontFamily: "'Barlow Condensed',sans-serif", fontWeight: 900, fontSize: 'clamp(24px,3.6vw,44px)', textTransform: 'uppercase', marginBottom: 10 }}>{slides[slide]?.title}</div>
                    <div style={{ fontSize: 13, color: 'var(--mu)', lineHeight: 1.6, maxWidth: 480 }}>{slides[slide]?.sub}</div>
                  </div>
                )
              }
              <button onClick={e => { e.stopPropagation(); setSlide(i => (i - 1 + slides.length) % slides.length); }} style={{ position: 'absolute', left: 18, top: '50%', transform: 'translateY(-50%)', width: 44, height: 44, borderRadius: '50%', background: 'rgba(0,0,0,.45)', border: '1px solid rgba(255,255,255,.2)', color: '#fff', fontSize: 18, cursor: 'pointer', zIndex: 2 }}>‹</button>
              <button onClick={e => { e.stopPropagation(); setSlide(i => (i + 1) % slides.length); }} style={{ position: 'absolute', right: 18, top: '50%', transform: 'translateY(-50%)', width: 44, height: 44, borderRadius: '50%', background: 'rgba(0,0,0,.45)', border: '1px solid rgba(255,255,255,.2)', color: '#fff', fontSize: 18, cursor: 'pointer', zIndex: 2 }}>›</button>
              <div style={{ display: 'flex', gap: 8, padding: '10px 0', position: 'absolute', bottom: 16 }}>
                {slides.map((_, i) => (
                  <div key={i} onClick={e => { e.stopPropagation(); setSlide(i); }} style={{ width: 28, height: 28, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
                    <div style={{ width: 8, height: 8, borderRadius: '50%', background: i === slide ? 'var(--o)' : 'rgba(255,255,255,.35)', transition: 'background .2s' }} />
                  </div>
                ))}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 12, marginTop: 18 }} className="hero-trust-grid">
              {[[ICONS.star(18), `${store.google_rating || '5.0'}/5`, 'Google'], [ICONS.bolt(18), 'Same Day', 'Pickup'], [ICONS.check(18), 'Free Proof', 'Included'], ['🍁', 'Proudly', 'Canadian']].map(([ico, v, l]) => (
                <div key={l} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, background: 'var(--sf)', border: '1px solid var(--bd)', borderRadius: 10, padding: '14px 8px', textAlign: 'center' }}>
                  <span style={{ color: 'var(--o)', display: 'flex', fontSize: typeof ico === 'string' ? 18 : undefined, lineHeight: 1 }}>{ico}</span>
                  <div style={{ fontSize: 13, fontWeight: 700 }}>{v}</div>
                  <div style={{ fontSize: 10, color: 'var(--mu)' }}>{l}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* CATEGORIES */}
      <section style={{ padding: '56px 0' }}>
        <div className="W">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 28 }}>
            <h2 className="D" style={{ fontSize: 'clamp(26px,3.5vw,42px)' }}>Shop By Category</h2>
            <button className="btn btn-ghost" style={{ fontSize: 12 }} onClick={() => navigate('/products')}>View All →</button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 14 }} className="cat-grid">
            {cats.filter(c => !c.hidden && prods.some(p => p.cat === c.id && !p.disabled)).slice(0, 12).map(c => (
              <div key={c.id} onClick={() => navigate(`/products/${c.id}`)}
                style={{ background: 'var(--sf)', border: '1px solid var(--bd)', borderRadius: 'var(--rl)', overflow: 'hidden', display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 0, transition: 'all .2s', cursor: 'pointer' }}
                onMouseEnter={e => { e.currentTarget.style.borderColor = 'var(--o)'; e.currentTarget.style.transform = 'translateY(-3px)'; }}
                onMouseLeave={e => { e.currentTarget.style.borderColor = 'var(--bd)'; e.currentTarget.style.transform = ''; }}
              >
                {c.img
                  ? <img src={imgUrl(c.img, 500)} alt={c.l} width="500" height="180" decoding="async" style={{ width: '100%', height: 180, objectFit: 'cover', display: 'block' }} loading="lazy" />
                  : <div style={{ width: '100%', height: 180, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 52, background: 'var(--s2)' }}>{c.i}</div>}
                <span style={{ fontSize: 13, fontWeight: 700, lineHeight: 1.3, padding: '13px 10px' }}>{c.l}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* POPULAR PRODUCTS */}
      <section style={{ background: 'var(--dk)', padding: '56px 0' }}>
        <div className="W">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 28 }}>
            <div>
              <div className="badge-orange" style={{ marginBottom: 10 }}>Top Sellers</div>
              <h2 className="D" style={{ fontSize: 'clamp(26px,3.5vw,42px)' }}>Most Popular Products</h2>
            </div>
            <button className="btn btn-ghost" style={{ fontSize: 12 }} onClick={() => navigate('/products')}>All Products →</button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 14 }} className="prod-grid-4">
            {displayProds.map(p => <ProductCard key={p.id} prod={p} onOpen={() => showProduct(p.id)} />)}
          </div>
        </div>
      </section>

      {/* FEATURES */}
      <section style={{ padding: '68px 0' }}>
        <div className="W">
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 13 }} className="feat-grid">
            {[
              { ico: ICONS.bolt(20), t: 'Same-Day Pickup', d: 'Order by 12 PM (noon), pick up by 6 PM at our Mississauga location.' },
              { ico: ICONS.shield(20), t: 'Quality Guaranteed', d: 'Not satisfied? We reprint at no charge. Every order checked before delivery.' },
              { ico: ICONS.palette(20), t: 'Free Design Proof', d: "See your print before it goes to press. Revisions until you're 100% happy." },
              { ico: ICONS.truck(20), t: 'Canada-Wide Shipping', d: 'Canada Post or courier across Canada at flat rates, or free pickup in Mississauga.' },
            ].map(f => (
              <div key={f.t} style={{ background: 'var(--sf)', border: '1px solid var(--bd)', borderRadius: 'var(--rl)', padding: '24px 20px' }}>
                <div style={{ width: 40, height: 40, background: 'rgba(249,115,22,.1)', border: '1px solid rgba(249,115,22,.18)', borderRadius: 9, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--o)', marginBottom: 13 }}>{f.ico}</div>
                <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 5 }}>{f.t}</div>
                <div style={{ fontSize: 12, color: 'var(--mu)', lineHeight: 1.65 }}>{f.d}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* TESTIMONIALS */}
      <section style={{ background: 'linear-gradient(135deg,rgba(249,115,22,.13),rgba(249,115,22,.04))', borderTop: '1px solid rgba(249,115,22,.16)', borderBottom: '1px solid rgba(249,115,22,.16)', padding: '58px 0' }}>
        <div className="W">
          {store.google_review_url && (
            <a href={store.google_review_url} target="_blank" rel="noreferrer" style={{ display: 'inline-flex', alignItems: 'center', gap: 8, marginBottom: 22, padding: '8px 14px', background: 'var(--sf)', border: '1px solid var(--bd)', borderRadius: 30, textDecoration: 'none', color: 'var(--tx)', fontSize: 12 }}>
              <span style={{ color: 'var(--o)' }}>★★★★★</span>
              <strong>{store.google_rating || '5.0'}</strong>
              <span style={{ color: 'var(--mu)' }}>{store.google_review_count ? `(${store.google_review_count} reviews)` : ''} on Google</span>
            </a>
          )}
          <div style={{ display: 'flex', alignItems: 'center', gap: 32, justifyContent: 'space-between' }} className="testi-row">
            <div style={{ flex: 1 }}>
              <div style={{ color: 'var(--o)', fontSize: 14, marginBottom: 10 }}>★★★★★</div>
              <p style={{ fontSize: 14, color: 'var(--mu)', lineHeight: 1.75, marginBottom: 16, fontStyle: 'italic' }}>"{TESTIMONIALS[tIdx].t}"</p>
              <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
                <div style={{ width: 36, height: 36, borderRadius: '50%', background: 'var(--o)', color: '#000', fontWeight: 800, fontSize: 14, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>{TESTIMONIALS[tIdx].i}</div>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 13 }}>{TESTIMONIALS[tIdx].a}</div>
                  <div style={{ fontSize: 11, color: 'var(--mu)' }}>{TESTIMONIALS[tIdx].co}</div>
                </div>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
              {TESTIMONIALS.map((_, i) => (
                <button key={i} onClick={() => setTIdx(i)} style={{ width: 36, height: 36, borderRadius: '50%', border: '1px solid var(--bd)', background: i === tIdx ? 'var(--o)' : 'var(--s2)', color: i === tIdx ? '#000' : 'var(--mu)', fontSize: 11, fontWeight: 700, cursor: 'pointer', transition: 'all .2s' }}>{i + 1}</button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* SAME-DAY PRINTING — links to the local service pages */}
      <section style={{ padding: '8px 0 52px' }}>
        <div className="W" style={{ textAlign: 'center' }}>
          <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '.1em', textTransform: 'uppercase', color: 'var(--o)', marginBottom: 10 }}>Need It Today?</div>
          <h2 className="D" style={{ fontSize: 'clamp(26px,3.6vw,40px)', marginBottom: 10 }}>Same-Day Printing in Mississauga</h2>
          <p style={{ fontSize: 14, color: 'var(--mu)', maxWidth: 560, margin: '0 auto 22px', lineHeight: 1.7 }}>Order by 12 PM, pick up by 6 PM, 50 to 1,000 pieces, free digital proof before anything prints.</p>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
            {[['Same-Day Business Cards','/same-day-business-cards-mississauga'],['Same-Day Flyers','/same-day-flyers-mississauga'],['Same-Day Postcards','/same-day-postcards-mississauga'],['Same-Day Door Hangers','/same-day-door-hangers-mississauga']].map(([l, h]) => (
              <a key={h} href={h} onClick={e => { if (!e.metaKey && !e.ctrlKey) { e.preventDefault(); navigate(h); window.scrollTo(0, 0); } }} className="btn btn-ghost" style={{ textDecoration: 'none', fontSize: 13 }}>{l}</a>
            ))}
          </div>
        </div>
      </section>

      {/* CTA BANNER */}
      <section style={{ padding: '68px 0' }}>
        <div className="W" style={{ textAlign: 'center' }}>
          <h2 className="D" style={{ fontSize: 'clamp(32px,5vw,60px)', marginBottom: 14 }}>Ready To Print?</h2>
          <p style={{ fontSize: 15, color: 'var(--mu)', marginBottom: 28, maxWidth: 480, margin: '0 auto 28px' }}>Fast turnaround, free proof, quality guaranteed. Let's build something great together.</p>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
            <button className="btn btn-primary" onClick={() => navigate('/products')}>Shop All Products →</button>
            <button className="btn btn-ghost" onClick={() => navigate('/quote')}>Get a Free Quote</button>
          </div>
        </div>
      </section>

      <style>{`
        @media(max-width:768px) {
          .hero-slide-box, .hero-slide-img { height:340px !important; min-height:340px !important; }
          .hero-slide-caption { padding:50px 22px 20px !important; }
          .hero-slide-fallback { padding:28px !important; }
          .hero-slide-fallback-icon svg { width:64px !important; height:64px !important; }
        }
        @media(max-width:480px) {
          .hero-slide-box, .hero-slide-img { height:260px !important; min-height:260px !important; }
          .hero-slide-caption { padding:36px 16px 16px !important; }
          .hero-slide-fallback { padding:20px !important; }
          .hero-slide-fallback-icon svg { width:52px !important; height:52px !important; }
        }
        @media(max-width:640px) { .hero-trust-grid { grid-template-columns:repeat(2,1fr) !important; } }
        @media(max-width:1060px) { .cat-grid { grid-template-columns:repeat(4,1fr) !important; } }
        @media(max-width:640px) { .cat-grid { grid-template-columns:repeat(3,1fr) !important; } }
        @media(max-width:1060px) { .prod-grid-4,.feat-grid { grid-template-columns:repeat(2,1fr) !important; } }
        @media(max-width:480px) { .prod-grid-4,.feat-grid { grid-template-columns:1fr !important; } }
        @media(max-width:640px) { .testi-row { flex-direction:column !important; } }
      `}</style>
    </div>
  );
}
