import type { Cart } from "@/lib/shopify/types";

/**
 * Everything about a cart that decides what is ordered and what it costs, as
 * one string. A checkout prepared ahead is only used while this is unchanged.
 *
 * Attributes count: a border or a custom print's artwork changes the order
 * without changing the variant or the price. On the server, pass the cart
 * through cartForBrowser first, so both sides see the same codes.
 */
export function cartKey(cart: Cart): string {
  return JSON.stringify([
    cart.id,
    cart.cost.totalAmount.amount,
    cart.discountCodes.map(({ code, applicable }) => [code, applicable]),
    cart.lines.nodes.map((line) => [
      line.merchandise.id,
      line.quantity,
      line.attributes.map(({ key, value }) => [key, value]),
    ]),
  ]);
}
