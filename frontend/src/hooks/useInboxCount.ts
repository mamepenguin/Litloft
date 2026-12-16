"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { getInboxCount } from "@/lib/api";
import { useWebSocketRefresh } from "@/hooks/useWebSocketRefresh";

export interface InboxCountState {
  count: number;
  /** The drive the state belongs to; null until one has been selected. */
  drive: string | null;
  /** True once a request for this drive has settled, success or failure. */
  answered: boolean;
  /** True when the latest request for this drive failed. */
  failed: boolean;
  /** True when this drive has had a successful answer since it was selected. */
  succeeded: boolean;
}

const UNLOADED: InboxCountState = {
  count: 0,
  drive: null,
  answered: false,
  failed: false,
  succeeded: false,
};

export function useInboxCountState(drive: string | null): InboxCountState {
  const [state, setState] = useState<InboxCountState>(UNLOADED);
  const requestRef = useRef(0);

  const load = useCallback(async () => {
    if (!drive) {
      setState(UNLOADED);
      return;
    }
    const request = ++requestRef.current;
    try {
      const open = await getInboxCount(drive);
      if (requestRef.current === request) {
        setState({ count: open, drive, answered: true, failed: false, succeeded: true });
      }
    } catch {
      if (requestRef.current === request) {
        // Keep the last count, as the sidebar always has.
        setState((prev) => ({
          count: prev.count,
          drive,
          answered: true,
          failed: true,
          succeeded: prev.succeeded,
        }));
      }
    }
  }, [drive]);

  useEffect(() => {
    setState({ ...UNLOADED, drive });
    void load();
  }, [drive, load]);

  useWebSocketRefresh(
    ["inbox.updated", "drive.structure_changed"],
    () => {
      void load();
    },
    drive ?? undefined,
  );

  return state;
}

/** The open arrivals of the drive the sidebar is standing in. */
export function useInboxCount(drive: string | null): number {
  return useInboxCountState(drive).count;
}
