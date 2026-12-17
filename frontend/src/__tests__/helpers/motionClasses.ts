/**
 * Reads, from rendered class lists and inline styles, what a transition
 * targets and how a progress fill is drawn. jsdom computes no style from a
 * stylesheet, so this is the class-level half; the browser suite measures the
 * computed half.
 */

const TRANSITION_PREFIX = "transition";

/**
 * Tailwind transition utilities whose property list includes one of
 * `all`, `width`, `height`, `box-shadow` or `padding`.
 */
export function layoutTransitionClasses(root: Element): string[] {
  const out: string[] = [];
  for (const el of [root, ...root.querySelectorAll("*")]) {
    for (const token of (el.getAttribute("class") ?? "").split(/\s+/)) {
      const utility = token.split(":").pop() ?? "";
      if (!utility.startsWith(TRANSITION_PREFIX)) continue;
      const rest = utility.slice(TRANSITION_PREFIX.length);
      if (
        rest === "" ||
        rest === "-all" ||
        rest === "-shadow" ||
        rest === "-size" ||
        /^-\[.*(all|width|height|box-shadow|padding).*\]$/.test(rest)
      ) {
        out.push(token);
      }
    }
  }
  return out;
}

/** Every inline `scaleX(n)` under `root`, as numbers. */
export function scaleXFills(root: Element): number[] {
  const out: number[] = [];
  for (const el of [root, ...root.querySelectorAll("*")] as HTMLElement[]) {
    const m = (el.style?.transform ?? "").match(/scaleX\(\s*([\d.eE+-]+)\s*\)/);
    if (m) out.push(Number(m[1]));
  }
  return out;
}

/** Every inline percentage `width` under `root`. */
export function percentWidths(root: Element): string[] {
  const out: string[] = [];
  for (const el of [root, ...root.querySelectorAll("*")] as HTMLElement[]) {
    const w = el.style?.width ?? "";
    if (/%$/.test(w)) out.push(w);
  }
  return out;
}
