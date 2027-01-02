"use client";

import { useEffect, useRef } from "react";

/**
 * A row of chips that swipes sideways on a phone. It opens with the chosen chip
 * in view: on /collections/cars, "Cars" is six chips along and out of sight.
 * The chosen one is marked with `data-chosen`.
 */
export function SwipeRow({ children, ...props }: React.ComponentProps<"div">) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const row = ref.current;
    const chosen = row?.querySelector<HTMLElement>("[data-chosen]");
    if (!row || !chosen) return;
    const from = row.getBoundingClientRect();
    const to = chosen.getBoundingClientRect();
    if (to.right <= from.right) return;
    row.scrollLeft += to.left + to.width / 2 - (from.left + from.width / 2);
  }, []);

  return (
    <div ref={ref} {...props}>
      {children}
    </div>
  );
}
