"use client";

import type { ReactNode } from "react";
import { createPortal } from "react-dom";

import { DismissScrim } from "./DismissScrim";

const SCRIM = "fixed inset-0 z-30 bg-black/30 animate-backdrop-in";

const PANEL =
  "fixed inset-x-2 bottom-[calc(1rem+var(--resting-strip,env(safe-area-inset-bottom,0px)))] z-40 max-h-[60vh] overflow-y-auto rounded-2xl border border-bg-border bg-bg-primary py-1 shadow-lg";

export interface PhoneMenuSheetProps {
  onDismiss: () => void;
  disabled?: boolean;
  label?: string;
  children: ReactNode;
}

export function PhoneMenuSheet({
  onDismiss,
  disabled = false,
  label,
  children,
}: PhoneMenuSheetProps) {
  return createPortal(
    <DismissScrim onDismiss={onDismiss} disabled={disabled} className={SCRIM}>
      <div role="menu" aria-label={label} className={PANEL}>
        {children}
      </div>
    </DismissScrim>,
    document.body,
  );
}
