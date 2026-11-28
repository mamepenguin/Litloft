/**
 * Back / Forward moves an entry instead of pushing a new one. Next's router
 * leaves no public mark for that, but the browser does fire `popstate` for it
 * before the route renders.
 *
 * The mark is the location the traversal landed on, not a flag: an unrelated
 * popstate must not decide how a later link navigation behaves, and the mark
 * expires with the route commit it belongs to.
 */

export interface NavigationRoute {
  pathname: string;
  query: string;
}

let landed: NavigationRoute | null = null;
let internalSteps = 0;

function sameRoute(a: NavigationRoute, b: NavigationRoute): boolean {
  return a.pathname === b.pathname && a.query === b.query;
}

if (typeof window !== "undefined") {
  window.addEventListener("popstate", () => {
    if (internalSteps > 0) {
      internalSteps -= 1;
      return;
    }
    landed = {
      pathname: window.location.pathname,
      query: window.location.search.replace(/^\?/, ""),
    };
  });
}

/**
 * A history step the app takes for its own state (leaving pseudo full
 * screen), which must not read as a viewer's Back.
 */
export function markInternalHistoryStep(): void {
  internalSteps += 1;
}

/**
 * Reads the mark for the route that is committing, and clears it. True only
 * when that route is the one the popstate landed on.
 */
export function takeRouteTraversal(route: NavigationRoute): boolean {
  const pending = landed;
  landed = null;
  internalSteps = 0;
  if (!pending) return false;
  return sameRoute(pending, route);
}

/**
 * Every route commit retires a mark that belongs to another location. A mark
 * for this route is kept: a slot of the file may mount after the commit.
 */
export function noteRouteCommit(route: NavigationRoute): void {
  if (landed && !sameRoute(landed, route)) landed = null;
  internalSteps = 0;
}

export function resetNavigationKindForTests(): void {
  landed = null;
  internalSteps = 0;
}
