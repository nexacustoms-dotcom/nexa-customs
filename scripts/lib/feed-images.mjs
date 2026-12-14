// Product feeds (OpenAI ChatGPT, Google) work best with plain JPEG or PNG images.
// Photos uploaded to Admin are often WebP or AVIF, so those are converted to JPEG here and
// published at https://nexacustoms.ca/feed-images/<product-id>.jpg  (rebuilt on every deploy).
// JPEG and PNG images are used exactly as they are. If a conversion fails, the original URL is kept,
// so a feed never points at a file that does not exist.

import sharp from "sharp";
import { mkdirSync, existsSync, statSync } from "fs";
import { DOMAIN } from "./live-data.mjs";

export const FEED_IMG_DIR = "Public/feed-images";
const OK_AS_IS = /\.(jpe?g|png)$/i;
const safe = id => String(id).toLowerCase().replace(/[^a-z0-9._-]+/g, "-");
const plainUrl = u => String(u || "").split("?")[0];

async function convertOne(id, src) {
  const file = `${FEED_IMG_DIR}/${safe(id)}.jpg`;
  // another feed script in this same run already made it a moment ago
  if (existsSync(file) && Date.now() - statSync(file).mtimeMs < 5 * 60 * 1000) return `${DOMAIN}/feed-images/${safe(id)}.jpg`;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 25000);
  try {
    const res = await fetch(src, { signal: ctl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    mkdirSync(FEED_IMG_DIR, { recursive: true });
    await sharp(buf).rotate()
      .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" })                 // transparent areas become white
      .jpeg({ quality: 85, mozjpeg: true })
      .toFile(file);
    return `${DOMAIN}/feed-images/${safe(id)}.jpg`;
  } finally { clearTimeout(timer); }
}

// items: [{ id, src }]  ->  Map(id -> image URL to put in the feed)
export async function prepareFeedImages(items, concurrency = 6) {
  const out = new Map();
  let converted = 0, kept = 0, failed = [];
  const queue = items.filter(i => i.src);
  async function worker() {
    while (queue.length) {
      const { id, src } = queue.shift();
      const plain = plainUrl(src);
      if (OK_AS_IS.test(plain)) { out.set(id, plain); kept++; continue; }
      try { out.set(id, await convertOne(id, plain)); converted++; }
      catch (e) { out.set(id, plain); failed.push(`${id} (${e.message})`); }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, queue.length || 1) }, worker));
  console.log(`Feed images: ${kept} already JPEG/PNG, ${converted} converted to JPEG${failed.length ? `, ${failed.length} could not be converted (original kept): ${failed.join("; ")}` : ""}`);
  return out;
}
