type Phase = "pending" | "shown" | "flash";

interface ActivePress {
  phase: Phase;
  target: Element;
  pointerId: number;
  startX: number;
  startY: number;
  downAt: number;
  timer: number | null;
}

const PRESS_DELAY_MS = 80;
const MOVE_CANCEL_PX = 10;
const FLASH_MS = 100;

function isTouchLike(pointerType: string): boolean {
  return pointerType === "touch" || pointerType === "pen";
}

function isIgnoredTarget(target: Element): boolean {
  return (
    target.closest("[contenteditable], .cm-editor, [data-press-ignore]") !== null
  );
}

function startTracker(): () => void {
  let active: ActivePress | null = null;
  let marked: Element[] = [];

  const clearMarked = () => {
    for (const el of marked) el.removeAttribute("data-pressed");
    marked = [];
  };

  const showPress = (target: Element) => {
    clearMarked();
    if (isIgnoredTarget(target)) return;
    const elements: Element[] = [];
    for (
      let el: Element | null = target;
      el && el !== document.documentElement;
      el = el.parentElement
    ) {
      elements.push(el);
      el.setAttribute("data-pressed", "");
    }
    marked = elements;
  };

  const endPress = () => {
    if (!active) {
      clearMarked();
      return;
    }
    if (active.timer !== null) window.clearTimeout(active.timer);
    active = null;
    clearMarked();
  };

  const onPointerDown = (event: PointerEvent) => {
    if (event.pointerType === "mouse") {
      document.documentElement.removeAttribute("data-input");
      return;
    }
    if (!isTouchLike(event.pointerType)) return;

    document.documentElement.setAttribute("data-input", "touch");
    endPress();
    if (!event.isPrimary) return;

    const target = event.target;
    if (!(target instanceof Element)) return;
    if (isIgnoredTarget(target)) return;

    const press: ActivePress = {
      phase: "pending",
      target,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      downAt: performance.now(),
      timer: null,
    };
    press.timer = window.setTimeout(() => {
      if (active !== press) return;
      press.timer = null;
      press.phase = "shown";
      showPress(press.target);
    }, PRESS_DELAY_MS);
    active = press;
  };

  const onPointerMove = (event: PointerEvent) => {
    if (!active || event.pointerId !== active.pointerId) return;
    if (active.phase !== "pending") return;
    if (!isTouchLike(event.pointerType)) return;
    const dx = event.clientX - active.startX;
    const dy = event.clientY - active.startY;
    if (Math.hypot(dx, dy) > MOVE_CANCEL_PX) endPress();
  };

  const onPointerUp = (event: PointerEvent) => {
    if (!active || event.pointerId !== active.pointerId) return;
    if (!isTouchLike(event.pointerType)) return;

    if (active.phase === "pending") {
      if (performance.now() - active.downAt < PRESS_DELAY_MS) {
        if (active.timer !== null) window.clearTimeout(active.timer);
        active.timer = null;
        active.phase = "flash";
        showPress(active.target);
        const press = active;
        press.timer = window.setTimeout(() => {
          if (active !== press) return;
          press.timer = null;
          active = null;
          clearMarked();
        }, FLASH_MS);
      } else {
        endPress();
      }
      return;
    }

    if (active.phase === "shown") endPress();
  };

  const onPointerCancel = (event: PointerEvent) => {
    if (!active || event.pointerId !== active.pointerId) return;
    if (!isTouchLike(event.pointerType)) return;
    endPress();
  };

  const onScroll = (event: Event) => {
    if (!active || active.phase === "flash") return;
    const target = event.target;
    if (target instanceof Node && target.contains(active.target)) endPress();
  };

  const onVisibilityChange = () => {
    if (document.visibilityState === "hidden" || document.hidden) endPress();
  };

  const onPageHide = () => {
    endPress();
  };

  document.addEventListener("pointerdown", onPointerDown, true);
  document.addEventListener("pointermove", onPointerMove, true);
  document.addEventListener("pointerup", onPointerUp, true);
  document.addEventListener("pointercancel", onPointerCancel, true);
  document.addEventListener("scroll", onScroll, { capture: true, passive: true });
  document.addEventListener("visibilitychange", onVisibilityChange);
  window.addEventListener("pagehide", onPageHide);

  return () => {
    endPress();
    document.removeEventListener("pointerdown", onPointerDown, true);
    document.removeEventListener("pointermove", onPointerMove, true);
    document.removeEventListener("pointerup", onPointerUp, true);
    document.removeEventListener("pointercancel", onPointerCancel, true);
    document.removeEventListener("scroll", onScroll, true);
    document.removeEventListener("visibilitychange", onVisibilityChange);
    window.removeEventListener("pagehide", onPageHide);
  };
}

let trackerCleanup: (() => void) | null = null;
let mountCount = 0;

export function installPressTracker(): () => void {
  if (
    typeof window === "undefined" ||
    typeof document === "undefined" ||
    typeof window.PointerEvent === "undefined"
  ) {
    return () => {};
  }

  mountCount += 1;
  if (!trackerCleanup) trackerCleanup = startTracker();

  let released = false;
  return () => {
    if (released) return;
    released = true;
    mountCount -= 1;
    if (mountCount === 0 && trackerCleanup) {
      trackerCleanup();
      trackerCleanup = null;
    }
  };
}
