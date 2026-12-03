"use client";

import { useCallback, useState } from "react";

import { CloseIcon, RulerIcon } from "@/components/icons";
import { Overlay } from "@/components/ui/overlay";

export function SizeGuideButton({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
        className="inline-flex min-h-9 items-center gap-1.5 rounded-sm text-xs font-semibold text-brand-800 transition-colors hover:text-brand-600"
      >
        <RulerIcon aria-hidden="true" className="size-4 shrink-0" />
        <span className="underline decoration-brand-300 underline-offset-4">Size guide</span>
      </button>

      <Overlay
        open={open}
        onClose={close}
        label="Poster size guide"
        side="center"
        className="z-70 p-3"
        panelClassName="max-h-[calc(100svh-1.5rem)] w-full max-w-xl overflow-hidden rounded-card bg-paper shadow-lift"
      >
        <header className="flex shrink-0 items-center justify-between gap-3 bg-ink-950 px-4 py-3.5 text-paper sm:px-6">
          <div className="flex items-center gap-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-card bg-white/10 text-brand-300">
              <RulerIcon aria-hidden="true" className="size-4" />
            </span>
            <h2 className="font-display text-2xl leading-none sm:text-3xl">Poster size guide</h2>
          </div>
          <button
            type="button"
            onClick={close}
            aria-label="Close size guide"
            className="grid size-11 shrink-0 place-items-center rounded-full border border-white/25 text-paper transition-colors hover:bg-white/10"
          >
            <CloseIcon aria-hidden="true" className="size-4" />
          </button>
        </header>

        <div className="overflow-y-auto overscroll-contain p-3.5 sm:p-6">
          {children}
        </div>
      </Overlay>
    </>
  );
}
