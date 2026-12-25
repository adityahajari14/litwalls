import Image from "next/image";

import { PhotoPrintPaper } from "@/components/custom/photo-print-paper";
import { drawEdit, printPreviewSize, type ArtworkEdit, type Size } from "@/lib/artwork-edit";
import { cn } from "@/lib/cn";
import type { CustomProductKind, PhotoPrintFormat } from "@/lib/custom-products";

import styles from "./print-preview.module.css";

type Preview = Size & { src: string };

// All three paper sizes share one scale in the tabletop scene.
const TABLETOP_WIDTH_MM = 260;

export function createPrintPreview(
  image: HTMLImageElement,
  size: Size,
  edit: ArtworkEdit,
  ratio: number,
): Preview | null {
  const canvas = document.createElement("canvas");
  const { width, height } = printPreviewSize(ratio);
  canvas.width = width;
  canvas.height = height;

  try {
    const context = canvas.getContext("2d");
    if (!context) return null;
    drawEdit(context, image, size, edit, ratio, { width, height });
    const src = canvas.toDataURL("image/jpeg", 0.92);
    return src.startsWith("data:image/jpeg;") ? { src, width, height } : null;
  } catch {
    return null;
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

export function PrintPreview({
  preview,
  kind,
  ratio,
  panels = 1,
  photoPrint,
  noBorder = false,
}: {
  preview: Preview;
  kind: CustomProductKind;
  ratio: number;
  panels?: number;
  photoPrint?: PhotoPrintFormat;
  noBorder?: boolean;
}) {
  const scene = photoPrint ? "table-preview" : "wall-preview";

  return (
    <figure>
      <div
        className={cn(styles.scene, photoPrint ? styles.tabletop : styles[kind], noBorder && styles.noBorder)}
        role="img"
        aria-label={
          photoPrint
            ? "Your artwork on a photo print on a tabletop"
            : panels > 1
              ? `Your artwork across ${panels} posters on a wall`
              : "Your artwork on a poster on a wall"
        }
      >
        <Image
          src={`/brand/custom-print-mockups/${scene}.webp`}
          alt=""
          fill
          sizes="(min-width: 1024px) 46rem, 100vw"
          className="object-cover"
        />
        <div
          className={styles.mount}
          data-clarity-mask="true"
          style={photoPrint ? { width: `${(photoPrint.widthMm / TABLETOP_WIDTH_MM) * 100}%` } : undefined}
        >
          {photoPrint ? (
            <PhotoPrintPaper format={photoPrint} className={styles.photoPaper}>
              <Image
                src={preview.src}
                alt=""
                width={preview.width}
                height={preview.height}
                unoptimized
                className="block size-full"
              />
            </PhotoPrintPaper>
          ) : Array.from({ length: panels }, (_, index) => (
            <div key={index} className={styles.paper}>
              <div className={styles.artwork} style={{ aspectRatio: ratio / panels }}>
                <Image
                  src={preview.src}
                  alt=""
                  width={preview.width}
                  height={preview.height}
                  unoptimized
                  className={styles.crop}
                  style={{ width: `${panels * 100}%`, left: `${index * -100}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
      <figcaption className="mt-2 text-xs text-ink-600">
        {photoPrint
          ? `Tabletop preview · ${photoPrint.label} · One print shown`
          : "Wall preview. Scale is illustrative."}
      </figcaption>
    </figure>
  );
}
