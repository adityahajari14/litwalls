import { cartKey } from "@/lib/checkout/cart-key";
import { razorpayApiConfigured } from "@/lib/checkout/razorpay-api";
import { logRazorpayFailure, registerCart } from "@/lib/checkout/razorpay-order";
import { cartForBrowser } from "@/lib/gift-code";
import { giftNeedsPhotos, isGiftLine, qualifiesForGift } from "@/lib/offers";
import { discountsSettled, getCart } from "@/lib/shopify/cart";

/**
 * Registers the cart with Razorpay while the shopper is still reading it, so
 * only the order is left to make when they tap Checkout. No order is made here:
 * those show up in Razorpay as unpaid (see registerCart and createOrder).
 *
 * It only ever reads the cart. One that checkout would first have to change (a
 * gift without its photos, codes out of step) is answered with "not ready",
 * and the tap takes the full path in razorpay-actions.ts instead.
 *
 * A route rather than a Server Action because Next.js runs a visitor's actions
 * one at a time: a quantity change would have to wait for this to finish.
 */
export async function POST() {
  const notReady = Response.json({ ok: false });
  if (!razorpayApiConfigured()) return notReady;

  try {
    const cart = await getCart();
    if (!cart) return notReady;

    const shown = cartForBrowser(cart);
    const unearnedGift = cart.lines.nodes.some(isGiftLine) && !qualifiesForGift(shown);
    if (unearnedGift || giftNeedsPhotos(cart) || !discountsSettled(cart)) return notReady;

    const registered = await registerCart(cart);
    return registered.ok
      ? Response.json({ ...registered, cartKey: cartKey(shown) })
      : notReady;
  } catch (error) {
    logRazorpayFailure(error);
    return notReady;
  }
}
