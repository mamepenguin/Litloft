"use client";

import { useEffect, useState } from "react";

/**
 * vaul's snap arithmetic is solved against the full page height. iOS reports
 * `innerHeight` smaller while it has scrolled the page for the keyboard,
 * where `documentElement.clientHeight` keeps the page height; otherwise the
 * two are equal or `innerHeight` is the larger (a collapsed URL bar).
 *
 * The visual viewport is the one a URL bar collapsing reports first on iOS.
 *
 * Returns `0` before the first client render, which every caller has to
 * treat as "nothing measured yet" rather than as a very short window.
 */
export function useViewportHeight(): number {
  const [height, setHeight] = useState(() =>
    typeof window === "undefined"
      ? 0
      : Math.max(window.innerHeight, document.documentElement.clientHeight),
  );

  useEffect(() => {
    const read = () =>
      setHeight(
        Math.max(window.innerHeight, document.documentElement.clientHeight),
      );
    read();

    window.addEventListener("resize", read);
    window.addEventListener("orientationchange", read);
    window.visualViewport?.addEventListener("resize", read);
    return () => {
      window.removeEventListener("resize", read);
      window.removeEventListener("orientationchange", read);
      window.visualViewport?.removeEventListener("resize", read);
    };
  }, []);

  return height;
}
