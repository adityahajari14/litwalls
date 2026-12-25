"use client";

import Image from "next/image";
import { useEffect, useId, useRef, useState } from "react";

import { InfoIcon } from "@/components/icons";
import { cn } from "@/lib/cn";
import { NO_BORDER, WHITE_BORDER } from "@/lib/poster-border";

const CHOICES = [
  { noBorder: false, label: WHITE_BORDER, image: "/brand/poster-border/white-border.webp" },
  { noBorder: true, label: NO_BORDER, image: "/brand/poster-border/no-border.webp" },
];

/** White border or no border, with a small picture of each behind the "i". */
export function BorderChoice({
  noBorder,
  onChange,
  disabled,
  className,
  optionClassName,
}: {
  noBorder: boolean;
  onChange: (noBorder: boolean) => void;
  disabled?: boolean;
  className?: string;
  /** Styles an option like the size buttons beside it, which differ by page. */
  optionClassName: (selected: boolean) => string;
}) {
  return (
    <fieldset className={className} disabled={disabled}>
      <legend className="sr-only">Border</legend>
      <div className="mb-2 flex items-center text-sm font-medium text-ink-900">
        <span aria-hidden="true">Border</span>
        <BorderExamples />
      </div>
      <div className="grid grid-cols-2 gap-2">
        {CHOICES.map((choice) => (
          <button
            key={choice.label}
            type="button"
            aria-pressed={choice.noBorder === noBorder}
            onClick={() => onChange(choice.noBorder)}
            className={cn(
              "flex min-h-14 items-center gap-2 rounded-card border px-2.5 text-left sm:gap-3 sm:px-3 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50",
              optionClassName(choice.noBorder === noBorder),
            )}
          >
            <PosterGlyph noBorder={choice.noBorder} />
            {choice.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

const PRINT_EDGE = "rounded-[1.5px] shadow-[0_0_0_0.5px_rgb(0_0_0/0.14),0_1px_3px_rgb(0_0_0/0.28)]";

/**
 * A tiny mountain print with or without its white edge, so each button shows
 * what it means. The picture is the same size in both, as it is in print: the
 * edge is added around it. It is drawn a little wider than the real one, which
 * would vanish here.
 */
function PosterGlyph({ noBorder }: { noBorder: boolean }) {
  const sky = useId();
  return (
    <span
      aria-hidden="true"
      className={cn(
        "block h-[2.125rem] w-6 shrink-0 p-[1.5px] sm:h-10 sm:w-7 sm:p-[2px]",
        noBorder ? null : ["bg-white", PRINT_EDGE],
      )}
    >
      <svg
        viewBox="0 0 28 40"
        preserveAspectRatio="xMidYMid slice"
        className={cn("block size-full", noBorder ? PRINT_EDGE : null)}
      >
        <defs>
          <linearGradient id={sky} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#8fb0c9" />
            <stop offset="0.7" stopColor="#eef3f4" />
          </linearGradient>
        </defs>
        <path d="M0 0h28v40H0z" fill={`url(#${sky})`} />
        <circle cx="18.5" cy="12" r="4" fill="#fff" />
        <path d="M0 26 8 17l5.5 6L19 18l9 9v13H0z" fill="#9db8c9" />
        <path d="M0 31l6-5 6 5 7-7 9 8v8H0z" fill="#5f8199" />
        <path d="M0 35c6-4 11-3 16-1s8 1 12-1v7H0z" fill="#2f4d63" />
      </svg>
    </span>
  );
}

/** Room the examples need above the icon, sticky header included. */
const SPACE_ABOVE = 350;

/**
 * The "i" and its pop-up. A mouse opens it by hovering; a tap or the keyboard
 * by pressing. It opens above the icon, so it doesn't cover the two buttons,
 * unless the icon is too near the top of the screen.
 */
function BorderExamples() {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [below, setBelow] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  /** What pressed the icon. Safari's click event doesn't say. */
  const pressedWith = useRef<string | null>(null);

  function show() {
    setBelow((root.current?.getBoundingClientRect().top ?? 0) < SPACE_ABOVE);
    setOpen(true);
  }

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div
      ref={root}
      className="relative"
      onPointerEnter={(event) => {
        if (event.pointerType === "mouse") show();
      }}
      onPointerLeave={(event) => {
        if (event.pointerType === "mouse") setOpen(false);
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <button
        type="button"
        aria-label="See both border options"
        aria-expanded={open}
        aria-controls={id}
        onPointerDown={(event) => {
          pressedWith.current = event.pointerType;
        }}
        onClick={() => {
          // A mouse has already opened it by getting here, so a click must not
          // shut it again. A keyboard press has no pointer at all.
          if (pressedWith.current === "mouse" || !open) show();
          else setOpen(false);
          pressedWith.current = null;
        }}
        className="grid size-9 place-items-center rounded-full text-ink-500 transition-colors hover:text-ink-950"
      >
        <InfoIcon aria-hidden="true" className="size-4" />
      </button>

      <div
        id={id}
        hidden={!open}
        className={cn(
          // The padding bridges the gap, so the pop-up stays open on the way to it.
          "absolute -left-[2.8rem] z-30 w-[min(20rem,calc(100vw-4rem))]",
          below ? "top-full pt-1" : "bottom-full pb-1",
        )}
      >
        <div className="grid grid-cols-2 gap-3 rounded-card border border-ink-200 bg-white p-3 shadow-lift">
          {CHOICES.map((choice) => (
            <figure key={choice.label}>
              <Image
                src={choice.image}
                alt=""
                width={480}
                height={660}
                sizes="10rem"
                className="h-auto w-full rounded-sm"
              />
              <figcaption className="mt-2 text-center text-xs font-medium text-ink-900">
                {choice.label}
              </figcaption>
            </figure>
          ))}
        </div>
      </div>
    </div>
  );
}
