"use client";

import { useLayoutEffect } from "react";

/**
 * For a loading.tsx: shows the skeleton from its top.
 *
 * Next.js leaves the scroll where it was until the real page arrives. Coming
 * from far down a list, that is the bottom of the shorter skeleton, so a slow
 * connection showed nothing but the footer in the meantime.
 *
 * Does nothing on a full page load, where the browser restores the scroll.
 */
export function StartAtTop() {
  useLayoutEffect(() => {
    if (document.readyState === "complete") {
      window.scrollTo({ top: 0, behavior: "instant" });
    }
  }, []);

  return null;
}
