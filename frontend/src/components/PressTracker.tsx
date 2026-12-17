"use client";

import { useEffect } from "react";

import { installPressTracker } from "@/lib/pressTracker";

export function PressTracker() {
  useEffect(() => installPressTracker(), []);
  return null;
}
