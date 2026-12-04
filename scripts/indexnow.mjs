// IndexNow — tells Bing (and other search engines that support it) which URLs changed, right away,
// instead of waiting for them to be recrawled. Run it after a deploy:   npm run indexnow
// It sends every URL in Public/sitemap.xml. Nothing here is secret: the key is also published
// at https://nexacustoms.ca/09effcadbe6e9a6e770abe39b64b2e82.txt, which is how IndexNow checks that the site is yours.
import { readFileSync } from "fs";

const HOST = "nexacustoms.ca";
const KEY = "09effcadbe6e9a6e770abe39b64b2e82";

const xml = readFileSync("Public/sitemap.xml", "utf8");
const urlList = [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map(m => m[1].trim()).filter(u => u.startsWith("https://" + HOST));
if (!urlList.length) { console.log("No URLs found in Public/sitemap.xml — nothing to send."); process.exit(0); }

const res = await fetch("https://api.indexnow.org/indexnow", {
  method: "POST",
  headers: { "Content-Type": "application/json; charset=utf-8" },
  body: JSON.stringify({ host: HOST, key: KEY, keyLocation: `https://${HOST}/${KEY}.txt`, urlList: urlList.slice(0, 10000) }),
});
// 200 = received, 202 = received (key check pending). Anything else: see the status below.
console.log(`IndexNow: sent ${urlList.length} URLs — answer ${res.status} ${res.statusText}`);
if (res.status >= 400) console.log(await res.text());
