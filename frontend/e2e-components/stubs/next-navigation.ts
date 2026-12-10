/**
 * The fixture runs off `file://` with no Next router. Only the hooks the
 * bundled components call at render are provided.
 *
 * An arrangement that needs an open file fills `__fixtureSearchParams` in
 * before it renders; every other one gets the empty query it had before.
 * `__fixtureNavigate` moves the stub router to another URL and re-renders
 * every reader, so a case can walk from one screen to the next without a
 * reload. With `__fixtureFollowPushes` set, a push or replace is also
 * followed through `__fixtureNavigate`.
 */

import { useSyncExternalStore } from "react";

declare global {
  interface Window {
    __fixtureSearchParams?: URLSearchParams;
    __fixturePathname?: string;
    __fixtureNavigate?: (pathname: string, query?: string) => void;
    __fixturePushes?: string[];
    /** Every push and replace in order, with which of the two it was. */
    __fixtureRouterCalls?: { kind: "push" | "replace"; href: string }[];
    __fixtureFollowPushes?: boolean;
  }
}

const DEFAULT_PATHNAME = "/drive/fixture";
const EMPTY_QUERY = new URLSearchParams();

const listeners = new Set<() => void>();
let version = 0;

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const getVersion = (): number => version;

if (typeof window !== "undefined") {
  window.__fixtureNavigate = (pathname: string, query = "") => {
    window.__fixturePathname = pathname;
    window.__fixtureSearchParams = new URLSearchParams(query);
    version += 1;
    for (const listener of [...listeners]) listener();
  };
}

export function usePathname(): string {
  useSyncExternalStore(subscribe, getVersion, getVersion);
  return typeof window === "undefined"
    ? DEFAULT_PATHNAME
    : (window.__fixturePathname ?? DEFAULT_PATHNAME);
}

export function useSearchParams(): URLSearchParams {
  useSyncExternalStore(subscribe, getVersion, getVersion);
  return typeof window === "undefined"
    ? EMPTY_QUERY
    : (window.__fixtureSearchParams ?? EMPTY_QUERY);
}

export function useParams(): Record<string, string> {
  return {};
}

/** Pushes and replaces are recorded, and followed only with `__fixtureFollowPushes`. */
export function useRouter() {
  const record = (kind: "push" | "replace", href: string) => {
    if (typeof window === "undefined") return;
    (window.__fixturePushes ??= []).push(href);
    (window.__fixtureRouterCalls ??= []).push({ kind, href });
    if (!window.__fixtureFollowPushes || !window.__fixtureNavigate) return;
    const url = new URL(href, "http://fixture.invalid");
    window.__fixtureNavigate(url.pathname, url.search.replace(/^\?/, ""));
  };
  return {
    push: (href: string) => record("push", href),
    replace: (href: string) => record("replace", href),
    back: () => {},
    refresh: () => {},
    prefetch: () => {},
  };
}
