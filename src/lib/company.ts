/**
 * Company facts asserted publicly — in policies, in the footer, at checkout.
 *
 * These are legal and contractual claims, not copy. Anything here that is
 * wrong is a promise the business is making and cannot keep, so it lives in
 * one place rather than being retyped across seven pages.
 */

export const SUPPORT_EMAIL = "support@litwalls.in";
export const INSTAGRAM_URL = "https://www.instagram.com/litwalls.in/";
export const INSTAGRAM_HANDLE = "@litwalls.in";
export const SUPPORT_PHONE = "+918788430326";
export const SUPPORT_PHONE_DISPLAY = "+91 87884 30326";
export const SUPPORT_HOURS = "Monday to Saturday, 10am–7pm IST";

/** How quickly a human actually replies. Claimed on the FAQ and contact page. */
export const SUPPORT_RESPONSE = "within one working day";

/** Damage/misprint window. Must match what the returns policy and cart promise. */
export const REPLACEMENT_WINDOW_DAYS = 7;

/**
 * What we ask a customer to send when a print arrives damaged.
 *
 * A video, not a photo: it shows the damage and the print in one continuous
 * take, which is what lets us approve a replacement on the spot instead of
 * going back and forth asking for another angle.
 *
 * This exists as a constant because the site previously said both. The home
 * page, the FAQ and the product page asked for a video; the returns policy,
 * the shipping page, About and Contact asked for a photo — so the one claim a
 * hesitant buyer goes looking for had two different answers, and the binding
 * policy page disagreed with the marketing. Every surface now reads from here.
 */
export const DAMAGE_PROOF = "a short video";

/** Sentence-initial form of DAMAGE_PROOF, for copy that starts with it. */
export const DAMAGE_PROOF_SENTENCE = "Send us a short video";

/**
 * Flat shipping below the free-shipping threshold. Defined in offers.ts
 * alongside the threshold it pairs with, and forwarded here so the policy
 * pages that already import it keep working.
 */
export { FLAT_SHIPPING_FEE } from "@/lib/offers";

/** Printing and dispatch take up to this many days. */
export const DISPATCH_DAYS = 2;

export const BULK_MIN_QUANTITY = 50;
/** The number customers message on WhatsApp. Same line as customer care. */
export const WHATSAPP_NUMBER = SUPPORT_PHONE;
export const BULK_WHATSAPP_NUMBER = WHATSAPP_NUMBER;

/**
 * Who operates the site, as named in the privacy policy and terms.
 *
 * There is no published business address, GSTIN or grievance officer. Prices
 * carry no GST, so no page may say that tax is included.
 */
export const LEGAL_ENTITY = "Litwalls";
