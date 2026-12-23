import {
  customProductConfig,
  isPhotoSet,
  printAspectFor,
} from "@/lib/custom-products";
import { isGiftLine } from "@/lib/offers";
import { SIZE_OPTION, type CartLine, type Money } from "@/lib/shopify/types";

/** One size a cart line could be switched to. */
export type SizeChoice = {
  variantId: string;
  /** The Size option's value, e.g. "A4". */
  size: string;
  price: Money;
  current: boolean;
  /** Why it can't be picked, in a few words, or null when it can. */
  unavailable: string | null;
};

/**
 * Two print shapes count as the same within this much: A5, A4 and A3 differ
 * by well under 1%, 13" × 19" by about 3%.
 */
const SAME_SHAPE = 0.01;

/**
 * The sizes a cart line can be switched to, in the product's own order, or
 * null when its size can't change there. The one rule for both the drawer's
 * menu and the server that carries the change out (changeLineSize).
 *
 * - Only the Size option changes; anything else on the variant stays.
 * - A custom print keeps the customer's artwork, which was cropped to the
 *   paper's shape, so only sizes of that same shape are open. A photo set
 *   (Retro Prints, Mini Pocket Prints) is left alone: its photos were cropped
 *   to the print, and its pack size is how many photos it has.
 * - The free gift is not the customer's to resize.
 */
export function sizeChoices(line: CartLine): SizeChoice[] | null {
  if (isGiftLine(line)) return null;

  const { merchandise } = line;
  const size = merchandise.selectedOptions.find((option) => option.name === SIZE_OPTION)?.value;
  if (!size) return null;

  const config = customProductConfig(merchandise.product.handle);
  if (config && isPhotoSet(config)) return null;

  const shape = (options: { name: string; value: string }[]) => {
    if (!config) return null;
    const aspect = printAspectFor(
      config,
      Object.fromEntries(options.map((option) => [option.name, option.value])),
    );
    return aspect ? aspect.width / aspect.height : null;
  };
  const currentShape = shape(merchandise.selectedOptions);
  const others = merchandise.selectedOptions.filter((option) => option.name !== SIZE_OPTION);

  const choices: SizeChoice[] = [];
  for (const variant of merchandise.product.variants.nodes) {
    const sameOtherwise = others.every((option) =>
      variant.selectedOptions.some(
        (entry) => entry.name === option.name && entry.value === option.value,
      ),
    );
    const value = variant.selectedOptions.find((option) => option.name === SIZE_OPTION)?.value;
    if (!sameOtherwise || !value) continue;

    const current = variant.id === merchandise.id;
    let unavailable: string | null = null;
    if (!current && !variant.availableForSale) {
      unavailable = "sold out";
    } else if (!current && config) {
      const next = shape(variant.selectedOptions);
      if (next === null || currentShape === null || Math.abs(next - currentShape) / currentShape > SAME_SHAPE) {
        unavailable = "needs a new upload";
      }
    }

    choices.push({ variantId: variant.id, size: value, price: variant.price, current, unavailable });
  }

  // Worth a menu only if there is somewhere else to go.
  return choices.some((choice) => !choice.current && !choice.unavailable) ? choices : null;
}

/** The variant's other options, e.g. a split set's "Set of 3", without its size. */
export function otherOptionsLabel(line: CartLine): string | null {
  const rest = line.merchandise.selectedOptions
    .filter((option) => option.name !== SIZE_OPTION)
    .map((option) => option.value);
  return rest.length > 0 ? rest.join(" / ") : null;
}
