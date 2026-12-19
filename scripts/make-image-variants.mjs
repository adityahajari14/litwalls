/**
 * Smaller copies of the catalogue artwork in /public, for next/image.
 *
 * `src/lib/image-loader.ts` serves local files as they are, so a collection
 * card that shows a 200px poster downloaded the whole 1000px file (about
 * 120KB), twenty times over on the home page. Each file in the folders below
 * gets a narrower copy per width in `WIDTHS`, written to `<folder>/w<width>/`,
 * and the loader points at the smallest one that is still wide enough.
 *
 *   node scripts/make-image-variants.mjs          create what is missing
 *   node scripts/make-image-variants.mjs --check  exit 1 if anything is missing
 *
 * Run it after adding a file to one of these folders. The loader trusts that
 * the variants exist (it cannot look at the disk), so `--check` is the safety
 * net; it is also run by `npm run lint`-style CI if you wire it in.
 *
 * Keep FOLDERS and WIDTHS in step with `VARIANT_FOLDERS` / `VARIANT_WIDTHS` in
 * src/lib/image-loader.ts.
 */
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";

const ROOT = path.resolve(import.meta.dirname, "..", "public");
const FOLDERS = ["collections/poster-art", "brand/hero-products"];
const WIDTHS = [384, 640, 828];
const check = process.argv.includes("--check");

let missing = 0;
let created = 0;
let saved = 0;

for (const folder of FOLDERS) {
  const dir = path.join(ROOT, folder);
  for (const name of fs.readdirSync(dir)) {
    const source = path.join(dir, name);
    if (!fs.statSync(source).isFile() || !name.endsWith(".webp")) continue;

    const { width } = await sharp(source).metadata();
    for (const target of WIDTHS) {
      const out = path.join(dir, `w${target}`, name);
      if (fs.existsSync(out)) continue;
      missing++;
      if (check) {
        console.error(`missing ${path.relative(ROOT, out)}`);
        continue;
      }
      fs.mkdirSync(path.dirname(out), { recursive: true });
      // Never enlarge: a source narrower than the target is copied across.
      const buffer = await sharp(source)
        .resize({ width: Math.min(target, width ?? target) })
        .webp({ quality: 80, effort: 6 })
        .toBuffer();
      fs.writeFileSync(out, buffer);
      created++;
      saved += fs.statSync(source).size - buffer.length;
    }
  }
}

if (check) {
  if (missing) process.exit(1);
  console.log("all image variants present");
} else {
  console.log(`created ${created} variants, ${Math.round(saved / 1024)}KB saved across them`);
}
