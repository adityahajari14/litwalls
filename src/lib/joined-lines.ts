/**
 * Several cart lines of one size, joined into one for Razorpay.
 *
 * Razorpay's coupon engine gives a bundle's free posters once per line, so a
 * size that sits on several lines (four custom split sets, say) is discounted
 * several times over. As one line it is priced right. What each line was is
 * written on the joined one, in words that also make sense to whoever reads
 * the order in Shopify:
 *
 *   Print 1 copies: 2 · Print 1 Artwork: https://…
 *   Print 2 copies: 1 · Print 2 Artwork: https://… · Print 2 Border: No border
 *
 * Studio takes the line apart again to print it (its `lib/orders/extract.ts`),
 * and its `check:drift` compares these two words.
 */
export const JOINED_PREFIX = "Print";
export const JOINED_COPIES = "copies";
const JOINED_KEY = new RegExp(`^(_?)${JOINED_PREFIX} (\\d+) (.+)$`);

type Part = { quantity: number; attributes: { key: string; value: string | null }[] };

/** One line's worth of properties for all of `parts`. */
export function joinParts(
  parts: { quantity: number; properties: Record<string, string> }[],
): Record<string, string> {
  const joined: Record<string, string> = {};
  parts.forEach(({ quantity, properties }, index) => {
    const prefix = `${JOINED_PREFIX} ${index + 1}`;
    joined[`${prefix} ${JOINED_COPIES}`] = String(quantity);
    for (const [key, value] of Object.entries(properties)) {
      // A leading underscore hides a property from the customer, so it stays first.
      joined[key.startsWith("_") ? `_${prefix} ${key.slice(1)}` : `${prefix} ${key}`] = value;
    }
  });
  return joined;
}

/**
 * What was written on a joined line, as one string, or null for an ordinary
 * line. An order can hold one joined line twice, its paid and its free copies
 * apart, each with all the notes: read lines with the same string once.
 */
export function joinedNotes(attributes: Part["attributes"]): string | null {
  const notes = attributes.filter(({ key }) => JOINED_KEY.test(key));
  return notes.length > 0 ? JSON.stringify(notes.map(({ key, value }) => [key, value]).sort()) : null;
}

/** The parts of an order line: what was joined, or the line itself. */
export function partsOf({ quantity, attributes }: Part): Part[] {
  const parts = new Map<number, Part>();

  for (const { key, value } of attributes) {
    const match = key.match(JOINED_KEY);
    if (!match) continue;
    const number = Number(match[2]);
    const part = parts.get(number) ?? { quantity: 0, attributes: [] };
    if (match[3] === JOINED_COPIES) part.quantity = Number(value) || 0;
    else part.attributes.push({ key: match[1] + match[3], value });
    parts.set(number, part);
  }

  return parts.size > 0
    ? [...parts].sort(([a], [b]) => a - b).map(([, part]) => part)
    : [{ quantity, attributes }];
}
