import styles from "./cart-arrival.module.css";

export type CartArrivalSource = {
  trigger: HTMLButtonElement;
  image?: HTMLImageElement | null;
  imageUrl?: string | null;
};

function visibleCenter(rect: DOMRect, top: number) {
  const x = rect.left + rect.width / 2;
  const y = rect.top + rect.height / 2;
  if (rect.width && rect.height && x > 0 && x < window.innerWidth && y > top && y < window.innerHeight) {
    return { x, y };
  }
  return null;
}

function decodeThumbnail(image: HTMLImageElement) {
  return new Promise<boolean>((resolve) => {
    const timer = window.setTimeout(() => resolve(false), 120);
    const finish = (decoded: boolean) => {
      window.clearTimeout(timer);
      resolve(decoded);
    };
    image.decode().then(
      () => finish(true),
      () => finish(false),
    );
  });
}

export async function animateCartArrival(
  { trigger, image, imageUrl }: CartArrivalSource,
  target: HTMLButtonElement,
  signal: AbortSignal,
) {
  const motion = window.matchMedia("(prefers-reduced-motion: no-preference)");
  const src = imageUrl ?? (image?.currentSrc || image?.src);
  if (!motion.matches || !src || signal.aborted || !trigger.isConnected) return;

  const thumbnail = new Image();
  if (typeof thumbnail.animate !== "function" || typeof thumbnail.decode !== "function") return;
  thumbnail.alt = "";
  thumbnail.setAttribute("aria-hidden", "true");
  thumbnail.className = styles.thumbnail;
  // The customer's own photo, not ours: hidden from Clarity recordings.
  if (imageUrl) thumbnail.setAttribute("data-clarity-mask", "true");
  thumbnail.src = src;
  if (!(await decodeThumbnail(thumbnail)) || signal.aborted || !motion.matches || !target.isConnected) return;

  const destination = visibleCenter(target.getBoundingClientRect(), 0);
  const headerBottom = target.closest("header")?.getBoundingClientRect().bottom ?? 0;
  const artwork = image && visibleCenter(image.getBoundingClientRect(), headerBottom);
  const start = artwork ?? visibleCenter(trigger.getBoundingClientRect(), headerBottom);
  if (!start || !destination) return;

  const ratio = thumbnail.naturalWidth / thumbnail.naturalHeight;
  const width = artwork ? 74 : 60;
  const height = width / Math.min(1.35, Math.max(0.68, ratio));
  thumbnail.style.left = `${start.x - width / 2}px`;
  thumbnail.style.top = `${start.y - height / 2}px`;
  thumbnail.style.width = `${width}px`;
  thumbnail.style.height = `${height}px`;

  const x = destination.x - start.x;
  const y = destination.y - start.y;
  const lift = Math.min(48, Math.abs(x) * 0.12);

  document.body.append(thumbnail);
  try {
    const flight = thumbnail.animate([
      { transform: "translate(0, 0) scale(0.94)", opacity: 0.85 },
      { transform: `translate(${x * 0.48}px, ${y * 0.56 - lift}px) scale(0.75)`, opacity: 1, offset: 0.43 },
      { transform: `translate(${x * 0.92}px, ${y * 0.95 - lift * 0.1}px) scale(0.3)`, opacity: 1, offset: 0.82 },
      { transform: `translate(${x}px, ${y}px) scale(0.14)`, opacity: 0 },
    ], { duration: 520, easing: "cubic-bezier(0.36, 0.14, 0.24, 1)", fill: "both" });
    const cancel = () => flight.cancel();
    signal.addEventListener("abort", cancel, { once: true });
    motion.addEventListener("change", cancel, { once: true });
    try {
      await flight.finished.catch(() => {});
    } finally {
      signal.removeEventListener("abort", cancel);
      motion.removeEventListener("change", cancel);
    }
  } finally {
    thumbnail.remove();
  }
}
