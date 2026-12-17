#!/usr/bin/env node
/**
 * Submits every URL in the live sitemap to IndexNow (Bing, Yandex, Seznam,
 * Naver), for a first submission or after a large change. Day to day, the
 * catalogue cron submits only products edited since its last run.
 *
 *   node scripts/indexnow.mjs
 *
 * Needs the key file (public/<key>.txt) to be deployed first: IndexNow fetches
 * it to check that the submission comes from the site. A 403 means it isn't
 * live yet. 200 and 202 both mean accepted.
 */
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const HOST = "www.litwalls.in";
const publicDir = fileURLToPath(new URL("../public/", import.meta.url));
const keyFile = readdirSync(publicDir).find((name) => /^[0-9a-f]{32}\.txt$/.test(name));
if (!keyFile) throw new Error("No IndexNow key file in public/");
const key = keyFile.replace(/\.txt$/, "");

const sitemap = await fetch(`https://${HOST}/sitemap.xml`).then((response) => {
  if (!response.ok) throw new Error(`Sitemap returned ${response.status}`);
  return response.text();
});
const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)]
  .map((match) => match[1].replace(/&amp;/g, "&"))
  .filter((url) => url.startsWith(`https://${HOST}/`));

console.log(`Submitting ${urls.length} URLs for ${HOST}…`);

const response = await fetch("https://api.indexnow.org/indexnow", {
  method: "POST",
  headers: { "Content-Type": "application/json; charset=utf-8" },
  body: JSON.stringify({
    host: HOST,
    key,
    keyLocation: `https://${HOST}/${keyFile}`,
    urlList: urls.slice(0, 10_000),
  }),
});

console.log(`IndexNow responded ${response.status} ${response.statusText}`);
const body = await response.text();
if (body) console.log(body);
if (!response.ok) process.exitCode = 1;
