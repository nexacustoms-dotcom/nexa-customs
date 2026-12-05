// scripts/prerender.mjs
//
// Runs after `vite build`. Spins up the built site locally, visits every
// public route in a real (headless) browser, waits for content to paint,
// and writes the resulting HTML to dist/<route>/index.html.
//
// Why: this site is a pure client-rendered SPA (dist/index.html is an empty
// shell — <div id="root"></div> plus script tags). Search engine crawlers
// that don't fully execute + wait on JS (or time out waiting on the
// Supabase fetch) see an empty page, which is the most likely cause of the
// "Crawled - currently not indexed" status on real pages like /about,
// /products, and /products/stationery/notepads in Search Console.
//
// After this script runs, each of those routes has a real static HTML file
// on disk. vercel.json has an explicit rewrite for every one of these routes
// pointing straight at its own index.html (see the "rewrites" array there) —
// this is deterministic and doesn't depend on Vercel's automatic clean-URL
// file resolution, which caused a live 404 in production for some nested
// product pages (e.g. /products/signs-banners/vinyl-banners) when it was
// tried via `cleanUrls: true` instead. Real visitors still get the same
// file and then React quietly takes over the page exactly as it does today
// (main.jsx uses createRoot().render(), not hydrateRoot(), so there's no
// hydration mismatch risk — React just re-renders over the prerendered
// markup).
//
// IMPORTANT: this uses puppeteer-core + @sparticuz/chromium, NOT plain
// puppeteer. Plain puppeteer's downloaded Chrome binary crashes on Vercel's
// build image with "libnss3.so: cannot open shared object file" — Vercel's
// build container is missing several system libraries Chrome needs, and
// there's no way to apt-get install them during a Vercel build.
// @sparticuz/chromium ships a self-contained, statically-linked Chromium
// build made specifically for restricted/serverless environments like this
// one, so it works without any missing-library issues.
//
// IMPORTANT: adding a new product, category, location page, or blog post
// means vercel.json's rewrites list needs a matching new entry, or that
// route will 404 in production even though it prerenders fine locally.
// This script's checkVercelJsonSync() warns (but doesn't fail the build)
// when it detects that drift.
//
// Blog post slugs are fetched live from Supabase (same source the site
// itself reads from) so newly published posts get prerendered automatically
// on every build. If that fetch fails (no env vars, no network), it falls
// back to the known slugs from scripts/seed-blog-posts.mjs so the build
// never breaks.

import { readFileSync, readdirSync, existsSync, mkdirSync, writeFileSync, unlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { preview } from 'vite';
import puppeteer from 'puppeteer-core';
import chromium from '@sparticuz/chromium';
import { fetchProductOverrides, mergeProducts, isDraft } from './lib/live-data.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const DIST = join(ROOT, 'dist');
const PORT = 4173;
const BASE_URL = `http://localhost:${PORT}`;
const require = createRequire(import.meta.url);

// ── 1. Load categories + products straight from the same file the app uses ──
function loadProductData() {
  let src = readFileSync(join(ROOT, 'src/data/products.js'), 'utf8');
  src = src.replace(/export const/g, 'const').replace(/export function/g, 'function') + ';module.exports = { DEFAULT_CATS, DEFAULT_PRODS };';
  const tmp = join(ROOT, '.prerender-products.cjs');
  writeFileSync(tmp, src);
  const mod = require(tmp);
  unlinkSync(tmp);
  return mod;
}

// ── 2. Location service page slugs ───────────────────────────────────────
function loadLocationSlugs() {
  const src = readFileSync(join(ROOT, 'src/pages/LocationServicePage.jsx'), 'utf8');
  const matches = [...src.matchAll(/^\s{2}'([a-z0-9-]+)':/gm)];
  return matches.map(m => m[1]);
}

// ── 3. Blog slugs — try Supabase first, fall back to the seed script ────
async function loadBlogSlugs() {
  const { url, key } = supaConfig();
  if (url && key) {
    try {
      const res = await fetch(`${url}/rest/v1/site_config?id=eq.custom_pages&select=data`, {
        headers: { apikey: key, Authorization: `Bearer ${key}` },
      });
      const rows = await res.json();
      const data = rows?.[0]?.data;
      const pages = typeof data === 'string' ? JSON.parse(data) : data;
      if (Array.isArray(pages) && pages.length) {
        console.log(`[prerender] loaded ${pages.length} blog slugs from Supabase`);
        return pages.map(p => p.slug).filter(Boolean);
      }
    } catch (e) {
      console.warn('[prerender] Supabase blog fetch failed, falling back to seed list:', e.message);
    }
  } else {
    console.warn('[prerender] VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY not set, using seed list for blog slugs');
  }
  const seedFiles = readdirSync(join(ROOT, 'scripts')).filter(f => /^seed-blog-posts.*\.mjs$/.test(f));
  return seedFiles.flatMap(f => [...readFileSync(join(ROOT, 'scripts', f), 'utf8').matchAll(/slug:\s*'([a-z0-9-]+)'/g)].map(m => m[1]));
}

// Supabase address + public (anon) key: from the build environment on Vercel, otherwise the same
// public values scripts/generate-sitemap.mjs already uses (so `npm run sync:vercel` works on your PC).
function supaConfig() {
  let url = process.env.VITE_SUPA_URL || process.env.VITE_SUPABASE_URL;
  let key = process.env.VITE_SUPA_KEY || process.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !key) {
    try {
      const t = readFileSync(join(ROOT, 'scripts/generate-sitemap.mjs'), 'utf8');
      url = url || t.match(/const SUPA_URL\s*=\s*"([^"]+)"/)?.[1];
      key = key || t.match(/const SUPA_KEY\s*=\s*"([^"]+)"/)?.[1];
    } catch {}
  }
  return { url, key };
}

// Routes of products that are hidden in Admin. They still get a (noindex) page so old links and
// Google's recrawl see "no longer available" instead of a broken page or a live product.
const disabledRoutes = new Set();

// Products as the website really shows them: built-in list + everything saved in Admin
// (hidden flags, prices, and products you created). Returns { routes, hidden }.
async function loadProductRoutes(DEFAULT_PRODS) {
  let overrides = null;
  try { overrides = await fetchProductOverrides(); }
  catch (e) { console.warn('[prerender] could not load live products from Supabase:', e.message); }

  // Which product pages already have an explicit rewrite in vercel.json (i.e. were live before)
  let rewriteSources = new Set();
  try {
    rewriteSources = new Set((JSON.parse(readFileSync(join(ROOT, 'vercel.json'), 'utf8')).rewrites || []).map(r => r.source));
  } catch {}

  const merged = overrides ? mergeProducts(DEFAULT_PRODS, overrides) : DEFAULT_PRODS.map(p => ({ ...p, disabled: !!p.disabled }));
  const routes = [];
  for (const p of merged) {
    if (!p.cat || isDraft(p) && p._adminCreated) continue;       // unfinished product made in Admin
    const route = `/products/${p.cat}/${p.id}`;
    if (!p.disabled) { routes.push(route); continue; }
    // hidden: keep a noindex "unavailable" page only where a live page existed before
    if (rewriteSources.has(route)) { routes.push(route); disabledRoutes.add(route); }
  }
  const created = merged.filter(p => p._adminCreated && !p.disabled && !isDraft(p));
  if (created.length) console.log(`[prerender] ${created.length} product(s) created in Admin:\n` + created.map(p => `  /products/${p.cat}/${p.id}`).join('\n'));
  if (disabledRoutes.size) console.log(`[prerender] ${disabledRoutes.size} hidden product page(s) will be written as noindex:\n` + [...disabledRoutes].map(r => '  ' + r).join('\n'));
  return routes;
}

// ── 4. Build the full route list ─────────────────────────────────────────
async function buildRoutes() {
  const { DEFAULT_CATS, DEFAULT_PRODS } = loadProductData();
  const locationSlugs = loadLocationSlugs();
  const blogSlugs = await loadBlogSlugs();

  const routes = [
    '/', '/about', '/products', '/contact', '/quote', '/blog',
    '/faq', '/shipping', '/returns', '/terms', '/privacy', '/turnaround',
  ];
  for (const cat of DEFAULT_CATS) routes.push(`/products/${cat.id}`);
  routes.push(...await loadProductRoutes(DEFAULT_PRODS));
  for (const slug of locationSlugs) routes.push(`/${slug}`);
  for (const slug of blogSlugs) routes.push(`/blog/${slug}`);

  return [...new Set(routes)];
}

// ── 5. Keep vercel.json's explicit per-route rewrites in sync ───────────
// vercel.json lists every real route as its own explicit rewrite
// (source -> its prerendered index.html). This replaced an earlier
// cleanUrls-based approach that caused a live 404 on some nested product
// pages in production — explicit rewrites are deterministic and don't
// depend on Vercel's automatic clean-URL resolution heuristics.
// This check only WARNS (never fails the build) when the live route list
// has drifted from what's committed in vercel.json, so a new product,
// category, or blog post doesn't silently 404 in production the way
// vinyl-banners did — someone still has to regenerate vercel.json by hand.
function checkVercelJsonSync(routes) {
  try {
    const vercelJson = JSON.parse(readFileSync(join(ROOT, 'vercel.json'), 'utf8'));
    const rewriteSources = new Set(
      (vercelJson.rewrites || []).filter(r => r.destination?.endsWith('/index.html')).map(r => r.source)
    );
    const missing = routes.filter(r => r !== '/' && !rewriteSources.has(r));
    if (missing.length) {
      console.warn(
        `[prerender] WARNING: ${missing.length} route(s) are prerendered but NOT in vercel.json's rewrites — ` +
        `they will 404 in production until vercel.json is regenerated:\n` +
        missing.map(r => '  ' + r).join('\n')
      );
    }
  } catch (e) {
    console.warn('[prerender] could not check vercel.json sync:', e.message);
  }
}

// ── 5b. `node scripts/prerender.mjs --sync-vercel` ───────────────────────
// Adds a rewrite to vercel.json for every prerendered route that is missing one
// (new product, location page, blog post). Run it on your computer BEFORE pushing,
// because Vercel reads vercel.json before the build starts.
function syncVercelJson(routes) {
  const file = join(ROOT, 'vercel.json');
  const vj = JSON.parse(readFileSync(file, 'utf8'));
  vj.rewrites = vj.rewrites || [];
  const have = new Set(vj.rewrites.map(r => r.source));
  const add = routes.filter(r => r !== '/' && !have.has(r)).map(r => ({ source: r, destination: `${r}/index.html` }));
  if (!add.length) { console.log('[sync-vercel] vercel.json already has a rewrite for every route.'); return; }
  const catchAll = vj.rewrites.findIndex(r => r.source === '/(.*)');
  if (catchAll === -1) vj.rewrites.push(...add); else vj.rewrites.splice(catchAll, 0, ...add);
  writeFileSync(file, JSON.stringify(vj, null, 2) + '\n');
  console.log(`[sync-vercel] added ${add.length} rewrite(s) to vercel.json:\n` + add.map(a => '  ' + a.source).join('\n'));
}

function forceNoindex(html) {
  const tag = '<meta name="robots" content="noindex, nofollow">';
  return /<meta[^>]+name=["']robots["'][^>]*>/i.test(html)
    ? html.replace(/<meta[^>]+name=["']robots["'][^>]*>/i, tag)
    : html.replace('</head>', tag + '</head>');
}

// ── 6. Serve the build, prerender each route, write it to disk ──────────
async function main() {
  const routes = await buildRoutes();
  if (process.argv.includes('--sync-vercel')) { syncVercelJson(routes); return; }
  console.log(`[prerender] ${routes.length} routes to render`);
  checkVercelJsonSync(routes);

  const previewServer = await preview({
    root: ROOT,
    preview: { port: PORT, strictPort: true },
    logLevel: 'warn',
  });
  console.log(`[prerender] preview server listening on ${BASE_URL}`);

  let browser;
  let ok = 0, failed = [];
  try {
    browser = await puppeteer.launch({
      args: chromium.args,
      executablePath: await chromium.executablePath(),
      headless: chromium.headless,
    });

    for (const route of routes) {
      const page = await browser.newPage();
      try {
        await page.goto(BASE_URL + route, { waitUntil: 'networkidle0', timeout: 30000 });
        // Wait until the site says live Admin data (store details, prices, hidden products) has been applied
        await page.waitForSelector('html[data-nxt-ready]', { timeout: 15000 }).catch(() => {});
        await new Promise(r => setTimeout(r, 350));          // let React finish drawing with that data
        // Give the Supabase override fetch a moment even if networkidle0 fired early
        await page.waitForFunction(
          () => document.querySelector('h1, h2') && document.body.innerText.trim().length > 80,
          { timeout: 8000 }
        ).catch(() => {}); // best-effort — still write whatever rendered
        let html = await page.content();
        html = html.replace(' data-nxt-ready="1"', '');
        if (disabledRoutes.has(route)) html = forceNoindex(html);     // hidden product: never indexable

        const outDir = route === '/' ? DIST : join(DIST, route.slice(1));
        if (!existsSync(outDir)) mkdirSync(outDir, { recursive: true });
        writeFileSync(join(outDir, 'index.html'), html);
        ok++;
      } catch (e) {
        failed.push(`${route}: ${e.message}`);
      } finally {
        await page.close();
      }
    }
  } finally {
    if (browser) await browser.close();
    await previewServer.close();
  }

  console.log(`[prerender] done — ${ok}/${routes.length} routes written`);
  if (failed.length) {
    console.warn('[prerender] failed routes:\n' + failed.map(f => '  ' + f).join('\n'));
  }
  // Never fail the whole Vercel build over prerendering — worst case, those
  // routes just fall back to the normal client-rendered SPA shell as before.
  if (ok === 0 && routes.length > 0) {
    console.error('[prerender] 0 routes succeeded — check the failures above');
  }
}

main().catch(e => {
  console.error('[prerender] non-fatal error, continuing build without prerendered pages:', e);
  process.exit(0);
});
