import { CUSTOM_ART_ATTRIBUTE } from "@/lib/custom-poster";
import { BUNDLE_DISCOUNT_CODES, GIFT_DISCOUNT_ALIAS } from "@/lib/offers";
import { absoluteUrl } from "@/lib/site";
import type { Cart } from "@/lib/shopify/types";

/**
 * Turning our Shopify cart into a Fastrr `cart_data` — and deciding when it
 * cannot be turned into one faithfully.
 *
 * Fastrr does not read our cart and does not know our discounts. Bundles and
 * the free gift's code live in Shopify; Fastrr's own coupon engine has never
 * heard of them. Every item carries the price Shopify is charging
 * (`catalog_data`), so a stale catalogue sync on their side can never change
 * what a shopper pays. What Shopify took off travels one of two ways:
 *
 *   - **Normally:** the bundle and gift savings are spread over the item
 *     prices (`spreadDiscount`) and no `cart_discount` is sent. Coupons are
 *     entered at checkout, not in the cart, and Fastrr's own coupons (if any are
 *     switched on in its dashboard) only work when no `cart_discount` is
 *     present (tested 2026-12-03).
 *   - **The cart holds an order discount:** everything Shopify took off is
 *     sent as one fixed amount (`cart_discount`). Fastrr applies that
 *     and nothing else, so its coupons can't stack on it.
 *
 * Fastrr can't be told to open with a coupon already applied: its script
 * passes a `discount_code` cookie and a `fastrrCouponCode` param along, but
 * the checkout applied neither when tried.
 *
 * Shopify stays the price authority. This module only restates its verdict.
 */

/**
 * Whether custom-print orders may go through Fastrr. On unless switched off.
 *
 * A custom poster's artwork URL is a LINE attribute — it is the only thing
 * telling fulfilment which file to print — and Fastrr's cart has no per-line
 * attributes. So they never travel through Fastrr at all: the order webhook
 * puts them back by reading the Shopify cart the checkout was signed from
 * (see resolveLines in fastrr-order.ts), and tags the order for review if a
 * custom print ever ends up without its artwork.
 *
 * `NEXT_PUBLIC_FASTRR_ALLOW_CUSTOM=false` sends custom carts to Shopify's
 * checkout instead, where line attributes are native. That is the switch to
 * pull if a Fastrr order for a custom print ever arrives without its Artwork.
 */
const ALLOW_CUSTOM = process.env.NEXT_PUBLIC_FASTRR_ALLOW_CUSTOM !== "false";

export type FastrrItem = {
  /** Numeric Shopify variant id as a string — NOT the Storefront GID. */
  variant_id: string;
  quantity: number;
  /** All three are required by their API whenever the object is present. */
  catalog_data: { price: number; name: string; image_url: string };
};

export type FastrrCartData = {
  items: FastrrItem[];
  /** When present, this fixed amount is the only discount Fastrr applies. */
  cart_discount?: { coupon_code: string; amount: number };
};

export type Eligibility =
  | {
      eligible: true;
      cartData: FastrrCartData;
      /**
       * The discounts Shopify applied, in words ("BUNDLE+FREE-PRINTS"), or
       * null. Sent along so the Shopify order can name them even when they
       * travelled inside the item prices.
       */
      discountLabel: string | null;
    }
  | { eligible: false; reason: string };

/**
 * The numeric id out of a Storefront GID.
 *
 * Storefront gives `gid://shopify/ProductVariant/46745700729006`; Fastrr wants
 * `"46745700729006"`. Passing the GID through fails silently — the checkout
 * simply cannot find the variant — so an unparseable id disqualifies the whole
 * cart rather than shipping a broken line.
 */
export function shopifyVariantId(gid: string): string | null {
  const id = gid.split("/").pop() ?? "";
  return /^\d+$/.test(id) ? id : null;
}

/** Rupees → paise, so sums and differences are exact rather than float-ish. */
function paise(amount: string | number): number {
  return Math.round(Number(amount) * 100);
}

/**
 * Spreads `fullPrice − payable` over the item prices, in proportion to each.
 * Returns the new unit prices in paise, or null when no set of prices adds up
 * to exactly `payable`; the caller then sends the discount as a fixed amount
 * instead. Nothing is mutated.
 *
 * Proportional rather than line by line: a bundle's free poster would
 * otherwise go to Fastrr at ₹0, and a zero price is one their API may refuse,
 * which would cost the whole checkout.
 *
 * Whole rupees first, because Fastrr shows these prices to the shopper and
 * ₹192.31 for a poster reads as a mistake. Each unit price is floored to the
 * rupee; the rupees left over are added back as +₹1 on some units, chosen so
 * they add up exactly (`exactSplit`).
 *
 * Sometimes they can't: four identical ₹399 sets paying for two (₹798) floor
 * to ₹199 each (₹796), and a single line of four units can't absorb a
 * remaining ₹2 in whole rupees. What is left is then spread in paise, which
 * gives ₹199.50 each. That is the one case where a price has paise, and it is
 * exact, so the cart, Fastrr and the Shopify order all show the same total.
 */
function spreadDiscount(
  items: FastrrItem[],
  fullPrice: number,
  payable: number,
): number[] | null {
  const quantities = items.map((item) => item.quantity);
  const unitPaise = items.map(
    (item) =>
      Math.max(
        1,
        Math.floor((paise(item.catalog_data.price) * payable) / fullPrice / 100),
      ) * 100,
  );

  const total = () =>
    unitPaise.reduce((sum, unit, i) => sum + unit * quantities[i], 0);

  // Whole-rupee remainder. Shopify's prices are whole rupees, so this is too;
  // rounded in case.
  const rupeesLeft = Math.round(payable / 100) - total() / 100;
  if (rupeesLeft > 0) {
    exactSplit(quantities, rupeesLeft).forEach((add, i) => {
      unitPaise[i] += add * 100;
    });
  }

  // Whatever whole rupees could not place, in paise.
  const paiseLeft = payable - total();
  if (paiseLeft > 0) {
    exactSplit(quantities, paiseLeft).forEach((add, i) => {
      unitPaise[i] += add;
    });
  }

  return total() === payable ? unitPaise : null;
}

/**
 * Extra units of price (rupees or paise, the caller decides) for each item so
 * that Σ extra × quantity = `rest`, or as close under it as possible. A small
 * change-making problem: `rest` is at most a few hundred, so the table stays
 * tiny.
 */
function exactSplit(quantities: number[], rest: number): number[] {
  // best[r] = an item index whose quantity ends a way to make exactly r.
  const best: (number | null)[] = [null];
  for (let r = 1; r <= rest; r++) {
    best[r] = null;
    for (let i = 0; i < quantities.length; i++) {
      const q = quantities[i];
      if (q <= r && (r - q === 0 || best[r - q] !== null)) {
        best[r] = i;
        break;
      }
    }
  }

  let target = rest;
  while (target > 0 && best[target] === null) target--;

  const extra = quantities.map(() => 0);
  while (target > 0) {
    const i = best[target]!;
    extra[i] += 1;
    target -= quantities[i];
  }
  return extra;
}

/**
 * The discounts Shopify actually applied, named for the bill and the order.
 *
 * Shopify decides which codes apply; one it marked inapplicable contributed
 * nothing and must not be named as though it had. The codes the site applies
 * by itself are named in words: a shopper has no use for them.
 */
function discountLabel(cart: Cart): string | null {
  // Runs in the browser too, so it reads the cart as the browser has it: the
  // gift's code is already its alias there (cartForBrowser in gift-code.ts),
  // and the server passes the same masked cart.
  const managed = new Set(BUNDLE_DISCOUNT_CODES);
  const labels = [
    ...new Set(
      cart.discountCodes
        .filter((code) => code.applicable)
        .map(({ code }) =>
          code === GIFT_DISCOUNT_ALIAS
            ? "FREE-PRINTS"
            : managed.has(code)
              ? "BUNDLE"
              : code,
        ),
    ),
  ];
  return labels.join("+") || null;
}

/**
 * Can this cart go through Fastrr, and if so, as what?
 *
 * Every `eligible: false` below is a deliberate hand-off to Shopify checkout,
 * not a failure. The `reason` is for logging — it is never shown to the
 * shopper, who should not have to care which checkout they got.
 */
export function fastrrEligibility(cart: Cart): Eligibility {
  if (cart.lines.nodes.length === 0) {
    return { eligible: false, reason: "empty-cart" };
  }

  const hasCustomArtwork = cart.lines.nodes.some((line) =>
    line.attributes.some((a) => a.key === CUSTOM_ART_ATTRIBUTE),
  );

  if (hasCustomArtwork && !ALLOW_CUSTOM) {
    return { eligible: false, reason: "custom-artwork" };
  }

  // Their API requires `variant_id` to be unique across items, and Shopify
  // routinely holds one variant on two lines — a buy-X-get-Y splits a line
  // into a paid one and a free one. Merged here; the discount that made one of
  // them free is carried by the prices or `cart_discount` instead.
  const items = new Map<string, FastrrItem>();
  let fullPrice = 0;

  for (const line of cart.lines.nodes) {
    const variantId = shopifyVariantId(line.merchandise.id);
    if (!variantId) {
      return { eligible: false, reason: "unparseable-variant-id" };
    }

    const unit = paise(line.merchandise.price.amount);
    fullPrice += unit * line.quantity;

    const existing = items.get(variantId);
    if (existing) {
      existing.quantity += line.quantity;
      continue;
    }

    const { product, title } = line.merchandise;
    items.set(variantId, {
      variant_id: variantId,
      quantity: line.quantity,
      catalog_data: {
        price: unit / 100,
        // "Default Title" is Shopify's placeholder for a product without
        // options; it means nothing to a shopper.
        name:
          title && title !== "Default Title"
            ? `${product.title} - ${title}`
            : product.title,
        image_url: product.featuredImage?.url ?? absoluteUrl("/icon.png"),
      },
    });
  }

  // (full price − what Shopify says is owed), the same derivation the cart
  // drawer uses — see cartDiscountTotal for why allocations can't be summed.
  const payable = paise(cart.cost.totalAmount.amount);
  const discount = Math.max(0, fullPrice - payable);

  // A cart that costs nothing has no payment for Fastrr to take. Shopify's
  // checkout already knows how to complete a free order.
  if (payable <= 0) {
    return { eligible: false, reason: "zero-total" };
  }

  const cartData: FastrrCartData = { items: [...items.values()] };
  if (discount === 0) return { eligible: true, cartData, discountLabel: null };

  const label = discountLabel(cart);

  // Shopify reports order-level allocations separately from line discounts.
  const hasOrderDiscount = cart.discountAllocations.some(
    (allocation) => Number(allocation.discountedAmount.amount) > 0,
  );

  if (hasOrderDiscount) {
    cartData.cart_discount = {
      coupon_code: label ?? "LITWALLS",
      amount: discount / 100,
    };
  } else {
    const spread = spreadDiscount(cartData.items, fullPrice, payable);
    if (spread) {
      cartData.items.forEach((item, i) => {
        item.catalog_data.price = spread[i] / 100;
      });
    } else {
      // No prices add up to the cart's total, so Fastrr is told the amount
      // instead. Exact, at the cost of Fastrr coupons, which can't be used
      // next to a fixed discount.
      cartData.cart_discount = {
        coupon_code: label ?? "LITWALLS",
        amount: discount / 100,
      };
    }
  }

  return { eligible: true, cartData, discountLabel: label };
}
