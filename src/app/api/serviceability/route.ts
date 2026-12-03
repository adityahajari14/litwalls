import { DISPATCH_DAYS } from "@/lib/company";
import { deliveryEstimate, pincodeDeliveryEstimate } from "@/lib/marketing";
import {
  checkServiceability,
  isValidPincode,
  shiprocketConfigured,
} from "@/lib/shiprocket";

/**
 * "Can you deliver to 560001, and when?"
 *
 * Behind a route handler rather than a server action because the PDP is
 * statically generated — this has to be callable from a static page without
 * opting the whole route into dynamic rendering.
 *
 * Answers with a date range unless the PIN code cannot be served. When
 * Shiprocket has a transit time it is used; when it is unconfigured or
 * unreachable the general estimate is returned, flagged as such. The
 * shopper never sees an error where a delivery date should be.
 */

export async function GET(request: Request) {
  const pincode = (
    new URL(request.url).searchParams.get("pincode") ?? ""
  ).trim();

  if (!isValidPincode(pincode)) {
    return Response.json(
      { ok: false, message: "Enter a valid 6-digit PIN code." },
      { status: 400 },
    );
  }

  const result = shiprocketConfigured()
    ? await checkServiceability(pincode)
    : null;

  if (result && !result.serviceable) {
    return Response.json({
      ok: true,
      serviceable: false,
      estimated: false,
      range: null,
      dispatchDays: DISPATCH_DAYS,
    });
  }

  // `estimated` means the range was worked out for this PIN code. Without a
  // transit time it is only the general range, and the page says so.
  const days = result?.days ?? null;
  const { range } = days ? pincodeDeliveryEstimate(days) : deliveryEstimate();

  return Response.json({
    ok: true,
    serviceable: true,
    estimated: days !== null,
    range,
    dispatchDays: DISPATCH_DAYS,
  });
}
