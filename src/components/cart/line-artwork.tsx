"use client";

import { useState } from "react";

import { PanelGuides } from "@/components/custom/artwork-editor";
import { PhotoPrintPaper } from "@/components/custom/photo-print-paper";
import { ArrowRightIcon, ImageIcon } from "@/components/icons";
import { artworkThumbnail } from "@/lib/artwork-thumbnail";
import {
  customProductConfig,
  isPhotoSet,
  photoPrintFormatFor,
  printAspectFor,
} from "@/lib/custom-products";
import { giftPhotos, isGiftLine } from "@/lib/offers";
import { SIZE_OPTION, type CartLine } from "@/lib/shopify/types";
import styles from "./cart-drawer.module.css";

/** What a cart line prints from, and how. Null for a line with no artwork. */
export function lineArtwork(line: CartLine) {
  if (isGiftLine(line)) return null;
  const photos = giftPhotos(line);
  const config = customProductConfig(line.merchandise.product.handle);
  if (photos.length === 0 || !config) return null;

  const selections = Object.fromEntries(
    line.merchandise.selectedOptions.map((option) => [option.name, option.value]),
  );
  const aspect = printAspectFor(config, selections);
  const set = isPhotoSet(config);

  return {
    config,
    photos,
    ratio: aspect ? aspect.width / aspect.height : 4 / 5,
    panels: config.splitPanels ?? 1,
    format: photoPrintFormatFor(config, selections),
    size: selections[SIZE_OPTION] ?? "",
    noun: set ? "photo" : config.splitPanels ? "split poster" : "poster",
  };
}

/**
 * A custom print's artwork, opened from its cart line: a large preview of
 * exactly what will be printed, a photo at a time for a set.
 */
export function LineArtwork({
  line,
  onClose,
}: {
  line: CartLine;
  onClose: () => void;
}) {
  const art = lineArtwork(line);
  return art ? <PreviewArtwork art={art} onClose={onClose} /> : null;
}

type Art = NonNullable<ReturnType<typeof lineArtwork>>;

function PreviewArtwork({ art, onClose }: { art: Art; onClose: () => void }) {
  const [index, setIndex] = useState(0);
  const count = art.photos.length;
  const shown = art.photos[Math.min(index, count - 1)];
  const wide = art.ratio > 1;

  // The file is already the print's shape; a "Crop" note means the browser
  // couldn't bake the crop in, so the whole image is shown rather than a guess.
  const image = (
    // Resized by Shopify's CDN, at about the drawer's width on a sharp screen.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={artworkThumbnail(shown.url, 1000)}
      alt={count > 1 ? `Photo ${index + 1} of ${count}` : "Your artwork as it will be printed"}
      className={shown.crop ? "size-full object-contain" : "size-full object-cover"}
    />
  );

  return (
    <div className={styles.giftPanel}>
      <p className={styles.giftEditorTitle}>
        <ImageIcon className="size-3.5" aria-hidden="true" />
        {count > 1 ? `Photo ${index + 1} of ${count}` : `Your ${art.noun}`}
        {art.size ? <span className={styles.artSize}>{art.size}</span> : null}
      </p>

      <div className={styles.artPreview} data-clarity-mask="true" data-wide={wide || undefined}>
        {art.format ? (
          <PhotoPrintPaper format={art.format} className={styles.artPaper}>
            {image}
          </PhotoPrintPaper>
        ) : (
          <div className={styles.artPaper} style={{ aspectRatio: art.ratio }}>
            {image}
            <PanelGuides panels={art.panels} />
          </div>
        )}
      </div>

      <p className={styles.rewardNotice}>
        {shown.crop
          ? "We'll crop this the way you framed it."
          : art.panels > 1
            ? `Exactly what we print, across ${art.panels} panels.`
            : "Exactly what we print."}
      </p>

      <div className={styles.giftActions}>
        {count > 1 ? (
          <div className={styles.artPager} role="group" aria-label="Browse photos">
            <button
              type="button"
              className={styles.offerApply}
              disabled={index === 0}
              onClick={() => setIndex(index - 1)}
              aria-label="Previous photo"
            >
              <ArrowRightIcon className="size-3.5 rotate-180" aria-hidden="true" />
            </button>
            <span aria-live="polite">
              {index + 1} / {count}
            </span>
            <button
              type="button"
              className={styles.offerApply}
              disabled={index >= count - 1}
              onClick={() => setIndex(index + 1)}
              aria-label="Next photo"
            >
              <ArrowRightIcon className="size-3.5" aria-hidden="true" />
            </button>
          </div>
        ) : null}
        <button type="button" className={styles.giftCancel} onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}
