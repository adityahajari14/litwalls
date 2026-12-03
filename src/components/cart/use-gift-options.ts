"use client";

import { useEffect, useState } from "react";

import type { GiftOption } from "@/lib/offers";
import { fetchGiftOptionIds } from "@/lib/shopify/actions";

/** Asked once per visit; the cart drawer mounts and unmounts as it opens. */
let request: Promise<GiftOption["id"][]> | null = null;

/** The gift packs that can be added right now. Empty until known. */
export function useGiftOptionIds(): GiftOption["id"][] {
  const [ids, setIds] = useState<GiftOption["id"][]>([]);

  useEffect(() => {
    let live = true;
    request ??= fetchGiftOptionIds();

    request.then(
      (next) => {
        // Nothing available is asked again next time, in case it was a blip.
        if (next.length === 0) request = null;
        if (live) setIds(next);
      },
      () => {
        request = null;
      },
    );

    return () => {
      live = false;
    };
  }, []);

  return ids;
}
