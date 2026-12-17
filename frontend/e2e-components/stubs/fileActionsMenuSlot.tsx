import type { ReactElement } from "react";

const ROWS = ["Addon action 1", "Addon action 2", "Addon action 3", "Addon action 4"];

export function FileActionsMenuSlot(): ReactElement {
  return (
    <>
      {ROWS.map((label) => (
        <button
          key={label}
          type="button"
          role="menuitem"
          className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-text-muted hover:bg-bg-elevated hover:text-text-primary"
        >
          {label}
        </button>
      ))}
    </>
  );
}
