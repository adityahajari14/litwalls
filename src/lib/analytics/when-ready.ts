/**
 * Holds analytics calls made before their base script has defined its global.
 *
 * On a full page load a component's mount effect can run before next/script
 * has executed the inline snippet that defines `fbq` / `gtag`. Calling
 * `window.fbq?.()` at that moment does nothing and says nothing. That lost the
 * browser's Purchase, for Meta and GA4 alike, on every Magic Checkout order
 * until 2026-12-25: the confirmation page is always a full load.
 *
 * Calls wait here, in order, until the global appears. The globals are not
 * stubbed instead, because each snippet sends its own init/config first and an
 * event queued ahead of that is dropped by the library.
 */

const POLL_MS = 50;
/** Give up after this long: the script is blocked, and nothing will arrive. */
const GIVE_UP_MS = 15_000;

export function createReadyQueue(isReady: () => boolean) {
  let waiting: (() => void)[] = [];
  let timer: ReturnType<typeof setInterval> | null = null;

  function flush() {
    const calls = waiting;
    waiting = [];
    for (const call of calls) call();
  }

  return function whenReady(call: () => void) {
    if (typeof window === "undefined") return;
    if (isReady()) {
      flush();
      call();
      return;
    }

    waiting.push(call);
    if (timer) return;

    const startedAt = Date.now();
    timer = setInterval(() => {
      const ready = isReady();
      if (!ready && Date.now() - startedAt < GIVE_UP_MS) return;
      if (timer) clearInterval(timer);
      timer = null;
      if (ready) flush();
      else waiting = [];
    }, POLL_MS);
  };
}
