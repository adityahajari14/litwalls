"use client";

import { useEffect } from "react";

/** Matches `--ease-out-soft` in globals.css. */
const EASE_OUT_SOFT = "cubic-bezier(0.22, 1, 0.36, 1)";

function supports(declaration: string) {
  return typeof CSS !== "undefined" && CSS.supports(declaration);
}

const REVEAL_TARGETS = ".reveal, .reveal-stagger > *";

/** Reveal each element once when it enters the viewport. */
function startScrollReveal() {
  const seen = new WeakSet<Element>();
  const observer = new IntersectionObserver((entries) => {
    for (const { isIntersecting, target } of entries) {
      if (!isIntersecting) continue;
      observer.unobserve(target);
      if (!target.contains(document.activeElement)) {
        target.setAttribute("data-reveal-enter", "");
      }
    }
  });

  const track = (element: Element) => {
    if (seen.has(element)) return;
    seen.add(element);
    // Content already visible on arrival can be read immediately.
    if (element.getBoundingClientRect().top >= window.innerHeight) {
      observer.observe(element);
    }
  };

  function scan(root: Element) {
    if (root.matches(REVEAL_TARGETS)) track(root);
    root.querySelectorAll(REVEAL_TARGETS).forEach(track);
  }

  scan(document.body);

  // Streaming, pagination, and client navigations add their own subtrees.
  const added = new Set<Element>();
  let frame = 0;
  const mutations = new MutationObserver((records) => {
    for (const { addedNodes } of records) {
      for (const node of addedNodes) {
        if (node instanceof Element) added.add(node);
      }
    }
    if (!added.size || frame) return;

    frame = requestAnimationFrame(() => {
      frame = 0;
      for (const element of added) {
        if (element.isConnected) scan(element);
      }
      added.clear();
    });
  });
  mutations.observe(document.body, { childList: true, subtree: true });

  function finish(event: AnimationEvent) {
    if (event.animationName === "reveal-up" && event.target instanceof Element) {
      event.target.removeAttribute("data-reveal-enter");
    }
  }

  function onFocus(event: FocusEvent) {
    if (!(event.target instanceof Element)) return;
    for (let element: Element | null = event.target; element; element = element.parentElement) {
      element.removeAttribute("data-reveal-enter");
    }
  }

  document.addEventListener("animationend", finish);
  document.addEventListener("animationcancel", finish);
  document.addEventListener("focusin", onFocus);
  return () => {
    cancelAnimationFrame(frame);
    mutations.disconnect();
    observer.disconnect();
    document.removeEventListener("animationend", finish);
    document.removeEventListener("animationcancel", finish);
    document.removeEventListener("focusin", onFocus);
    document.querySelectorAll("[data-reveal-enter]").forEach((node) => node.removeAttribute("data-reveal-enter"));
  };
}

/**
 * Animated open/close for every `<details>` on the site, where CSS can't.
 *
 * Chromium animates these on its own through `interpolate-size` (globals.css).
 * Elsewhere a `<details>` snaps, and there is no CSS-only way round that: the
 * browser simply stops rendering the content when `open` is removed. So the
 * toggle is intercepted and the element's height is animated between its
 * measured closed and open sizes, with `open` flipped at whichever end keeps
 * the content rendered while it moves.
 *
 * Delegated from the document so it covers the FAQ, the size guide and the
 * product-page disclosures without any of them needing to opt in — and so they
 * all remain plain `<details>` that work with no script at all.
 */
function startDetailsMotion() {
  const running = new Map<HTMLDetailsElement, { animation: Animation; opening: boolean }>();

  function finish(details: HTMLDetailsElement, opening: boolean) {
    details.open = opening;
    details.style.removeProperty("overflow");
    details.removeAttribute("data-closing");
    running.delete(details);
  }

  const onClick = (event: MouseEvent) => {
    if (event.defaultPrevented) return;
    const target = event.target as Element | null;
    const summary = target?.closest("summary");
    const details = summary?.parentElement;
    if (!summary || !(details instanceof HTMLDetailsElement)) return;
    const control = target?.closest("a, button, input, select, textarea");
    if (control && summary.contains(control)) return;

    event.preventDefault();
    const opening = !details.open || details.hasAttribute("data-closing");
    const currentHeight = details.getBoundingClientRect().height;
    running.get(details)?.animation.cancel();

    details.open = opening;
    const targetHeight = details.offsetHeight;
    details.open = true;

    details.toggleAttribute("data-closing", !opening);
    details.style.overflow = "hidden";

    const animation = details.animate(
      { height: [`${currentHeight}px`, `${targetHeight}px`] },
      { duration: 280, easing: EASE_OUT_SOFT },
    );
    running.set(details, { animation, opening });

    animation.onfinish = () => finish(details, opening);
  };

  document.addEventListener("click", onClick);
  return () => {
    document.removeEventListener("click", onClick);
    for (const [details, { animation, opening }] of running) {
      animation.cancel();
      finish(details, opening);
    }
  };
}

export function MotionEnhancements() {
  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    let cleanups: (() => void)[] = [];

    function stop() {
      cleanups.forEach((cleanup) => cleanup());
      cleanups = [];
    }

    function sync() {
      stop();
      if (preference.matches) return;

      if (typeof IntersectionObserver !== "undefined") {
        cleanups.push(startScrollReveal());
      }
      if (
        !supports("(interpolate-size: allow-keywords) and selector(details::details-content)") &&
        typeof Element.prototype.animate === "function"
      ) {
        cleanups.push(startDetailsMotion());
      }
    }

    sync();
    preference.addEventListener("change", sync);
    return () => {
      preference.removeEventListener("change", sync);
      stop();
    };
  }, []);

  return null;
}
