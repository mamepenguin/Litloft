/**
 * Back / Forward moves an entry instead of pushing a new one. Next's router
 * leaves no public mark for that, but the browser does fire `popstate` for it
 * before the route renders. A link navigation reaches the page with no
 * popstate, which is the default the layer reads.
 */

let traversed = false;

if (typeof window !== "undefined") {
  window.addEventListener("popstate", () => {
    traversed = true;
  });
}

/** Reads and clears the mark of a Back / Forward that has not been consumed. */
export function consumeTraversal(): boolean {
  const value = traversed;
  traversed = false;
  return value;
}

export function _setTraversalForTests(value: boolean) {
  traversed = value;
}
