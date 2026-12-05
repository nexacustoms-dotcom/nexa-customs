import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { priceRange } from '../lib/productPricing';
import { useApp } from '../context/AppContext';
import { getLocationPageMeta } from '../pages/LocationServicePage';

const DOMAIN = 'https://nexacustoms.ca';
const BASE   = 'Nexa Customs — GTA Print Shop · Mississauga';

const TITLES = {
  '/':               'Nexa Customs — Print Shop · Signs · Wraps · Mississauga',
  '/products':       'All Print Products — Nexa Customs · GTA Print Shop',
  '/blog':           'Blog — Nexa Customs GTA Print Shop',
  '/quote':          'Get a Free Print Quote — Nexa Customs GTA',
  '/contact':        'Contact Nexa Customs — (437) 997-9921 · Mississauga GTA',
  '/about':          'About Nexa Customs Inc. — GTA Print Shop in Mississauga',
  '/faq':            'FAQ — Nexa Customs Print Shop GTA',
  '/shipping':       'Shipping Policy — Canada-Wide Shipping — Nexa Customs',
  '/returns':        'Return Policy — Nexa Customs',
  '/terms':          'Terms & Conditions — Nexa Customs',
  '/turnaround':     'Turnaround Times — Rush & Same-Day Printing — Nexa Customs',
  '/cart':           'Your Cart — Nexa Customs',
  '/checkout':       'Checkout — Nexa Customs',
  '/order-confirmed':'Order Confirmed! — Nexa Customs',
  '/order-status':   'Track Your Order — Nexa Customs',
  '/privacy':        'Privacy Policy — Nexa Customs',
};

// All descriptions trimmed to 120–158 chars (sweet spot for Google & Bing)
const DESCRIPTIONS = {
  '/':          "GTA's trusted print shop near you in Mississauga. Business cards, banners, wraps & stickers. Same-day pickup, ships across Canada. (437) 997-9921.",
  '/products':  'Browse 80+ print products near you — business cards, banners, vehicle wraps, stickers & signs. Serving Toronto, Mississauga, Brampton, GTA & Ontario.',
  '/blog':      'Practical guides on print materials, sign rules and getting the most out of your order, from the GTA print shop that prints it. Nexa Customs, Mississauga.',
  '/quote':     'Get a free custom print quote from Nexa Customs. Serving Toronto, Mississauga, Brampton, Oakville GTA. Ships Canada-wide. Reply within 1 business day.',
  '/contact':   'Contact Nexa Customs at (437) 997-9921. Located in Mississauga, GTA. Free pickup or Canada-wide shipping. Mon–Fri 10AM–8PM, closed weekends.',
  '/about':     "Nexa Customs Inc. — GTA print shop serving Toronto, Mississauga, Brampton & Oakville. Business cards, signs, vehicle wraps & more. Quality guaranteed.",
  '/faq':       'FAQ for Nexa Customs print shop. File formats, turnaround times, GTA pickup, Canada shipping, free proofs and order tracking explained.',
  '/shipping':  'Free pickup in Mississauga. Canada-wide shipping via Canada Post or courier at flat rates. Fast, reliable, trackable.',
  '/returns':   'Nexa Customs quality guarantee — not satisfied, we reprint at no charge. Learn about our return and reprint policy for custom print orders.',
  '/terms':     'Terms & Conditions for Nexa Customs Inc. Custom print orders, artwork, payment terms, turnaround times, liability and cancellation policy.',
  '/privacy':   'Privacy Policy for Nexa Customs Inc. How we collect, use and protect your personal information. PIPEDA compliant. Contact info@nexacustoms.ca.',
  '/turnaround':'Nexa Customs turnaround times: standard 5–7 days, rush 2–3 days, express same/next day. Pickup in Mississauga or ships Canada-wide.',
  '/order-status':'Track your Nexa Customs print order. Enter your order number to see live status — received, in production, ready for pickup or shipped.',
};

const CAT_TITLES = {
  'business-cards':   'Same-Day Business Cards Mississauga & GTA — Nexa Customs',
  'signs-banners':    'Vinyl Banners & Signs GTA — Nexa Customs',
  'vehicle-graphics': 'Vehicle Wraps GTA — Toronto & Mississauga — Nexa Customs',
  'labels-stickers':  'Custom Labels & Stickers GTA — Nexa Customs',
  'flyers-postcards': 'Same-Day Flyers & Postcards Printing GTA — Nexa Customs',
  'marketing':        'Marketing Print Materials GTA — Nexa Customs',
  'stationery':       'Business Stationery Printing GTA — Nexa Customs',
  'restaurant':       'Restaurant Printing GTA — Menus & Table Tents',
  'foam-boards':      'Foam Board Signs & Displays GTA — Nexa Customs',
  'real-estate':      'Real Estate Signs GTA — Nexa Customs',
  'calendars':        'Custom Calendar Printing GTA — Nexa Customs',
  'posters-canvas':   'Poster & Canvas Printing GTA — Large Format — Nexa Customs',
};

// All 12 categories — all within 120–158 chars
const CAT_DESCS = {
  'business-cards':   'Same-day business cards in Mississauga & GTA — 50 to 1,000 cards, pickup at our shop. 14pt, 16pt, soft-touch, spot UV & more. Free proof.',
  'signs-banners':    'Custom vinyl banners & signs near you — GTA sign company for indoor/outdoor signage, retractable stands, custom sizes. Rush available, ships Canada-wide.',
  'vehicle-graphics': 'Vehicle & car wraps near you in Toronto, Mississauga, Brampton & Vaughan. Full/partial wraps, van wraps, window decals, truck lettering. Free quote.',
  'labels-stickers':  'Custom labels & stickers near you in GTA. Die-cut, roll labels, BOPP waterproof, clear & holographic. Serving Toronto, Mississauga, Markham.',
  'flyers-postcards': 'Same-day flyer & postcard printing in the GTA, 50 to 1,000 pieces. 1,000 flyers from $99. Single & double-sided, gloss or matte. Rush available.',
  'marketing':        'Marketing materials printing in GTA. Brochures, door hangers, rack cards, table tents. Serving Toronto, Mississauga, Brampton.',
  'stationery':       'Business stationery printing in GTA. Letterhead, envelopes, notepads & NCR forms. Professional quality, fast turnaround, ships Canada-wide.',
  'restaurant':       'Restaurant printing in GTA. Menus, table tents, placemats, coasters & more. Waterproof options available. Rush printing available.',
  'foam-boards':      'Foam board signs & display printing in GTA. Lightweight, rigid, full colour. Indoor signage, trade shows, events. Mississauga pickup.',
  'real-estate':      'Real estate signs & printing in GTA. Yard signs, riders, feature sheets, open house signs. Serving Toronto & GTA realtors.',
  'calendars':        'Custom calendar printing in GTA. Wall calendars, desk calendars, magnetic & pocket calendars. Branded with your logo & photos.',
  'posters-canvas':   'Poster & canvas printing in GTA. Large format, photo prints, art reproductions, canvas wraps. Ships Canada-wide. Rush available.',
};

// Keep descriptions at or under 160 characters (what Bing and Google show in full).
// Cut at the end of a sentence when possible, otherwise at a whole word, never in the middle of a word.
function clampDesc(d) {
  const t = String(d || '').replace(/\s+/g, ' ').trim();
  if (t.length <= 160) return t;
  const head = t.slice(0, 160);
  const stop = Math.max(head.lastIndexOf('. '), head.lastIndexOf('! '), head.lastIndexOf('? '));
  if (stop >= 90) return head.slice(0, stop + 1);
  const cut = t.slice(0, 157);
  const sp = cut.lastIndexOf(' ');
  return cut.slice(0, sp > 100 ? sp : 157).replace(/[,;:\u2014-]+$/, '') + '...';
}

// Product description for Google: whole sentences from the product text, then the shop's selling points.
function productDescription(p) {
  const base = String(p.desc || '').replace(/<[^>]*>/g, ' ').replace(/[*_`#>]+/g, ' ').replace(/\s+/g, ' ').trim();
  const tail = ' Free proof, same-day pickup in Mississauga or ships Canada-wide.';
  if (!base) return `${p.name} \u2014 custom printing in Mississauga & the GTA. Free proof, same-day pickup or ships Canada-wide. Call (437) 997-9921.`;
  if ((base + tail).length <= 160) return base + tail;
  const room = 160 - tail.length;
  let out = '';
  for (const s of (base.match(/[^.!?]+[.!?]+(\s|$)/g) || [])) { if ((out + s).trim().length <= room) out += s; else break; }
  if (!out.trim()) {
    const cut = base.slice(0, room - 1);
    // prefer ending at a natural break (dash, comma, semicolon) over stopping mid-phrase
    const brk = Math.max(cut.lastIndexOf(' \u2014 '), cut.lastIndexOf(' - '), cut.lastIndexOf(', '), cut.lastIndexOf('; '));
    const end = brk >= 40 ? brk : (cut.lastIndexOf(' ') > 40 ? cut.lastIndexOf(' ') : room - 1);
    out = cut.slice(0, end).replace(/[,;:\u2014-]+$/, '').trim() + '.';
  }
  return out.trim() + tail;
}

// Structured data (JSON-LD) for search engines and AI answer engines.
// Written into the page by usePageSEO below; the pre-rendered HTML therefore contains it.
const abs = u => (/^https?:\/\//.test(u) ? u : u ? DOMAIN + (u.startsWith('/') ? u : '/' + u) : '');
function crumbs(list) {
  return { '@context': 'https://schema.org', '@type': 'BreadcrumbList',
    itemListElement: list.map(([name, url], i) => ({ '@type': 'ListItem', position: i + 1, name, item: abs(url) })) };
}
function productLd(p, canonical, desc) {
  const { low, high } = priceRange(p);          // the price the product page shows (default options), up to the largest quantity
  if (!(low > 0) || !p.name) return null;          // never publish a product without a real price
  const imgs = (p.imgs || []).filter(Boolean).slice(0, 4).map(abs);
  return { '@context': 'https://schema.org', '@type': 'Product', '@id': canonical + '#product',
    name: p.name, description: String(p.desc || desc || '').slice(0, 500), sku: p.id, url: canonical,
    ...(imgs.length ? { image: imgs } : {}),
    brand: { '@type': 'Brand', name: 'Nexa Customs' },
    offers: { '@type': 'AggregateOffer', priceCurrency: 'CAD', lowPrice: low.toFixed(2), highPrice: high.toFixed(2),
      offerCount: Math.max((p.pricing || []).length, 1), availability: 'https://schema.org/InStock', url: canonical, seller: { '@id': DOMAIN } } };
}
function setLd(blocks) {
  document.querySelectorAll('script[data-seo-ld]').forEach(n => n.remove());
  const list = blocks.filter(Boolean);
  if (!list.length) return;
  const el = document.createElement('script');
  el.type = 'application/ld+json'; el.setAttribute('data-seo-ld', '1');
  el.textContent = JSON.stringify(list);
  document.head.appendChild(el);
}

// Ensures a <meta> or <link> tag exists, creates it if missing
function ensureTag(selector, tag, attrs) {
  let el = document.querySelector(selector);
  if (!el) {
    el = document.createElement(tag);
    Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
    document.head.appendChild(el);
  }
  return el;
}

// The title/description a product page gets when you have not written your own in Admin → SEO.
function productDefaults(p) {
  const long = `${p.name} \u2014 Nexa Customs \u2014 GTA Print Shop`;
  const title = long.length > 60 ? `${p.name} \u2014 Nexa Customs` : long;   // keep titles under ~60 characters
  // Never fall back to the homepage description (duplicate meta descriptions).
  return { title, description: productDescription(p) };
}

// Used by Admin → SEO to show what each page uses today.
export const SEO_STATIC_PAGES = [['/', 'Homepage'], ['/products', 'All products'], ['/blog', 'Blog'], ['/quote', 'Get a quote'], ['/contact', 'Contact'], ['/about', 'About'], ['/faq', 'FAQ'], ['/shipping', 'Shipping policy'], ['/returns', 'Returns policy'], ['/terms', 'Terms'], ['/privacy', 'Privacy policy'], ['/turnaround', 'Turnaround times']];
export function defaultSeo(kind, key, prod) {
  if (kind === 'pages') return { title: TITLES[key] || BASE, description: DESCRIPTIONS[key] || DESCRIPTIONS['/'] };
  if (kind === 'categories') return { title: CAT_TITLES[key] || `${String(key).replace(/-/g, ' ').replace(/\b\w/g, l => l.toUpperCase())} \u2014 Nexa Customs GTA`, description: CAT_DESCS[key] || DESCRIPTIONS['/products'] };
  return prod ? productDefaults(prod) : { title: '', description: '' };
}

export function usePageSEO() {
  const location = useLocation();
  const { curProd, pages, cats, seo, prods } = useApp();

  useEffect(() => {
    const rawPath = location.pathname;
    // Normalize away a trailing slash (e.g. '/products/' -> '/products') so a
    // stray slash never causes a real page to fall through to the "unmatched
    // route" noindex safety net below. '/' itself is left alone.
    const path = rawPath.length > 1 && rawPath.endsWith('/') ? rawPath.slice(0, -1) : rawPath;
    let title  = BASE;
    let desc   = DESCRIPTIONS['/'];
    let canonical = DOMAIN + path;
    let matched = false; // becomes true only for a real, recognized route

    const locPage = getLocationPageMeta(path.slice(1));
    if (locPage) {
      title = locPage.metaTitle;
      desc = locPage.metaDesc;
      matched = true;
    } else if (TITLES[path]) {
      title = TITLES[path];
      desc  = DESCRIPTIONS[path] || desc;
      matched = true;
    } else if (path.startsWith('/products/') && curProd) {
      const pd = productDefaults(curProd);
      title = pd.title; desc = pd.description;
      matched = true;
    } else if (path.startsWith('/products/')) {
      const catSlug = path.split('/')[2];
      const isRealCat = !!CAT_TITLES[catSlug] || (cats || []).some(c => c.id === catSlug);
      if (isRealCat) {
        title = CAT_TITLES[catSlug] || `${catSlug.replace(/-/g,' ').replace(/\b\w/g,l=>l.toUpperCase())} — Nexa Customs GTA`;
        desc  = CAT_DESCS[catSlug] || DESCRIPTIONS['/products'];
        matched = true;
      }
    } else if (path.startsWith('/blog/') || path.startsWith('/p/')) {
      const pageSlug = path.split('/')[2];
      const page = (pages || []).find(pg => pg.slug === pageSlug);
      if (page) {
        title = `${page.title} — Nexa Customs`;
        // Never fall back to the homepage description here — that's exactly
        // the duplicate-meta-description bug already fixed for products.
        if (page.metaDesc) {
          desc = page.metaDesc;
        } else {
          const plain = (page.content || '').replace(/^##.*$/gm, '').replace(/^>>>\s*/gm, '').replace(/[\[\]!()]/g, '').replace(/\s+/g, ' ').trim();
          desc = plain.length > 158 ? plain.slice(0, 155) + '...' : (plain || `${page.title} — a guide from Nexa Customs, GTA print shop.`);
        }
        matched = true;
      }
    }

    // Titles and descriptions you wrote in Admin → SEO win over the built-in ones
    if (matched && seo && !locPage) {
      const ov = TITLES[path] ? seo.pages?.[path]
        : (path.startsWith('/products/') && curProd) ? seo.products?.[curProd.id]
        : path.startsWith('/products/') ? seo.categories?.[path.split('/')[2]] : null;
      if (ov?.title?.trim()) title = ov.title.trim();
      if (ov?.description?.trim()) desc = ov.description.trim();
    }

    // Never index transactional / private / disabled-product pages — or a
    // path that didn't match any real route (soft-404: Vercel's SPA rewrite
    // returns 200 for any unknown URL, so this is the only way to keep
    // genuinely broken/fake URLs out of the index).
    const noIndexPaths = ['/cart', '/checkout', '/order-confirmed', '/order-status', '/proof', '/admin'];
    const isDisabledProduct = path.startsWith('/products/') && curProd?.disabled;
    const dataStillLoading = (cats || []).length === 0 && (pages || []).length === 0;
    const shouldIndex = !noIndexPaths.some(p => path.startsWith(p)) && !isDisabledProduct && (matched || dataStillLoading);

    document.title = title;

    // Canonical — always points to nexacustoms.ca (never vercel URL)
    const canonEl = ensureTag('link[rel="canonical"]', 'link', { rel: 'canonical' });
    canonEl.setAttribute('href', canonical);

    // Robots
    const robotsEl = ensureTag('meta[name="robots"]', 'meta', { name: 'robots' });
    robotsEl.setAttribute('content', shouldIndex ? 'index, follow' : 'noindex, nofollow');

    // "Browse 80+ products" must match what customers can actually see
    if (path === '/products' && /\b80\+/.test(desc)) {
      const shown = (prods || []).filter(x => !x.disabled && priceRange(x).low > 0).length;
      desc = desc.replace(/\b80\+/, `${Math.max(10, Math.floor(shown / 10) * 10)}+`);
    }
    desc = clampDesc(desc);

    // Structured data for this page (only for real, indexable pages)
    const ld = [];
    if (shouldIndex && matched) {
      const parts = path.split('/').filter(Boolean);
      if (locPage) {
        ld.push(crumbs([['Home', '/'], [locPage.h1 || title.split(' \u2014 ')[0], path]]));
        if (Array.isArray(locPage.faqs) && locPage.faqs.length) {
          ld.push({ '@context': 'https://schema.org', '@type': 'FAQPage',
            mainEntity: locPage.faqs.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) });
        }
      } else if (parts[0] === 'products' && parts.length === 3 && curProd && curProd.id === parts[2] && !curProd.disabled) {
        const cat = (cats || []).find(c => c.id === curProd.cat);
        ld.push(crumbs([['Home', '/'], ['Products', '/products'], [cat?.l || 'Category', '/products/' + curProd.cat], [curProd.name, path]]));
        ld.push(productLd(curProd, canonical, desc));
      } else if (parts[0] === 'products' && parts.length === 2) {
        const cat = (cats || []).find(c => c.id === parts[1]);
        ld.push(crumbs([['Home', '/'], ['Products', '/products'], [cat?.l || title.split(' \u2014 ')[0], path]]));
      } else if ((parts[0] === 'blog' || parts[0] === 'p') && parts.length === 2) {
        const page = (pages || []).find(pg => pg.slug === parts[1]);
        if (page) {
          const ts = /^cp-(\d{13})$/.exec(page.id || '');
          const when = ts ? new Date(Number(ts[1])).toISOString() : null;
          ld.push(crumbs([['Home', '/'], ['Blog', '/blog'], [page.title, path]]));
          ld.push({ '@context': 'https://schema.org', '@type': 'BlogPosting', '@id': canonical + '#article',
            headline: String(page.title).slice(0, 110), description: desc, mainEntityOfPage: canonical,
            ...(when ? { datePublished: when, dateModified: when } : {}),
            image: [DOMAIN + '/og-image.jpg'],
            author: { '@type': 'Organization', name: 'Nexa Customs Inc.', url: DOMAIN },
            publisher: { '@type': 'Organization', name: 'Nexa Customs Inc.', url: DOMAIN, logo: { '@type': 'ImageObject', url: DOMAIN + '/logo.png' } } });
        }
      } else if (path !== '/' && TITLES[path]) {
        ld.push(crumbs([['Home', '/'], [title.split(' \u2014 ')[0], path]]));
      }
    }
    setLd(ld);

    // Meta + OG + Twitter
    const set = (sel, tag, initAttrs, attr, val) => {
      ensureTag(sel, tag, initAttrs).setAttribute(attr, val);
    };
    set('meta[name="description"]',        'meta', { name:'description' },         'content', desc);
    const ogType = path === '/' ? 'business.business'
      : (curProd && path.split('/').length === 4 && path.startsWith('/products/') && curProd.id === path.split('/')[3]) ? 'product'
      : (path.startsWith('/blog/') || path.startsWith('/p/')) ? 'article' : 'website';
    set('meta[property="og:type"]',        'meta', { property:'og:type' },         'content', ogType);
    set('meta[property="og:title"]',       'meta', { property:'og:title' },        'content', title);
    set('meta[property="og:description"]', 'meta', { property:'og:description' },  'content', desc);
    set('meta[property="og:url"]',         'meta', { property:'og:url' },          'content', canonical);
    set('meta[name="twitter:title"]',      'meta', { name:'twitter:title' },       'content', title);
    set('meta[name="twitter:description"]','meta', { name:'twitter:description' }, 'content', desc);

  }, [location.pathname, curProd?.id, curProd?.disabled, curProd?.pricing, pages, seo, cats, prods?.length]);
}
