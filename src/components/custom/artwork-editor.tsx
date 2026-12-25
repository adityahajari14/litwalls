"use client";

import Image from "next/image";
import { useEffect, useMemo, useRef } from "react";

import { PhotoPrintPaper } from "@/components/custom/photo-print-paper";
import { CheckIcon, RotateIcon } from "@/components/icons";
import {
  cropRect,
  DEFAULT_EDIT,
  drawEdit,
  isDefaultEdit,
  MAX_ZOOM,
  moveCrop,
  printPreviewSize,
  rotatedSize,
  turned,
  zoomed,
  type ArtworkEdit,
  type Size,
} from "@/lib/artwork-edit";
import { cn } from "@/lib/cn";
import type { PhotoPrintFormat } from "@/lib/custom-products";

import styles from "./artwork-editor.module.css";

type SetEdit = React.Dispatch<React.SetStateAction<ArtworkEdit>>;

const PREVIEW_EDGE = 1600;

function workingCopy(image: HTMLImageElement, size: Size): HTMLCanvasElement {
  const scale = Math.min(1, PREVIEW_EDGE / Math.max(size.width, size.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(size.width * scale));
  canvas.height = Math.max(1, Math.round(size.height * scale));
  canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas;
}

export function PanelGuides({ panels }: { panels: number }) {
  if (panels <= 1) return null;

  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0 grid"
      style={{ gridTemplateColumns: `repeat(${panels}, minmax(0, 1fr))` }}
    >
      {Array.from({ length: panels }, (_, index) => (
        <span key={index} className="border-white/90 not-first:border-l-2" />
      ))}
    </div>
  );
}

export function ArtworkEditor({
  image,
  imageUrl,
  size,
  sizeLabel,
  edit,
  setEdit,
  ratio,
  panels = 1,
  photoPrint,
  onConfirm,
  confirmLabel,
}: {
  image: HTMLImageElement;
  imageUrl: string;
  size: Size;
  sizeLabel: string;
  edit: ArtworkEdit;
  setEdit: SetEdit;
  ratio: number;
  panels?: number;
  photoPrint?: PhotoPrintFormat;
  onConfirm: () => void;
  /** What the confirm button says. "Confirm crop" unless given. */
  confirmLabel?: string;
}) {
  const original = rotatedSize(size, edit.rotation);
  const sourceRatio = original.width / original.height;
  const crop = cropRect(size, edit, ratio);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const workingImage = useMemo(() => workingCopy(image, size), [image, size]);
  const pointers = useRef(new Map<number, { x: number; y: number }>());

  const { width: outputWidth, height: outputHeight } = printPreviewSize(ratio);
  const paperRatio = photoPrint ? photoPrint.widthMm / photoPrint.heightMm : ratio;
  const croppedStyle = { maxWidth: `calc(var(--preview-height) * ${paperRatio})` };
  const croppedArtwork = (
    <canvas
      ref={canvasRef}
      width={outputWidth}
      height={outputHeight}
      role="img"
      aria-label="Live print crop"
      className="block size-full"
    />
  );

  useEffect(() => {
    const context = canvasRef.current?.getContext("2d");
    if (context) {
      drawEdit(context, workingImage, size, edit, ratio, {
        width: outputWidth,
        height: outputHeight,
      });
    }
  }, [workingImage, size, edit, ratio, outputWidth, outputHeight]);

  function movePointer(event: React.PointerEvent<HTMLDivElement>) {
    const last = pointers.current.get(event.pointerId);
    if (!last) return;

    const next = { x: event.clientX, y: event.clientY };
    const other = [...pointers.current.entries()].find(([id]) => id !== event.pointerId)?.[1];
    pointers.current.set(event.pointerId, next);

    if (other) {
      const before = Math.hypot(last.x - other.x, last.y - other.y);
      const after = Math.hypot(next.x - other.x, next.y - other.y);
      if (before > 0) {
        const factor = after / before;
        setEdit((previous) => zoomed(size, previous, ratio, previous.zoom * factor));
      }
      return;
    }

    const perPixel = original.width / event.currentTarget.getBoundingClientRect().width;
    const dx = (next.x - last.x) * perPixel;
    const dy = (next.y - last.y) * perPixel;
    setEdit((previous) => moveCrop(size, previous, ratio, dx, dy));
  }

  function handleKeys(event: React.KeyboardEvent<HTMLDivElement>) {
    const offsets: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };
    const offset = offsets[event.key];

    if (offset) {
      event.preventDefault();
      setEdit((previous) => {
        const frame = cropRect(size, previous, ratio);
        return moveCrop(
          size,
          previous,
          ratio,
          frame.width * offset[0] * 0.03,
          frame.height * offset[1] * 0.03,
        );
      });
    }

    if (event.key === "+" || event.key === "=" || event.key === "-") {
      event.preventDefault();
      const factor = event.key === "-" ? 1 / 1.1 : 1.1;
      setEdit((previous) => zoomed(size, previous, ratio, previous.zoom * factor));
    }
  }

  return (
    <div className={styles.editor}>
      <p id="crop-instructions" className="mb-3 text-sm text-ink-600">
        Drag the crop frame to choose what prints. The dimmed area is trimmed away.
      </p>

      <div className={styles.comparison} data-clarity-mask="true">
        <figure className={styles.card}>
          <figcaption className={styles.caption}>
            <span>Original image</span>
            <span className="text-xs font-normal text-ink-600">Full photo</span>
          </figcaption>
          <div className={styles.originalStage}>
            <div
              role="group"
              aria-label="Crop frame. Use arrow keys to move it or the plus and minus keys to zoom."
              aria-describedby="crop-instructions"
              tabIndex={0}
              className={styles.original}
              style={{
                aspectRatio: sourceRatio,
                maxWidth: `calc(var(--stage-height) * ${sourceRatio})`,
              }}
              onKeyDown={handleKeys}
              onPointerDown={(event) => {
                if (event.button !== 0) return;
                event.currentTarget.setPointerCapture(event.pointerId);
                pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
              }}
              onPointerMove={movePointer}
              onLostPointerCapture={(event) => pointers.current.delete(event.pointerId)}
            >
              <Image
                src={imageUrl}
                width={size.width}
                height={size.height}
                alt=""
                unoptimized
                draggable={false}
                className={styles.source}
                style={{
                  width: `${(size.width / original.width) * 100}%`,
                  height: `${(size.height / original.height) * 100}%`,
                  transform: `translate(-50%, -50%) rotate(${edit.rotation}deg)`,
                }}
              />
              <div
                aria-hidden
                className={styles.frame}
                style={{
                  left: `${(crop.x / original.width) * 100}%`,
                  top: `${(crop.y / original.height) * 100}%`,
                  width: `${(crop.width / original.width) * 100}%`,
                  height: `${(crop.height / original.height) * 100}%`,
                }}
              >
                <PanelGuides panels={panels} />
              </div>
            </div>
          </div>
        </figure>

        <figure className={cn(styles.card, styles.previewCard)}>
          <figcaption className={styles.caption}>
            <span>After crop</span>
            <span className="text-xs font-normal text-ink-600">{sizeLabel}</span>
          </figcaption>
          <div className={styles.previewStage}>
            {photoPrint ? (
              <PhotoPrintPaper format={photoPrint} className={styles.cropped} style={croppedStyle}>
                {croppedArtwork}
              </PhotoPrintPaper>
            ) : (
              <div className={styles.cropped} style={{ ...croppedStyle, aspectRatio: ratio }}>
                {croppedArtwork}
                <PanelGuides panels={panels} />
              </div>
            )}
          </div>
        </figure>
      </div>

      {panels > 1 ? (
        <p className="mt-2 text-xs text-ink-600">The white lines show where the poster panels meet.</p>
      ) : null}

      <ArtworkToolbar
        size={size}
        edit={edit}
        setEdit={setEdit}
        ratio={ratio}
        onConfirm={onConfirm}
        confirmLabel={confirmLabel}
      />
    </div>
  );
}

/**
 * Crop controls shown below the artwork.
 */
function ArtworkToolbar({
  size,
  edit,
  setEdit,
  ratio,
  onConfirm,
  confirmLabel = "Confirm crop",
}: {
  size: Size;
  edit: ArtworkEdit;
  setEdit: SetEdit;
  ratio: number;
  onConfirm: () => void;
  confirmLabel?: string;
}) {
  const zoomBy = (factor: number) =>
    setEdit((previous) => zoomed(size, previous, ratio, previous.zoom * factor));

  const stepClass =
    "grid size-11 shrink-0 place-items-center rounded-full text-lg text-ink-700 transition-colors hover:bg-ink-100 hover:text-ink-950 disabled:pointer-events-none disabled:text-ink-300";

  return (
    <div className="mt-3 rounded-card border border-ink-200 bg-white p-3">
      <div className="flex justify-between px-2 text-xs font-medium text-ink-700" aria-hidden>
        <span>Zoom</span>
        <span className="tabular-nums">{Math.round(edit.zoom * 100)}%</span>
      </div>
      <div className="flex items-center gap-1">
        <button
          type="button"
          className={stepClass}
          onClick={() => zoomBy(1 / 1.15)}
          disabled={edit.zoom <= 1}
          aria-label="Zoom out"
        >
          −
        </button>
        <input
          type="range"
          min={1}
          max={MAX_ZOOM}
          step={0.01}
          value={edit.zoom}
          onChange={(event) => {
            const zoom = Number(event.target.value);
            setEdit((previous) => zoomed(size, previous, ratio, zoom));
          }}
          aria-label="Zoom"
          className="h-10 min-w-0 flex-1 accent-brand-500"
        />
        <button
          type="button"
          className={stepClass}
          onClick={() => zoomBy(1.15)}
          disabled={edit.zoom >= MAX_ZOOM}
          aria-label="Zoom in"
        >
          +
        </button>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setEdit(turned)}
          className="inline-flex h-11 items-center gap-2 rounded-full border border-ink-200 px-3 text-sm font-medium text-ink-800 transition-colors hover:border-ink-950"
        >
          <RotateIcon className="size-4" />
          Rotate
        </button>
        <button
          type="button"
          onClick={() => setEdit(DEFAULT_EDIT)}
          disabled={isDefaultEdit(edit)}
          className="inline-flex h-11 items-center rounded-full px-3 text-sm font-medium text-ink-600 transition-colors hover:text-ink-950 disabled:pointer-events-none disabled:text-ink-300"
        >
          Reset
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className="inline-flex h-11 grow items-center justify-center gap-2 rounded-full bg-ink-950 px-3 text-sm font-medium text-white transition-colors hover:bg-ink-800 min-[440px]:ml-auto min-[440px]:grow-0"
        >
          <CheckIcon className="size-4" />
          {confirmLabel}
        </button>
      </div>
    </div>
  );
}
