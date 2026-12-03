"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";

import { animateCartArrival, type CartArrivalSource } from "./cart-arrival";
import { fetchCart } from "@/lib/shopify/actions";
import type { Cart } from "@/lib/shopify/types";

type CartContextValue = {
  cart: Cart | null;
  isOpen: boolean;
  cartButton: RefObject<HTMLButtonElement | null>;
  open: () => void;
  openAfterAdd: (source: CartArrivalSource) => Promise<Cart | null>;
  close: () => void;
  /** Re-reads the cart from Shopify and returns it, so callers can use it immediately. */
  refresh: () => Promise<Cart | null>;
};

const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({
  initialCart = null,
  children,
}: {
  initialCart?: Cart | null;
  children: React.ReactNode;
}) {
  const [cart, setCart] = useState<Cart | null>(initialCart);
  const [isOpen, setIsOpen] = useState(false);
  const cartButton = useRef<HTMLButtonElement>(null);
  const drawerOpen = useRef(false);
  const arrival = useRef<AbortController | null>(null);
  const requestVersion = useRef(0);

  const refresh = useCallback(async (during?: Promise<void>) => {
    const version = ++requestVersion.current;
    const next = await fetchCart();
    await during;
    // A slower read must not overwrite a more recent cart refresh.
    if (version === requestVersion.current) setCart(next);
    return next;
  }, []);

  const open = useCallback(() => {
    arrival.current?.abort();
    arrival.current = null;
    drawerOpen.current = true;
    setIsOpen(true);
  }, []);

  const close = useCallback(() => {
    arrival.current?.abort();
    arrival.current = null;
    drawerOpen.current = false;
    setIsOpen(false);
  }, []);

  const openAfterAdd = useCallback(async (source: CartArrivalSource) => {
    arrival.current?.abort();
    const controller = new AbortController();
    arrival.current = controller;
    const target = cartButton.current;
    // The cart still opens if the image or animation cannot be rendered.
    const flight = target && !drawerOpen.current
      ? animateCartArrival(source, target, controller.signal).catch(() => {})
      : undefined;

    try {
      const next = await refresh(flight);
      if (arrival.current === controller) open();
      return next;
    } finally {
      if (arrival.current === controller) arrival.current = null;
      controller.abort();
    }
  }, [open, refresh]);

  useEffect(() => () => {
    arrival.current?.abort();
    arrival.current = null;
  }, []);

  const value = useMemo(
    () => ({
      cart,
      isOpen,
      cartButton,
      open,
      openAfterAdd,
      close,
      refresh,
    }),
    [cart, isOpen, open, openAfterAdd, close, refresh],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const context = useContext(CartContext);
  if (!context) {
    throw new Error("useCart must be used inside <CartProvider>");
  }
  return context;
}
