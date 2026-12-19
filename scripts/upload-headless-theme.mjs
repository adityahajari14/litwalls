/**
 * Uploads shopify/headless-theme to the store as an UNPUBLISHED draft theme.
 *
 *   node scripts/upload-headless-theme.mjs
 *
 * The theme only redirects storefront URLs to www.litwalls.in (see
 * shopify/headless-theme/snippets/redirect.liquid). It is never published by
 * this script: publishing replaces the live theme, which is a decision to make
 * in Shopify admin (Online Store → Themes → Publish).
 *
 * Needs SHOPIFY_STORE_DOMAIN and SHOPIFY_ADMIN_ACCESS_TOKEN (write_themes) in
 * .env.local. Re-running creates another draft, so delete old ones in admin.
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve("shopify/headless-theme");
const API_VERSION = "2025-10";
const THEME_NAME = "Litwalls Headless";

const env = {};
for (const line of fs.readFileSync(".env.local", "utf8").split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
const domain = env.SHOPIFY_STORE_DOMAIN;
const token = env.SHOPIFY_ADMIN_ACCESS_TOKEN;
if (!domain || !token) throw new Error("Missing SHOPIFY_STORE_DOMAIN or SHOPIFY_ADMIN_ACCESS_TOKEN");

const headers = { "Content-Type": "application/json", "X-Shopify-Access-Token": token };

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(full) : [full];
  });
}

const files = walk(ROOT).map((full) => ({
  filename: path.relative(ROOT, full).split(path.sep).join("/"),
  body: fs.readFileSync(full, "utf8"),
}));

async function gql(query, variables) {
  const res = await fetch(`https://${domain}/admin/api/${API_VERSION}/graphql.json`, {
    method: "POST",
    headers,
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (!res.ok || json.errors) throw new Error(JSON.stringify(json.errors ?? json));
  return json.data;
}

// 1. An empty unpublished theme.
const created = await fetch(`https://${domain}/admin/api/${API_VERSION}/themes.json`, {
  method: "POST",
  headers,
  body: JSON.stringify({ theme: { name: THEME_NAME, role: "unpublished" } }),
});
const createdJson = await created.json();
if (!created.ok) throw new Error(`Create failed ${created.status}: ${JSON.stringify(createdJson)}`);
const theme = createdJson.theme;
console.log(`Created draft theme "${theme.name}" (id ${theme.id}, role ${theme.role})`);

// 2. Its files.
const data = await gql(
  `mutation($themeId: ID!, $files: [OnlineStoreThemeFilesUpsertFileInput!]!) {
     themeFilesUpsert(themeId: $themeId, files: $files) {
       upsertedThemeFiles { filename }
       userErrors { filename code message }
     }
   }`,
  {
    themeId: `gid://shopify/OnlineStoreTheme/${theme.id}`,
    files: files.map((f) => ({
      filename: f.filename,
      body: { type: "TEXT", value: f.body },
    })),
  },
);
const { upsertedThemeFiles, userErrors } = data.themeFilesUpsert;
console.log(`Uploaded ${upsertedThemeFiles?.length ?? 0} of ${files.length} files`);
if (userErrors?.length) {
  console.error("Errors:", JSON.stringify(userErrors, null, 2));
  process.exitCode = 1;
}
