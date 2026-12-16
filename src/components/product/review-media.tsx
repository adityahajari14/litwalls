"use client";

import Image from "next/image";
import { useCallback, useState } from "react";

import { CloseIcon } from "@/components/icons";
import { Overlay } from "@/components/ui/overlay";
import { IMAGE_PLACEHOLDER } from "@/lib/image-placeholder";

const TILE =
  "relative block aspect-square w-full overflow-hidden rounded-card bg-ink-100 " +
  "transition duration-200 ease-out-soft hover:opacity-90";

type Item = { kind: "photo" | "video"; url: string };

/** A review's photos and video, as thumbnails that open full size. */
export function ReviewMedia({
  name,
  pictures,
  video,
}: {
  name: string;
  pictures: string[];
  video: string | null;
}) {
  const [open, setOpen] = useState<Item | null>(null);
  const close = useCallback(() => setOpen(null), []);

  const items: Item[] = [
    ...(video ? [{ kind: "video" as const, url: video }] : []),
    ...pictures.map((url) => ({ kind: "photo" as const, url })),
  ];
  if (items.length === 0) return null;

  return (
    <>
      <ul className="mt-4 grid grid-cols-3 gap-2">
        {items.map((item) => (
          <li key={item.url}>
            <button
              type="button"
              aria-haspopup="dialog"
              aria-label={
                item.kind === "video"
                  ? `Play ${name}'s video`
                  : `View ${name}'s photo`
              }
              onClick={() => setOpen(item)}
              className={TILE}
            >
              {item.kind === "video" ? (
                <>
                  {/* #t= makes browsers paint a frame instead of an empty box. */}
                  <video
                    src={`${item.url}#t=0.1`}
                    preload="metadata"
                    muted
                    playsInline
                    tabIndex={-1}
                    className="pointer-events-none size-full bg-ink-900 object-cover"
                  />
                  <span className="absolute inset-0 grid place-items-center">
                    <span className="grid size-10 place-items-center rounded-full bg-ink-950/60 text-white backdrop-blur-sm">
                      <svg viewBox="0 0 20 20" aria-hidden="true" className="size-5">
                        <path fill="currentColor" d="M7 4.5v11l8.5-5.5z" />
                      </svg>
                    </span>
                  </span>
                </>
              ) : (
                <Image
                  src={item.url}
                  alt=""
                  fill
                  sizes="(min-width: 640px) 10rem, 30vw"
                  placeholder={IMAGE_PLACEHOLDER}
                  className="object-cover"
                />
              )}
            </button>
          </li>
        ))}
      </ul>

      <Overlay
        open={open !== null}
        onClose={close}
        label={`Review by ${name}`}
        side="center"
        className="z-70 p-3"
        backdropClassName="bg-ink-950/80"
        panelClassName="max-w-full"
      >
        <button
          type="button"
          onClick={close}
          aria-label="Close"
          className="absolute top-2 right-2 z-10 grid size-11 place-items-center rounded-full bg-ink-950/60 text-white backdrop-blur-sm transition-colors hover:bg-ink-950"
        >
          <CloseIcon aria-hidden="true" className="size-4" />
        </button>
        {open?.kind === "video" ? (
          <video
            src={open.url}
            controls
            autoPlay
            playsInline
            className="max-h-[calc(100svh-2rem)] min-h-40 w-auto min-w-64 max-w-[min(calc(100vw-1.5rem),60rem)] rounded-card bg-ink-950"
          />
        ) : open ? (
          // A plain img: the box should take the photo's own shape, which
          // isn't known until it loads.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={open.url}
            alt={`Photo from ${name}'s review`}
            className="max-h-[calc(100svh-2rem)] min-h-40 w-auto min-w-40 max-w-[min(calc(100vw-1.5rem),60rem)] rounded-card bg-ink-900 object-contain"
          />
        ) : null}
      </Overlay>
    </>
  );
}
