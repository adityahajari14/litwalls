import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Server-side calls to Razorpay Magic Checkout (Shopify headless).
 *
 * The Key ID goes in the query string, as their guide shows. The Key Secret is
 * never sent to these endpoints; it is only used here to verify the signature
 * Razorpay gives the browser after payment, which proves the payment really
 * happened before we ask Razorpay to create the Shopify order.
 */

const BASE = "https://api.razorpay.com";

export class RazorpayError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly body: string,
  ) {
    super(message);
  }
}

function keyId(): string {
  return process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID ?? "";
}

export function razorpayApiConfigured(): boolean {
  return (
    process.env.NEXT_PUBLIC_CHECKOUT_PROVIDER !== "fastrr" &&
    keyId().length > 0 &&
    Boolean(process.env.RAZORPAY_KEY_SECRET)
  );
}

async function post<T>(
  path: string,
  body: unknown,
  extraHeaders: Record<string, string> = {},
): Promise<T> {
  const response = await fetch(`${BASE}${path}?key_id=${encodeURIComponent(keyId())}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      ...extraHeaders,
    },
    body: JSON.stringify(body),
    cache: "no-store",
    // A shopper is waiting on this; Shopify's checkout is the better answer to
    // a Razorpay that has stopped responding.
    signal: AbortSignal.timeout(15_000),
  });

  const text = await response.text();
  if (!response.ok) {
    throw new RazorpayError(`Razorpay ${path} → ${response.status}`, response.status, text);
  }
  return JSON.parse(text) as T;
}

export type MagicCartItem = {
  id: number;
  quantity: number;
  product_id: number;
  variant_id: number;
  /** Line attributes: custom artwork URL, the gift marker. */
  properties: Record<string, string>;
};

/** Step 1: a checkout id for a cart that already exists in Shopify. */
export async function createMagicCheckoutId(cart: {
  token: string;
  note: string | null;
  /** Cart attributes; Razorpay copies them onto the Shopify order. */
  attributes: Record<string, string>;
  items: MagicCartItem[];
}): Promise<string> {
  const result = await post<{ shopify_checkout_id?: string }>(
    "/v1/magic/checkout/shopify",
    {
      cart: {
        token: cart.token,
        note: cart.note,
        attributes: cart.attributes,
        item_count: cart.items.reduce((sum, item) => sum + item.quantity, 0),
        items: cart.items,
      },
    },
  );

  if (!result.shopify_checkout_id) {
    throw new RazorpayError("No shopify_checkout_id", 200, JSON.stringify(result));
  }
  return result.shopify_checkout_id;
}

/**
 * Attribution context for step 2, in the guide's formats. All optional.
 *
 * Razorpay only uses these for its own Meta / GA4 reporting, which is switched
 * OFF for this store on purpose: the site reports Purchase itself from
 * /checkout/complete, and a second report would double-count.
 */
export type MagicAnalytics = {
  /** Raw `_ga` cookie, e.g. "GA1.1.123.456". */
  gaId?: string;
  /** `{ "_ga_XXXX": "<raw cookie value>" }`. */
  gaSessionIds?: Record<string, string>;
  fbp?: string;
  fbc?: string;
  sourceUrl?: string;
  landingPageUrl?: string;
  userAgent?: string;
  utm?: Partial<Record<"utm_source" | "utm_medium" | "utm_campaign" | "utm_content" | "utm_term", string>>;
};

/** Step 2: the Razorpay order id the SDK opens. */
export async function createMagicOrderId(
  checkoutId: string,
  analytics?: MagicAnalytics,
): Promise<string> {
  const body: Record<string, unknown> = { shopify_checkout_id: checkoutId };

  if (analytics) {
    const fb = { fbp: analytics.fbp ?? "", fbc: analytics.fbc ?? "" };
    if (analytics.gaId) body.ga_id = analytics.gaId;
    body.fb_analytics = { ...fb, event_source_url: analytics.sourceUrl };
    body.utm_parameters = {
      landing_page_url: analytics.landingPageUrl ?? analytics.sourceUrl,
      user_agent: analytics.userAgent,
      ...analytics.utm,
    };
    body.analytics = {
      fb_analytics: fb,
      ...(analytics.gaId
        ? { ga4: { client_id: analytics.gaId, session_ids: analytics.gaSessionIds ?? {} } }
        : {}),
      source_url: analytics.sourceUrl,
    };
  }

  // The guide sends these two headers on this call only.
  const result = await post<{ order_id?: string }>("/v1/magic/order/shopify", body, {
    Accept: "*/*",
    Origin: "https://api.razorpay.com",
  });
  if (!result.order_id) {
    throw new RazorpayError("No order_id", 200, JSON.stringify(result));
  }
  return result.order_id;
}

/** What `complete` returns. Amounts are in paise. */
export type MagicCompletion = {
  id: number;
  /** Shopify's display number, e.g. "#1003". */
  order_id: string;
  payment_id: string;
  payment_method?: string;
  total_amount: number;
  shipping_fee?: number;
  cod_fee?: number;
  promotions?: { code?: string; type?: string; value?: number }[];
  order_status_url?: string;
};

/** Step 5: Razorpay creates the order in Shopify. */
export async function completeMagicCheckout(
  paymentId: string,
  orderId: string,
): Promise<MagicCompletion> {
  return post<MagicCompletion>("/v1/1cc/shopify/complete", {
    razorpay_payment_id: paymentId,
    razorpay_order_id: orderId,
  });
}

/**
 * Razorpay's standard payment signature: HMAC-SHA256 of `order_id|payment_id`
 * keyed with the Key Secret. Only a party holding the secret can produce it, so
 * a match means Razorpay itself vouched for this payment on this order.
 */
export function verifyPaymentSignature(
  orderId: string,
  paymentId: string,
  signature: string,
): boolean {
  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!secret || !signature) return false;

  const expected = createHmac("sha256", secret)
    .update(`${orderId}|${paymentId}`)
    .digest();

  let given: Buffer;
  try {
    given = Buffer.from(signature, "hex");
  } catch {
    return false;
  }
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/**
 * The guide's error table: "verify payment status before complete checkout".
 * A standard, key-and-secret authenticated read of the payment, so it does not
 * depend on the Magic store link. Returns null when it cannot be read.
 */
export type RazorpayPayment = {
  order_id: string | null;
  status: string;
  method: string;
  /** The shopper's, as given at checkout. Server-only: hashed for Meta's Conversions API, never logged or sent to the browser. */
  email?: string | null;
  contact?: string | null;
};

export async function fetchPayment(paymentId: string): Promise<RazorpayPayment | null> {
  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!secret) return null;
  try {
    const response = await fetch(`${BASE}/v1/payments/${encodeURIComponent(paymentId)}`, {
      headers: {
        Authorization: `Basic ${Buffer.from(`${keyId()}:${secret}`).toString("base64")}`,
        Accept: "application/json",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      console.error(`Razorpay payment read ${paymentId} → ${response.status}`);
      return null;
    }
    return (await response.json()) as RazorpayPayment;
  } catch (error) {
    console.error(`Razorpay payment read ${paymentId} failed`, error);
    return null;
  }
}

/**
 * The payments made against a Razorpay order, newest first. For when the SDK's
 * handler hands back an order id without a payment id (how Magic reports a
 * cash on delivery order is not documented), so `complete` still gets the
 * payment it needs. `null` when Razorpay cannot be read.
 */
export async function fetchOrderPayments(
  orderId: string,
): Promise<{ id: string; status: string; method: string }[] | null> {
  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!secret) return null;
  try {
    const response = await fetch(`${BASE}/v1/orders/${encodeURIComponent(orderId)}/payments`, {
      headers: {
        Authorization: `Basic ${Buffer.from(`${keyId()}:${secret}`).toString("base64")}`,
        Accept: "application/json",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      console.error(`Razorpay order payments read ${orderId} → ${response.status}`);
      return null;
    }
    const body = (await response.json()) as {
      items?: { id: string; status: string; method: string; created_at: number }[];
    };
    return (body.items ?? []).sort((a, b) => b.created_at - a.created_at);
  } catch (error) {
    console.error(`Razorpay order payments read ${orderId} failed`, error);
    return null;
  }
}

/**
 * Every phone number a Magic Checkout order was placed with: the shopper's
 * contact and the one on each address. Used only to check a number someone
 * typed into the order lookup; never logged or sent to the browser. `null`
 * when Razorpay cannot be read.
 */
export async function fetchOrderPhones(orderId: string): Promise<string[] | null> {
  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!secret) return null;
  try {
    const response = await fetch(`${BASE}/v1/orders/${encodeURIComponent(orderId)}`, {
      headers: {
        Authorization: `Basic ${Buffer.from(`${keyId()}:${secret}`).toString("base64")}`,
        Accept: "application/json",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      console.error(`Razorpay order read ${orderId} → ${response.status}`);
      return null;
    }
    const body = (await response.json()) as {
      customer_details?: {
        contact?: string | null;
        shipping_address?: { contact?: string | null } | null;
        billing_address?: { contact?: string | null } | null;
      } | null;
    };
    const details = body.customer_details;
    return [
      details?.contact,
      details?.shipping_address?.contact,
      details?.billing_address?.contact,
    ].filter((phone): phone is string => typeof phone === "string" && phone.length > 0);
  } catch (error) {
    console.error(`Razorpay order read ${orderId} failed`, error);
    return null;
  }
}

/**
 * `order_` / `pay_` + alphanumerics. The guide says 14 characters; not enforced,
 * because these are checked after the shopper has paid, and a rejected id then
 * means a paid order nobody creates.
 */
export const isRazorpayOrderId = (value: unknown): value is string =>
  typeof value === "string" && /^order_[A-Za-z0-9]{6,40}$/.test(value);
export const isRazorpayPaymentId = (value: unknown): value is string =>
  typeof value === "string" && /^pay_[A-Za-z0-9]{6,40}$/.test(value);
