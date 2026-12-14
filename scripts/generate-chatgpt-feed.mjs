#!/usr/bin/env node
// ChatGPT product feed for OpenAI's Business Hub  ->  Public/chatgpt-product-feed.csv
//   node scripts/generate-chatgpt-feed.mjs
//
// Follows OpenAI's "Product feed schema" (file upload, stable): one CSV row per product, UTF-8,
// the nine required fields (item_id, title, description, url, brand, seller_name, image_url,
// availability, price) plus the required market fields (target_countries, store_country).
// In Business Hub choose "Use a hosted URL" and enter:  https://nexacustoms.ca/chatgpt-product-feed.csv
//
// Uses the SAME live data as the sitemap and Google feed (prices, images and hidden products
// from Admin). If Supabase cannot be reached the existing file is left untouched.

import { writeFileSync } from "fs";
import { prepareFeedImages } from "./lib/feed-images.mjs";
import { DOMAIN, loadDefaults, fetchProductOverrides, mergeProducts, isPublishable, fromPrice } from "./lib/live-data.mjs";

const OUT = "Public/chatgpt-product-feed.csv";
const BRAND = "Nexa Customs";
const SELLER = "Nexa Customs Inc.";
const COUNTRY = "CA";          // shop is in Canada; prices are in Canadian dollars
const CURRENCY = "CAD";

const CAT_NAMES = {
  "business-cards": "Business Cards", "flyers-postcards": "Flyers & Postcards", "signs-banners": "Signs & Banners",
  "vehicle-graphics": "Vehicle Graphics", "marketing": "Marketing Materials", "stationery": "Business Stationery",
  "restaurant": "Restaurant Printing", "foam-boards": "Foam Boards & Displays", "labels-stickers": "Labels & Stickers",
  "real-estate": "Real Estate Signs", "calendars": "Custom Calendars", "posters-canvas": "Posters & Canvas Prints",
};

const plain = s => String(s || "").replace(/<[^>]*>/g, " ").replace(/[*_`#>]+/g, " ").replace(/\\"/g, '"').replace(/\\/g, "")
  .replace(/\s+/g, " ").trim();
const rawImg = u => String(u || "").split("?")[0];             // plain JPEG/PNG file, no transform parameters
const cell = v => `"${String(v ?? "").replace(/"/g, '""')}"`;   // CSV: always quote, double embedded quotes

const { prods: defaultProds } = loadDefaults(".");
console.log("Fetching live products from Supabase...");
let overrides;
try {
  overrides = await fetchProductOverrides();
  console.log(`Loaded ${Object.keys(overrides).length} product overrides`);
} catch (e) {
  console.warn(`Could not reach Supabase (${e.message}) — keeping the existing ${OUT} unchanged.`);
  process.exit(0);
}
const prods = mergeProducts(defaultProds, overrides);

const COLUMNS = ["item_id", "title", "description", "url", "brand", "seller_name", "image_url", "availability", "price",
  "target_countries", "store_country", "is_eligible_search", "is_eligible_checkout", "condition", "product_category",
  "additional_image_urls", "seller_url", "return_policy"];

// Convert WebP/AVIF photos to JPEG (OpenAI asks for JPEG or PNG); JPEG/PNG are kept as they are.
const wanted = [];
for (const p of prods) {
  if (!isPublishable(p)) continue;
  (p.imgs || []).filter(x => x && x.length).slice(0, 6).forEach((src, n) => wanted.push({ id: n === 0 ? p.id : `${p.id}-${n + 1}`, src }));
}
const feedImages = await prepareFeedImages(wanted);

const rows = [];
const skippedNoImage = [];
const seen = new Set();
for (const p of prods) {
  if (!isPublishable(p) || seen.has(p.id)) continue;
  const price = fromPrice(p);
  const imgs = (p.imgs || []).filter(x => x && x.length).slice(0, 6)
    .map((src, n) => feedImages.get(n === 0 ? p.id : `${p.id}-${n + 1}`) || rawImg(src));
  if (!imgs.length) { skippedNoImage.push(p.id); continue; }        // image_url is required and must show the product
  seen.add(p.id);

  const qty = Number(p.pricing?.[0]?.q) || 1;
  const priceText = p.sqft?.enabled
    ? `Starting at $${price.toFixed(2)} CAD. Custom sizes available.`
    : `Starting at $${price.toFixed(2)} CAD for ${qty === 1 ? "1 piece" : qty.toLocaleString("en-CA") + " pieces"}; more quantities available.`;
  const description = `${plain(p.desc)} ${priceText} Full colour printing with a free digital proof. Same-day pickup in Mississauga, shipping across Canada.`
    .replace(/\s+/g, " ").trim().slice(0, 5000);
  let title = plain(p.name).slice(0, 150);
  if (title === title.toUpperCase() && /[A-Z]/.test(title)) title = title.toLowerCase().replace(/\b\w/g, c => c.toUpperCase());   // titles must not be ALL CAPS

  rows.push({
    item_id: p.id,
    title,
    description,
    url: `${DOMAIN}/products/${p.cat}/${p.id}`,
    brand: BRAND,
    seller_name: SELLER,
    image_url: imgs[0],
    availability: "in_stock",
    price: `${price.toFixed(2)} ${CURRENCY}`,
    target_countries: JSON.stringify([COUNTRY]),
    store_country: COUNTRY,
    is_eligible_search: "true",
    is_eligible_checkout: "false",           // customers order on nexacustoms.ca
    condition: "new",
    product_category: CAT_NAMES[p.cat] || p.cat.replace(/-/g, " "),
    additional_image_urls: imgs.slice(1, 6).map(u => u.replace(/,/g, "%2C")).join(","),
    seller_url: DOMAIN,
    return_policy: `${DOMAIN}/returns`,
  });
}

if (!rows.length) { console.warn("No products with images found — keeping the existing file unchanged."); process.exit(0); }
const csv = [COLUMNS.map(cell).join(",")].concat(rows.map(r => COLUMNS.map(c => cell(r[c])).join(","))).join("\n") + "\n";
writeFileSync(OUT, csv, "utf8");
console.log(`Generated ${rows.length} products -> ${OUT}`);
if (skippedNoImage.length) console.log(`Skipped ${skippedNoImage.length} product(s) with no product image (add a photo in Admin): ${skippedNoImage.join(", ")}`);
