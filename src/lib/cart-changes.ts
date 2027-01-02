"use client";

import { whileCartChanges } from "@/lib/checkout/prepare-checkout";
import * as actions from "@/lib/shopify/actions";

/**
 * Every action that changes the cart, for components to import from here and
 * never from shopify/actions.ts directly. Each one throws away what was
 * prepared for the cart as it was, so checkout can't charge for an old cart.
 */
function changesCart<Args extends unknown[], Result>(
  action: (...args: Args) => Promise<Result>,
): (...args: Args) => Promise<Result> {
  return (...args) => whileCartChanges(() => action(...args));
}

export const addItem = changesCart(actions.addItem);
export const addCustomUpload = changesCart(actions.addCustomUpload);
export const buyAgain = changesCart(actions.buyAgain);
export const updateItemQuantity = changesCart(actions.updateItemQuantity);
export const removeItem = changesCart(actions.removeItem);
export const changeLineBorder = changesCart(actions.changeLineBorder);
export const changeLineSize = changesCart(actions.changeLineSize);
export const setGiftPreference = changesCart(actions.setGiftPreference);
export const setGiftPhotos = changesCart(actions.setGiftPhotos);
