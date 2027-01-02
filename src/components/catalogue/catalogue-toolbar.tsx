"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTransition } from "react";

import { CloseIcon } from "@/components/icons";
import { SortSelect } from "@/components/catalogue/sort-select";
import { SwipeRow } from "@/components/catalogue/swipe-row";
import { DEFAULT_SORT, sortOption } from "@/lib/catalogue";
import type { CollectionFacet } from "@/lib/collection-filters";
import { cn } from "@/lib/cn";
import styles from "./collection-toolbar.module.css";

/**
 * Sort and filter for /products: print type (single or split) and collection.
 *
 * State lives entirely in the URL, so a filtered grid is shareable, survives a
 * refresh and is reachable by the back button. The server does the filtering.
 */
export function CatalogueToolbar({
  total,
  showing,
  formats,
  formatTotal,
  collections,
  activeFormat,
  activeCollection,
}: {
  total: number;
  showing: number;
  formats: CollectionFacet[];
  formatTotal: number;
  collections: { handle: string; title: string }[];
  activeFormat?: string;
  activeCollection?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();
  const activeSort = sortOption(params.get("sort") ?? undefined).value;
  const clearHref =
    activeSort === DEFAULT_SORT.value
      ? pathname
      : `${pathname}?sort=${encodeURIComponent(activeSort)}`;

  function apply(key: "format" | "collection" | "sort", value: string | null) {
    const next = new URLSearchParams(params.toString());
    // Old size and price bookmarks no longer filter anything.
    for (const retired of ["price", "size", "after"]) next.delete(retired);
    if (!value || (key === "sort" && value === DEFAULT_SORT.value)) {
      next.delete(key);
    } else {
      next.set(key, value);
    }
    const query = next.toString();
    startTransition(() =>
      router.push(query ? `${pathname}?${query}` : pathname, { scroll: false }),
    );
  }

  function chip(
    key: "format" | "collection",
    value: string | null,
    label: string,
    active: boolean,
    count?: number,
  ) {
    return (
      <button
        key={value ?? "all"}
        type="button"
        aria-pressed={active}
        data-chosen={(active && value !== null) || undefined}
        disabled={pending || (count === 0 && !active)}
        onClick={() => apply(key, value)}
        className={styles.chip}
      >
        {label}
        {count === undefined ? null : <span>{count}</span>}
      </button>
    );
  }

  return (
    <div
      role="group"
      className={cn(styles.toolbar, pending && styles.pending)}
      aria-label="Filter posters"
      aria-busy={pending}
    >
      <SwipeRow className={styles.row}>
        <div className={styles.header}>
          <div className={styles.resultCount}>
            <p aria-live="polite">
              Showing <strong>{showing}</strong> of <strong>{total}</strong> print
              {total === 1 ? "" : "s"}
            </p>
            {activeFormat || activeCollection ? (
              <Link href={clearHref} scroll={false} className={styles.clear}>
                <CloseIcon className="size-3.5" aria-hidden="true" />
                Clear filters
              </Link>
            ) : null}
          </div>
          <SortSelect
            value={activeSort}
            disabled={pending}
            onChange={(value) => apply("sort", value)}
          />
        </div>

        <div className={styles.groups}>
          <fieldset className={styles.group}>
            <legend>Print type</legend>
            <div className={styles.chips}>
              {chip("format", null, "All types", !activeFormat, formatTotal)}
              {formats.map((facet) =>
                chip(
                  "format",
                  facet.value,
                  facet.label,
                  activeFormat === facet.value,
                  facet.count,
                ),
              )}
            </div>
          </fieldset>
        </div>
      </SwipeRow>

      {/* A row of its own on a phone: at the end of the one above, the
          collections were off screen and easy to miss. */}
      {collections.length > 0 ? (
        <SwipeRow className={styles.row}>
          <div className={styles.groups}>
            <fieldset className={styles.group}>
              <legend>Collection</legend>
              <div className={styles.chips}>
                {chip("collection", null, "All collections", !activeCollection)}
                {collections.map((entry) =>
                  chip(
                    "collection",
                    entry.handle,
                    entry.title,
                    activeCollection === entry.handle,
                  ),
                )}
              </div>
            </fieldset>
          </div>
        </SwipeRow>
      ) : null}
    </div>
  );
}
