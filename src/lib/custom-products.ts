import { PRINT_SIZES } from "@/lib/custom-poster";

/**
 * Catalogue of the customer-upload products, and what a customer chooses
 * before uploading.
 *
 * Every entry here is a REAL Shopify product with real variants — the site's
 * one long-standing custom-poster bug was a `sizeId` that only ever changed a
 * display label, never which Shopify variant (and therefore price) actually
 * got added to the cart. This config exists so that never happens again: an
 * axis's `values[].value` must match a real Shopify option value exactly,
 * because `variantForOptions` (src/lib/shopify/types.ts) looks a variant up
 * by that exact string.
 */

export type OptionValue = {
  /** Must equal the Shopify variant option value exactly. */
  value: string;
  /** Shown under the button, e.g. "148 × 210 mm". Display only. */
  detail?: string;
  /** Pixel floor at ~250dpi, only present when this value affects print size. */
  minWidth?: number;
  minHeight?: number;
  photoPrint?: PhotoPrintFormat;
};

export type OptionAxis = {
  /** Must equal the Shopify product option name exactly ("Size" or "Quantity"). */
  name: string;
  values: OptionValue[];
};

export type CustomProductKind = "poster" | "split" | "retro" | "mini";

export type PhotoPrintFormat = {
  label: string;
  widthMm: number;
  heightMm: number;
  /** Border insets as fractions of the paper width. */
  border: { side: number; top: number; bottom: number };
};

export type CustomProductConfig = {
  kind: CustomProductKind;
  handle: string;
  /** Heading shown on the upload page. */
  label: string;
  /** One line under the heading. */
  tagline: string;
  /** The product's real Shopify options, 1 or 2 of them. */
  axes: OptionAxis[];
  /** Which axis's selected value carries the resolution requirement, if any varies it. */
  sizingAxis?: string;
  /** Fixed resolution requirement, for a product whose size never varies (Mini Pocket Prints). */
  fixedResolution?: { minWidth: number; minHeight: number };
  fixedPhotoPrint?: PhotoPrintFormat;
  /**
   * The customer uploads ONE image spanning this many panels side by side —
   * only set for the split poster. Widens the resolution requirement instead
   * of checking a single sheet: see `resolutionRequirementFor`.
   */
  splitPanels?: number;
};

const SIZE_AXIS_FROM_PRINT_SIZES: OptionAxis = {
  name: "Size",
  values: PRINT_SIZES.map((size) => ({
    value: size.label,
    detail: size.mm,
    minWidth: size.minWidth,
    minHeight: size.minHeight,
  })),
};

// The original classic Retro Prints template has a square artwork window.
const RETRO_BORDER = { side: 0.0435, top: 0.045, bottom: 0.242 };
const MINI_POCKET_WIDTH_MM = 63.5;

export const CUSTOM_PRODUCTS: CustomProductConfig[] = [
  {
    kind: "poster",
    handle: "custom-poster",
    label: "Custom Poster",
    tagline: "Your image, our paper.",
    axes: [SIZE_AXIS_FROM_PRINT_SIZES],
    sizingAxis: "Size",
  },
  {
    kind: "split",
    handle: "custom-split-poster",
    label: "Custom Split Poster",
    tagline: "One image, split across three panels.",
    splitPanels: 3,
    sizingAxis: "Size",
    axes: [
      {
        name: "Size",
        // No A5 — three 148mm-wide panels is not a poster set. Each panel is
        // a full sheet at the size shown, same as every split product in the
        // catalogue.
        values: PRINT_SIZES.filter((size) => size.id !== "A5").map((size) => ({
          value: size.label,
          detail: `3 × (${size.mm})`,
          minWidth: size.minWidth,
          minHeight: size.minHeight,
        })),
      },
    ],
  },
  {
    kind: "retro",
    handle: "retro-prints",
    label: "Retro Prints",
    tagline: "Your photos, printed retro-print style.",
    sizingAxis: "Size",
    axes: [
      {
        name: "Size",
        values: [
          {
            value: '3.5" × 4.2"', detail: "89 × 107 mm", minWidth: 875, minHeight: 1050,
            photoPrint: { label: "3.5″ × 4.2″", widthMm: 88.9, heightMm: 106.68, border: RETRO_BORDER },
          },
          {
            value: "A6", detail: "105 × 148 mm", minWidth: 1033, minHeight: 1457,
            photoPrint: { label: "A6 · 105 × 148 mm", widthMm: 105, heightMm: 148, border: RETRO_BORDER },
          },
        ],
      },
      {
        name: "Quantity",
        values: [{ value: "Set of 5" }, { value: "Set of 10" }],
      },
    ],
  },
  {
    kind: "mini",
    handle: "mini-pocket-prints-pack-of-5",
    label: "Mini Pocket Prints",
    tagline: "Your photos, wallet-sized.",
    // Fixed 2.5" × 3.5" — not a Shopify option, since it never varies.
    fixedResolution: { minWidth: 625, minHeight: 875 },
    fixedPhotoPrint: {
      label: "2.5″ × 3.5″",
      widthMm: MINI_POCKET_WIDTH_MM,
      heightMm: 88.9,
      // The gallery mockups show a bottom border of about 14 mm at this sheet size.
      border: {
        side: 3 / MINI_POCKET_WIDTH_MM,
        top: 3 / MINI_POCKET_WIDTH_MM,
        bottom: 14 / MINI_POCKET_WIDTH_MM,
      },
    },
    axes: [
      {
        name: "Quantity",
        values: [{ value: "Set of 5" }, { value: "Set of 10" }],
      },
    ],
  },
];

export function customProductConfig(handle: string): CustomProductConfig | null {
  return CUSTOM_PRODUCTS.find((product) => product.handle === handle) ?? null;
}

function selectedSize(config: CustomProductConfig, selections: Record<string, string>) {
  const name = config.sizingAxis;
  if (!name) return undefined;

  return config.axes.find((axis) => axis.name === name)?.values.find(
    (option) => option.value === selections[name],
  );
}

export function photoPrintFormatFor(config: CustomProductConfig, selections: Record<string, string>) {
  return config.fixedPhotoPrint ?? selectedSize(config, selections)?.photoPrint;
}

/**
 * The pixel floor for the customer's current selections, or null when this
 * product has neither a sizing axis nor a fixed one (never happens today,
 * but a config without either is a config with no resolution check).
 *
 * A split product's requirement is widened rather than taken as-is: the
 * customer uploads one image spanning `splitPanels` panels side by side, so
 * the short edge must cover all of them while the long edge stays a single
 * panel's. `resolutionFor` (custom-poster.ts) is orientation-agnostic, so
 * which field below is named min-width vs min-height doesn't matter — only
 * the pair of numbers does.
 */
export function resolutionRequirementFor(
  config: CustomProductConfig,
  selections: Record<string, string>,
): { minWidth: number; minHeight: number } | null {
  let base: { minWidth: number; minHeight: number } | null = null;

  if (config.fixedResolution) {
    base = config.fixedResolution;
  } else {
    const value = selectedSize(config, selections);
    if (value?.minWidth && value?.minHeight) {
      base = { minWidth: value.minWidth, minHeight: value.minHeight };
    }
  }

  if (!base) return null;
  if (!config.splitPanels) return base;

  const panelLong = Math.max(base.minWidth, base.minHeight);
  const panelShort = Math.min(base.minWidth, base.minHeight);
  return { minWidth: panelLong, minHeight: panelShort * config.splitPanels };
}

/**
 * The shape of the artwork area, in display orientation. For photo prints the
 * crop fills the window inside the white paper borders.
 *
 * `resolutionRequirementFor` above is deliberately orientation-agnostic — it
 * only cares whether an image has enough pixels — but the upload preview has
 * to show the customer the real frame, so this one is not.
 *
 * Posters are portrait. A split product is `splitPanels` portrait panels hung
 * side by side, so the whole piece is that many times as wide as one panel and
 * one panel tall — a landscape frame, which is precisely the thing a customer
 * uploading a portrait photo needs to see before they pay.
 *
 * Returns null when the size is unknown, and the preview falls back to its
 * default frame rather than inventing a crop.
 */
export function printAspectFor(
  config: CustomProductConfig,
  selections: Record<string, string>,
): { width: number; height: number } | null {
  const photo = photoPrintFormatFor(config, selections);
  if (photo) {
    return {
      width: photo.widthMm * (1 - 2 * photo.border.side),
      height: photo.heightMm - photo.widthMm * (photo.border.top + photo.border.bottom),
    };
  }

  const requirement = resolutionRequirementFor(config, selections);
  if (!requirement) return null;

  const long = Math.max(requirement.minWidth, requirement.minHeight);
  const short = Math.min(requirement.minWidth, requirement.minHeight);

  // A split requirement is already "one panel's long edge × the short edge
  // times the panel count", so its longer number is the full width of the
  // hung piece and its shorter one is the height — landscape. A single poster
  // is the other way round: portrait, short edge across.
  return config.splitPanels
    ? { width: long, height: short }
    : { width: short, height: long };
}

/** True once every axis has a selection. */
export function selectionsComplete(
  config: CustomProductConfig,
  selections: Record<string, string>,
): boolean {
  return config.axes.every((axis) => Boolean(selections[axis.name]));
}

/**
 * Photos the customer uploads for these selections: one for each print in a
 * photo set ("Set of 10" → 10), one for a poster.
 *
 * Read from the real option value rather than stored separately, so the count
 * can never disagree with what the variant is: the server checks it the same
 * way (addCustomUpload).
 */
export function photoCountFor(
  config: CustomProductConfig,
  selections: Record<string, string>,
): number {
  if (!isPhotoSet(config)) return 1;
  return setSize(selections.Quantity) ?? 1;
}

/* ------------------------------------------------------------ photo packs */

/** Retro Prints and Mini Pocket Prints: packs printed from one photo per print. */
export function isPhotoSet(config: CustomProductConfig): boolean {
  return config.kind === "retro" || config.kind === "mini";
}

/**
 * Products where several images can be added in one go, each becoming its own
 * print at the size picked: the Custom Poster, and the Custom Split Poster (an
 * image each, every one printed across its three panels).
 */
export function takesManyImages(config: CustomProductConfig): boolean {
  return config.kind === "poster" || config.kind === "split";
}

/** Most posters one add to cart can take. */
export const MAX_POSTERS = 10;

/** The option the pack size lives in, on a photo set. */
export const PACK_AXIS = "Quantity";

/** Most photos one visit to the page can take: three packs of ten. */
export const MAX_SET_PHOTOS = 30;

/** Most copies of each print one add to cart can ask for. */
export const MAX_SET_COPIES = 10;

/** Most copies of a poster one add to cart can ask for. */
export const MAX_POSTER_COPIES = 99;

/** "Set of 10" → 10. */
export function setSize(value: string | undefined): number | null {
  const match = value?.match(/^Set of (\d+)$/);
  return match ? Number(match[1]) : null;
}

/** The Shopify option value for a pack of this many prints. */
export function setValue(size: number): string {
  return `Set of ${size}`;
}

/** What the customer reads: "Pack of 10", the word used across the site. */
export function packLabel(size: number): string {
  return `Pack of ${size}`;
}

/** The pack sizes this product's options offer, smallest first. */
export function packSizesFor(config: CustomProductConfig): number[] {
  const axis = config.axes.find((entry) => entry.name === PACK_AXIS);
  return (axis?.values ?? [])
    .map((entry) => setSize(entry.value))
    .filter((size): size is number => size !== null && size > 0)
    .sort((a, b) => a - b);
}

/** A pack that can be bought right now, at its real price. */
export type PackOption = { size: number; price: number };

export type PackPlan = {
  /** Pack sizes, biggest first: the photos fill them in that order. */
  packs: number[];
  /** Prints the packs hold together. */
  capacity: number;
  /** Price of one copy of every pack. */
  cost: number;
};

/**
 * The cheapest packs that hold at least `photos` prints, priced from the real
 * variants rather than any list here, so a price change in Shopify changes the
 * advice too. Ties go to fewer empty prints, then fewer packs.
 *
 * A pack only goes to print full, so a plan with room to spare is one the
 * customer still has photos to add to. Null when no pack is on sale.
 */
export function planPacks(photos: number, options: PackOption[]): PackPlan | null {
  const usable = options.filter(
    (option) => Number.isInteger(option.size) && option.size > 0 && Number.isFinite(option.price),
  );
  if (usable.length === 0) return null;

  // Whole paise, so two prices that are equal compare as equal.
  type Entry = { packs: number[]; capacity: number; paise: number };
  const better = (a: Entry, b: Entry) =>
    a.paise !== b.paise
      ? a.paise < b.paise
      : a.capacity !== b.capacity
        ? a.capacity < b.capacity
        : a.packs.length < b.packs.length;

  const target = Math.max(0, Math.floor(photos));
  // best[n]: the cheapest packs holding at least n prints. Price, room and
  // count all add up pack by pack, so the best for n is built from the best
  // for what is left once one pack is taken out.
  const best: Entry[] = [{ packs: [], capacity: 0, paise: 0 }];
  for (let n = 1; n <= target; n++) {
    let pick: Entry | null = null;
    for (const option of usable) {
      const rest = best[Math.max(0, n - option.size)];
      const entry = {
        packs: [...rest.packs, option.size],
        capacity: rest.capacity + option.size,
        paise: rest.paise + Math.round(option.price * 100),
      };
      if (!pick || better(entry, pick)) pick = entry;
    }
    best[n] = pick!;
  }

  const chosen = best[target];
  return {
    packs: [...chosen.packs].sort((a, b) => b - a),
    capacity: chosen.capacity,
    cost: chosen.paise / 100,
  };
}

/**
 * The most photos below `photos` that fill packs exactly, for "or remove 3 to
 * keep a Pack of 10". Null when there is no such number above nothing.
 */
export function trimPlan(
  photos: number,
  options: PackOption[],
): { remove: number; plan: PackPlan } | null {
  for (let keep = Math.floor(photos) - 1; keep > 0; keep--) {
    const plan = planPacks(keep, options);
    if (plan && plan.capacity === keep) return { remove: photos - keep, plan };
  }
  return null;
}

/** "Pack of 10 + Pack of 5": short, for beside a price. */
export function describePacks(packs: number[]): string {
  return packs.map(packLabel).join(" + ");
}

/** "2 Packs of 10 and a Pack of 5": for use inside a sentence. */
export function packsInWords(packs: number[]): string {
  const counts = new Map<number, number>();
  for (const size of packs) counts.set(size, (counts.get(size) ?? 0) + 1);
  const parts = [...counts].map(([size, count]) =>
    count === 1 ? `a ${packLabel(size)}` : `${count} Packs of ${size}`,
  );
  return parts.length > 1
    ? `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`
    : (parts[0] ?? "");
}
