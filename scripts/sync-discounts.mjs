/**
 * Sets Shopify up for the offers the storefront advertises.
 *
 *   node scripts/sync-discounts.mjs                  # report only, changes nothing
 *   node scripts/sync-discounts.mjs --apply          # bundle lists and discounts
 *   node scripts/sync-discounts.mjs --apply --gift   # also retire the old gift discount
 *
 * What it sets up (codes and gift packs are read from src/lib/offers.ts, so
 * this can't drift from what the site promises):
 *
 *   1. Two unpublished collections, every single poster and every split set.
 *      A buy-X-get-Y discount cannot target "all products", so the bundle
 *      codes point at these. After this first fill the site keeps them up to
 *      date itself (src/lib/shopify/bundle-lists.ts), so adding products or
 *      collections needs nothing from this script.
 *   2. The bundle codes, pointed at those two collections.
 *   3. The free gift's code (GIFT_CODE in gift-code.ts): a fixed amount off the
 *      two gift packs, once per order, which the site puts on qualifying
 *      carts. The bundles are set to combine with it, which is how the gift
 *      comes on top of a bundle.
 *   4. With --gift: the old automatic gift discount switched off. Run this
 *      only AFTER the new site is deployed; the old site depends on it.
 *
 * Needs SHOPIFY_STORE_DOMAIN and SHOPIFY_ADMIN_ACCESS_TOKEN (with
 * write_discounts and write_products) in .env.local.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { bundleLadderFor } from "../src/lib/bundle-ladder.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const APPLY = process.argv.includes("--apply");
const GIFT = process.argv.includes("--gift");
const API_VERSION = "2025-01";

/** Must match LISTS in src/lib/shopify/bundle-lists.ts. */
const LISTS = {
  single: {
    handle: "bundle-single-posters",
    title: "Bundle eligible: single posters (used by discounts, do not delete)",
  },
  split: {
    handle: "bundle-split-sets",
    title: "Bundle eligible: split sets (used by discounts, do not delete)",
  },
};

const OLD_GIFT_TITLE = "Free gift over threshold (storefront adds the line)";
// Razorpay names a coupon after the title it has when Razorpay first syncs it,
// and the customer sees that name, so it must not be the code. Check the name
// Razorpay gave it and match RAZORPAY_COUPON_NAMES in razorpay-actions.ts.
const GIFT_TITLE = "FREE PHOTO PRINTS";

/* ------------------------------------------------------------------ config */

function readEnv() {
  const file = path.join(ROOT, ".env.local");
  const env = {};
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    if (!line || line.startsWith("#") || !line.includes("=")) continue;
    const at = line.indexOf("=");
    env[line.slice(0, at).trim()] = line
      .slice(at + 1)
      .trim()
      .replace(/^["']|["']$/g, "");
  }
  return env;
}

/** Pulls the offer definitions out of offers.ts rather than repeating them. */
function readOffers() {
  const source = fs.readFileSync(path.join(ROOT, "src/lib/offers.ts"), "utf8");

  const block = (name) => {
    const match = source.match(
      new RegExp(`export const ${name}[^=]*=\\s*\\[([\\s\\S]*?)\\n\\];`),
    );
    if (!match) throw new Error(`Could not find ${name} in offers.ts`);
    return match[1];
  };

  const bundles = (name) =>
    [...block(name).matchAll(/pay:\s*(\d+),\s*total:\s*(\d+),\s*code:\s*"([^"]+)"/g)].map(
      ([, pay, total, code]) => ({ pay: Number(pay), total: Number(total), code }),
    );

  const gifts = [
    ...block("GIFT_OPTIONS").matchAll(
      /handle:\s*"([^"]+)",\s*selections:\s*(\{[^}]*\})/g,
    ),
  ].map(([, handle, selections]) => ({
    handle,
    selections: Object.fromEntries(
      [...selections.matchAll(/(\w+):\s*'([^']*)'|(\w+):\s*"([^"]*)"/g)].map((m) =>
        m[1] ? [m[1], m[2]] : [m[3], m[4]],
      ),
    ),
  }));
  if (gifts.length === 0) throw new Error("Could not read GIFT_OPTIONS in offers.ts");

  // Server-only, so it lives apart from the rest of the offers.
  const giftSource = fs.readFileSync(path.join(ROOT, "src/lib/gift-code.ts"), "utf8");
  const giftCode = giftSource.match(/export const GIFT_CODE = "([^"]+)";/)?.[1];
  if (!giftCode) throw new Error("Could not find GIFT_CODE in gift-code.ts");

  return {
    single: bundles("SINGLE_BUNDLES"),
    split: bundles("SPLIT_BUNDLES"),
    gifts,
    giftCode,
  };
}

const env = readEnv();
const origin = (
  /^https?:\/\//.test(env.SHOPIFY_STORE_DOMAIN)
    ? env.SHOPIFY_STORE_DOMAIN
    : `https://${env.SHOPIFY_STORE_DOMAIN}`
).replace(/\/$/, "");

async function admin(query, variables) {
  const response = await fetch(`${origin}/admin/api/${API_VERSION}/graphql.json`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Shopify-Access-Token": env.SHOPIFY_ADMIN_ACCESS_TOKEN,
    },
    body: JSON.stringify({ query, variables }),
  });
  const body = await response.json();
  if (body.errors?.length) {
    throw new Error(body.errors.map((error) => error.message).join("; "));
  }
  return body.data;
}

/* -------------------------------------------------------------------- read */

function check(errors) {
  if (errors.length) throw new Error(errors.map((e) => e.message).join("; "));
}

/** Every node of a paginated connection. */
async function all(query, pick, variables = {}) {
  const nodes = [];
  let after = null;
  do {
    const connection = pick(await admin(query, { ...variables, after }));
    nodes.push(...connection.nodes);
    after = connection.pageInfo.hasNextPage ? connection.pageInfo.endCursor : null;
  } while (after);
  return nodes;
}

const products = await all(
  `query($after: String) {
    products(first: 250, after: $after) {
      nodes { id handle tags status }
      pageInfo { hasNextPage endCursor }
    }
  }`,
  (data) => data.products,
);

async function findCollection(handle) {
  const data = await admin(
    `query($query: String!) { collections(first: 5, query: $query) { nodes { id handle } } }`,
    { query: `handle:${handle}` },
  );
  return data.collections.nodes.find((node) => node.handle === handle) ?? null;
}

const members = (id) =>
  all(
    `query($id: ID!, $after: String) {
      collection(id: $id) {
        products(first: 250, after: $after) {
          nodes { id }
          pageInfo { hasNextPage endCursor }
        }
      }
    }`,
    (data) => data.collection.products,
    { id },
  );

const ITEMS = `
  __typename
  ... on DiscountCollections { collections(first: 100) { nodes { id handle } } }
  ... on DiscountProducts { products(first: 250) { nodes { id handle } } }
`;

const { discountNodes } = await admin(`{
  discountNodes(first: 100) {
    nodes {
      id
      discount {
        __typename
        ... on DiscountCodeBxgy {
          title
          combinesWith { productDiscounts orderDiscounts shippingDiscounts }
          codes(first: 5) { nodes { code } }
          customerBuys { items { ${ITEMS} } }
          customerGets { items { ${ITEMS} } }
        }
        ... on DiscountAutomaticBxgy { title status }
        ... on DiscountCodeBasic { title status codes(first: 5) { nodes { code } } }
      }
    }
  }
}`);

const offers = readOffers();

const byCode = new Map();
for (const node of discountNodes.nodes) {
  if (!node.discount.codes) continue;
  for (const { code } of node.discount.codes.nodes) byCode.set(code, node);
}

const ids = (items, key) => (items?.[key]?.nodes ?? []).map((node) => node.id);

/* -------------------------------------------------------------------- plan */

/** @type {{ label: string, run: () => Promise<unknown> }[]} */
const plan = [];

console.log(`\nStore: ${origin}`);
console.log(
  APPLY
    ? `Mode:  APPLY${GIFT ? " including the gift switch" : ""}\n`
    : "Mode:  dry run (pass --apply to change anything)\n",
);

console.log("Bundle lists");
/** Collection ids, filled in as the steps that create them run. */
const listIds = {};

for (const [ladder, list] of Object.entries(LISTS)) {
  const wanted = products
    .filter((p) => p.status === "ACTIVE" && bundleLadderFor(p) === ladder)
    .map((p) => p.id);
  const existing = await findCollection(list.handle);
  if (existing) listIds[ladder] = existing.id;
  const held = existing ? (await members(existing.id)).map((p) => p.id) : [];
  const heldSet = new Set(held);
  const wantedSet = new Set(wanted);
  const add = wanted.filter((id) => !heldSet.has(id));
  const remove = held.filter((id) => !wantedSet.has(id));

  if (existing && add.length === 0 && remove.length === 0) {
    console.log(`  ✓ ${list.handle}: ${wanted.length} products`);
    continue;
  }

  console.log(
    `  → ${existing ? "update" : "create"} ${list.handle}: ${wanted.length} products ` +
      `(add ${add.length}, remove ${remove.length})`,
  );

  plan.push({
    label: `fill ${list.handle}`,
    run: async () => {
      if (!listIds[ladder]) {
        const data = await admin(
          `mutation($input: CollectionInput!) {
            collectionCreate(input: $input) {
              collection { id }
              userErrors { message }
            }
          }`,
          { input: { title: list.title, handle: list.handle } },
        );
        check(data.collectionCreate.userErrors);
        listIds[ladder] = data.collectionCreate.collection.id;
      }

      for (const [mutation, productIds] of [
        ["collectionAddProducts", add],
        ["collectionRemoveProducts", remove],
      ]) {
        for (let start = 0; start < productIds.length; start += 250) {
          const data = await admin(
            `mutation($id: ID!, $productIds: [ID!]!) {
              ${mutation}(id: $id, productIds: $productIds) { userErrors { message } }
            }`,
            { id: listIds[ladder], productIds: productIds.slice(start, start + 250) },
          );
          check(data[mutation].userErrors);
        }
      }

      // The discounts are about to be pointed here, so make sure it is full.
      for (let attempt = 0; ; attempt++) {
        const now = (await members(listIds[ladder])).length;
        if (now === wanted.length) break;
        if (attempt === 30) {
          throw new Error(`${list.handle} holds ${now}, expected ${wanted.length}`);
        }
        await new Promise((resolve) => setTimeout(resolve, 2000));
      }
    },
  });
}

/** The input that points one side of a discount at exactly this collection. */
function itemsInput(current, collectionId) {
  const haveCollections = ids(current, "collections");
  const haveProducts = ids(current, "products");
  if (
    haveCollections.length === 1 &&
    haveCollections[0] === collectionId &&
    haveProducts.length === 0
  ) {
    return null;
  }

  return {
    collections: {
      add: haveCollections.includes(collectionId) ? [] : [collectionId],
      remove: haveCollections.filter((id) => id !== collectionId),
    },
    ...(haveProducts.length ? { products: { productsToRemove: haveProducts } } : {}),
  };
}

console.log("\nBundle discounts");
for (const [ladder, list] of Object.entries(LISTS)) {
  for (const bundle of offers[ladder]) {
    const node = byCode.get(bundle.code);
    if (!node) {
      console.log(`  ✗ ${bundle.code}: does not exist in Shopify. Create it in admin first.`);
      continue;
    }

    const { customerBuys, customerGets, combinesWith } = node.discount;
    // So the gift's code (a product discount) can apply alongside a bundle.
    const combines = combinesWith.productDiscounts;
    const done =
      combines &&
      listIds[ladder] &&
      !itemsInput(customerBuys.items, listIds[ladder]) &&
      !itemsInput(customerGets.items, listIds[ladder]);
    if (done) {
      console.log(`  ✓ ${bundle.code} → ${list.handle}, combines with the gift`);
      continue;
    }

    console.log(
      `  → ${bundle.code}: point at ${list.handle}` +
        (combines ? "" : ", allow combining with product discounts (the gift)"),
    );
    plan.push({
      label: `re-point ${bundle.code}`,
      run: async () => {
        const buys = itemsInput(customerBuys.items, listIds[ladder]);
        const gets = itemsInput(customerGets.items, listIds[ladder]);
        const data = await admin(
          `mutation($id: ID!, $input: DiscountCodeBxgyInput!) {
            discountCodeBxgyUpdate(id: $id, bxgyCodeDiscount: $input) {
              userErrors { field message }
            }
          }`,
          {
            id: node.id,
            input: {
              ...(buys ? { customerBuys: { items: buys } } : {}),
              ...(gets ? { customerGets: { items: gets } } : {}),
              combinesWith: { ...combinesWith, productDiscounts: true },
            },
          },
        );
        check(data.discountCodeBxgyUpdate.userErrors);
      },
    });
  }
}

console.log("\nFree gift");
const giftSteps = [];

const giftVariants = [];
for (const gift of offers.gifts) {
  const data = await admin(
    `query($handle: String!) {
      productByHandle(handle: $handle) {
        status
        variants(first: 50) { nodes { id title price selectedOptions { name value } } }
      }
    }`,
    { handle: gift.handle },
  );
  const variant = data.productByHandle?.variants.nodes.find((v) =>
    Object.entries(gift.selections).every(([name, value]) =>
      v.selectedOptions.some((o) => o.name === name && o.value === value),
    ),
  );
  if (!variant || data.productByHandle.status !== "ACTIVE") {
    throw new Error(`No active gift variant for ${gift.handle}`);
  }
  giftVariants.push({ handle: gift.handle, ...variant });
}

// Takes the dearer pack's price off, once. With both at the same price that
// is exactly free; re-run this after changing either price.
const giftAmount = Math.max(...giftVariants.map((v) => Number(v.price)));
const giftNode = byCode.get(offers.giftCode);

if (giftNode) {
  console.log(`  ✓ ${offers.giftCode} exists (${giftNode.discount.status})`);
} else {
  console.log(
    `  → create code ${offers.giftCode}: ₹${giftAmount} off once, on ` +
      giftVariants.map((v) => `${v.handle} (${v.title}, ₹${v.price})`).join(" or ") +
      "; combines with bundles and shipping",
  );
  plan.push({
    label: `create ${offers.giftCode}`,
    run: async () => {
      const data = await admin(
        `mutation($input: DiscountCodeBasicInput!) {
          discountCodeBasicCreate(basicCodeDiscount: $input) {
            userErrors { field message }
          }
        }`,
        {
          input: {
            title: GIFT_TITLE,
            code: offers.giftCode,
            startsAt: new Date().toISOString(),
            customerSelection: { all: true },
            customerGets: {
              value: {
                discountAmount: { amount: giftAmount, appliesOnEachItem: false },
              },
              items: {
                products: { productVariantsToAdd: giftVariants.map((v) => v.id) },
              },
            },
            combinesWith: {
              productDiscounts: true,
              orderDiscounts: true,
              shippingDiscounts: true,
            },
          },
        },
      );
      check(data.discountCodeBasicCreate.userErrors);
    },
  });
}

const oldGift = discountNodes.nodes.find(
  (node) =>
    node.discount.__typename === "DiscountAutomaticBxgy" &&
    node.discount.title === OLD_GIFT_TITLE,
);

if (oldGift?.discount.status === "ACTIVE") {
  console.log(
    `  ${GIFT ? "→" : "·"} switch off the old discount "${OLD_GIFT_TITLE}"` +
      (GIFT ? "" : " (add --gift once the new site is deployed)"),
  );
  giftSteps.push({
    label: "switch off the old gift discount",
    run: async () => {
      const data = await admin(
        `mutation($id: ID!) {
          discountAutomaticDeactivate(id: $id) { userErrors { message } }
        }`,
        { id: oldGift.id },
      );
      check(data.discountAutomaticDeactivate.userErrors);
    },
  });
} else {
  console.log("  ✓ the old gift discount is off");
}

if (GIFT) plan.push(...giftSteps);

/* ------------------------------------------------------------------- apply */

/* ------------------------------------------------------------------- apply */

if (plan.length === 0) {
  console.log("\nNothing to change.\n");
} else if (!APPLY) {
  console.log(`\n${plan.length} change(s) pending. Re-run with --apply to make them.\n`);
} else {
  console.log("");
  let failed = 0;
  for (const step of plan) {
    try {
      await step.run();
      console.log(`  done   ${step.label}`);
    } catch (error) {
      failed += 1;
      console.log(`  FAILED ${step.label}: ${error.message}`);
      // Later steps lean on earlier ones: a discount must not be pointed at a
      // list that did not fill.
      break;
    }
  }
  console.log(failed ? `\n${failed} step(s) failed.\n` : "\nAll changes applied.\n");
  process.exitCode = failed ? 1 : 0;
}
