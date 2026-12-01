"use client";

import {
  createContext,
  useCallback,
  useContext,
  useSyncExternalStore,
  type ReactNode,
  type Ref,
} from "react";

import type { FindMarksValue } from "@/components/FileDetail/find/types";
import type { QueuePageState } from "@/components/queue/QueuePageContext";
import { getFileRecord } from "@/lib/fileRecordStatus";
import type { MediaController } from "@/lib/mediaController";
import type { RemovedEvent } from "@/lib/playerSessionEvents";
import { playerKind, type PlayerKind } from "@/lib/playerKind";
import { isNativeShell, shellKeepsSession } from "@/lib/nativeBridge";
import { noteRouteCommit, takeRouteTraversal } from "@/lib/navigationKind";
import { refreshMediaClock } from "@/lib/mediaClock";

export interface PlayerRoute {
  pathname: string;
  query: string;
}

export function routeFileId(route: PlayerRoute): string | null {
  return new URLSearchParams(route.query).get("file");
}

export function routeTime(route: PlayerRoute): number | undefined {
  const raw = new URLSearchParams(route.query).get("t");
  if (raw === null) return undefined;
  const value = Number(raw);
  return Number.isFinite(value) ? value : undefined;
}

function assignRef<T>(ref: Ref<T> | undefined, value: T | null): void {
  if (!ref) return;
  if (typeof ref === "function") {
    ref(value);
    return;
  }
  (ref as { current: T | null }).current = value;
}

export interface PlayerSlotRegistration {
  id: string;
  slotEl: HTMLElement | null;
  player: ReactNode;
  queuePage: QueuePageState | null;
  findMarks: FindMarksValue;
  fileId: string | null;
  kind: PlayerKind | null;
  initialTime?: number;
  autoPlay?: boolean;
  drive?: string;
  folderPath?: string;
  /** The title the slot registered when the session began; the box's strip. */
  title?: string;
  onMediaController?: (mc: MediaController | null) => void;
  onEnded?: () => void;
  videoRef?: Ref<HTMLVideoElement>;
}

export type SessionState = "attached" | "pending" | "detached";

interface SessionApi {
  controller: MediaController | null;
  videoEl: HTMLVideoElement | null;
  onMediaController: (mc: MediaController | null) => void;
  onEnded: () => void;
  ref: { current: HTMLVideoElement | null };
}

export interface LayerSession {
  key: number;
  fileId: string | null;
  kind: PlayerKind | null;
  state: SessionState;
  slotId: string | null;
  player: ReactNode;
  registration: PlayerSlotRegistration | null;
  renderInitialTime: number | undefined;
  lastSlotInitialTime: number | undefined;
  lastUrl: PlayerRoute | null;
  restoring: boolean;
  hasAttached: boolean;
  drive: string | null;
  folderPath: string | null;
  title: string;
  api: SessionApi;
}

const PENDING_DEADLINE_MS = 1000;

/**
 * Whether a committed route may be the swipe's destination: the page itself
 * is not a player page, and a file page has answered with a non-player record.
 * Unread and failed records are not known, so they are not remembered.
 */
export function rememberableRoute(route: PlayerRoute): boolean {
  // `/files/{id}` commits on the client before its server redirect lands on
  // the file page, and pushing it again would only reopen that page.
  if (route.pathname.startsWith("/files/")) return false;
  const fileId = routeFileId(route);
  if (fileId === null) return true;
  const record = getFileRecord(fileId);
  if (!record || record.status === "failed") return false;
  return playerKind(record.file) === null;
}

function driveFolderHref(drive: string | null, folderPath: string | null): string | null {
  if (!drive) return null;
  const base = `/drive/${encodeURIComponent(drive)}`;
  const path = (folderPath ?? "")
    .split("/")
    .filter(Boolean)
    .map(encodeURIComponent)
    .join("/");
  return path ? `${base}/${path}` : base;
}

function readTime(session: LayerSession): number | undefined {
  try {
    const time = session.api.controller?.getCurrentTime();
    return typeof time === "number" && Number.isFinite(time) ? time : undefined;
  } catch {
    return undefined;
  }
}

function isPlaying(controller: MediaController | null): boolean {
  if (!controller) return false;
  try {
    return !controller.isPaused();
  } catch {
    return false;
  }
}

function inFolder(folderPath: string | null, path: string): boolean {
  if (folderPath === null) return false;
  const target = path.replace(/\/+$/, "");
  const file = folderPath.replace(/\/+$/, "");
  if (target === "") return true;
  return file === target || file.startsWith(`${target}/`);
}

/**
 * One session at most. The player element is the one the first slot built and
 * stays in the layer's frame for the whole session; a later slot of the same
 * file re-renders that element's props rather than mounting a second one.
 */
export class PlayerLayerStore {
  private readonly slots = new Map<string, PlayerSlotRegistration>();
  private readonly listeners = new Set<() => void>();
  private session: LayerSession | null = null;
  private servedId: string | null = null;
  private route: PlayerRoute = { pathname: "", query: "" };
  private committedRoute: PlayerRoute | null = null;
  private pendingSince = 0;
  private deadline: ReturnType<typeof setTimeout> | null = null;
  /** When the swipe asked for the box; the first leave within 1 s uses it. */
  private minimizingSince: number | null = null;
  private keySeq = 0;
  private version = 0;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getVersion = (): number => this.version;

  getServedId = (): string | null =>
    this.session?.state === "attached" ? this.servedId : null;

  getServed = (): PlayerSlotRegistration | null => {
    if (this.session?.state !== "attached") return null;
    return this.servedId === null ? null : (this.slots.get(this.servedId) ?? null);
  };

  getSession = (): LayerSession | null => this.session;

  getRoute = (): PlayerRoute => this.route;

  /** Set from the provider's render so a slot's layout effect sees the URL. */
  setRoute(route: PlayerRoute): void {
    this.route = route;
  }

  /** A page that is not the session's own may not start its player first. */
  blocksFile(fileId: string | null): boolean {
    const session = this.session;
    if (!session || session.fileId === null) return false;
    return session.fileId !== fileId;
  }

  register = (registration: PlayerSlotRegistration): void => {
    this.slots.set(registration.id, registration);
    const session = this.session;
    if (!session) {
      this.startSession(registration);
      this.publish();
      return;
    }
    if (session.state === "attached") {
      if (session.slotId === registration.id) this.update(registration);
      return;
    }
    if (session.fileId !== null && registration.fileId === session.fileId) {
      this.attachExisting(registration);
      this.publish();
    }
  };

  update = (registration: PlayerSlotRegistration): void => {
    this.slots.set(registration.id, registration);
    const session = this.session;
    if (!session || session.state !== "attached" || session.slotId !== registration.id) {
      return;
    }
    session.player = registration.player;
    session.registration = registration;
    if (registration.drive !== undefined) session.drive = registration.drive;
    if (registration.folderPath !== undefined) session.folderPath = registration.folderPath;
    if (registration.initialTime !== session.lastSlotInitialTime) {
      const traversed = takeRouteTraversal(this.route);
      const requested = registration.initialTime;
      if (!traversed && requested !== undefined && Number.isFinite(requested)) {
        if (session.kind === "video") {
          try {
            session.api.controller?.seek(requested);
          } catch {
            // The player may not be ready for a seek yet.
          }
        }
        session.renderInitialTime = requested;
      } else {
        session.renderInitialTime = readTime(session) ?? requested;
      }
      session.lastSlotInitialTime = requested;
    }
    this.publish();
  };

  unregister = (id: string): void => {
    if (!this.slots.delete(id)) return;
    const session = this.session;
    if (session && session.slotId === id) {
      const minimizing = this.takeMinimizeMark();
      if (this.canBox(session, minimizing)) this.promotePending(session);
      else this.closeSession(false);
    }
    this.publish();
  };

  /** The route and the destination's record have committed. */
  resolve = (): void => {
    const session = this.session;
    if (!session) return;
    const fileId = routeFileId(this.route);

    if (session.state === "attached") {
      if (fileId === null || fileId === session.fileId) {
        session.lastUrl = this.route;
      }
      return;
    }

    if (session.state === "pending") {
      if (fileId === null) {
        this.detach();
        return;
      }
      if (session.fileId !== null && fileId === session.fileId) {
        const registration = this.findSlotFor(fileId);
        if (registration) {
          this.attachExisting(registration);
          this.publish();
          return;
        }
        if (Date.now() - this.pendingSince >= PENDING_DEADLINE_MS) this.detach();
        return;
      }
      const record = getFileRecord(fileId);
      if (!record) {
        if (Date.now() - this.pendingSince >= PENDING_DEADLINE_MS) this.detach();
        return;
      }
      if (record.status === "failed") {
        this.detach();
        return;
      }
      if (playerKind(record.file) !== null) {
        this.closeSession(false);
        return;
      }
      this.detach();
      return;
    }

    if (fileId === null || fileId === session.fileId) return;
    const record = getFileRecord(fileId);
    if (record?.status === "ok" && playerKind(record.file) !== null) {
      this.closeSession(false);
    }
  };

  /**
   * The frame's route effect has run for the route now in `this.route`.
   * A Restore that landed elsewhere must not suppress a later `t` link.
   */
  commitRoute = (): void => {
    const previous = this.committedRoute;
    if (
      previous &&
      previous.pathname === this.route.pathname &&
      previous.query === this.route.query
    ) {
      return;
    }
    this.committedRoute = { ...this.route };
    if (this.session) this.session.restoring = false;
    noteRouteCommit(this.route);
  };

  /** A trash or purge from this tab answered for a file or folder. */
  noteRemoval = (event: RemovedEvent): void => {
    const session = this.session;
    if (!session || session.fileId === null) return;
    if (event.kind === "file") {
      if (event.id === session.fileId) this.closeSession(true);
      return;
    }
    if (session.drive !== event.drive) return;
    if (inFolder(session.folderPath, event.path)) this.closeSession(true);
  };

  close = (): void => {
    this.closeSession(true);
  };

  /**
   * The swipe down asked for the box. The destination is pushed only after
   * the file is known to be boxable, so an audio page or a player with no
   * controller neither navigates nor changes anything.
   */
  minimize = (
    rememberedHref: string | null,
    navigate?: (href: string) => void,
  ): void => {
    const session = this.session;
    if (!session || session.state !== "attached") return;
    if (this.minimizingSince !== null) return;
    if (!this.canMinimize(session)) return;
    const href = rememberedHref ?? driveFolderHref(session.drive, session.folderPath);
    if (!href || !navigate) return;
    this.minimizingSince = Date.now();
    navigate(href);
  };

  getRestoreHref = (): string | null => {
    const session = this.session;
    if (!session?.lastUrl) return null;
    session.restoring = true;
    const params = new URLSearchParams(session.lastUrl.query);
    params.delete("t");
    params.delete("find");
    const search = params.toString();
    return `${session.lastUrl.pathname}${search ? `?${search}` : ""}`;
  };

  /**
   * What the mini player's key would do now: the box's way in, its way out, or
   * nothing between.
   */
  miniPlayerAction(): "minimize" | "restore" | null {
    const session = this.session;
    if (!session) return null;
    if (session.state === "attached") {
      if (this.minimizingSince !== null) return null;
      return this.canMinimize(session) ? "minimize" : null;
    }
    return session.state === "detached" && session.lastUrl !== null
      ? "restore"
      : null;
  }

  private findSlotFor(fileId: string): PlayerSlotRegistration | null {
    for (const registration of this.slots.values()) {
      if (registration.fileId === fileId) return registration;
    }
    return null;
  }

  private createApi(session: LayerSession): SessionApi {
    const currentSession = () => this.session;
    const api: SessionApi = {
      controller: null,
      videoEl: null,
      onMediaController: (mc) => {
        api.controller = mc;
        if (currentSession() !== session) return;
        if (session.state === "attached") {
          session.registration?.onMediaController?.(mc);
        }
        // A controller is what the box's way in needs, and the sheet lists
        // keys from a render: a late one must reach both.
        this.publish();
      },
      onEnded: () => {
        if (currentSession() === session && session.state === "attached") {
          session.registration?.onEnded?.();
        }
      },
      ref: {
        get current() {
          return api.videoEl;
        },
        set current(value: HTMLVideoElement | null) {
          api.videoEl = value;
          if (currentSession() === session && session.state === "attached") {
            assignRef(session.registration?.videoRef, value);
          }
        },
      },
    };
    return api;
  }

  private startSession(registration: PlayerSlotRegistration): void {
    this.keySeq += 1;
    const session: LayerSession = {
      key: this.keySeq,
      fileId: registration.fileId,
      kind: registration.kind,
      state: "attached",
      slotId: registration.id,
      player: registration.player,
      registration,
      renderInitialTime: registration.initialTime,
      lastSlotInitialTime: registration.initialTime,
      lastUrl: this.route,
      restoring: false,
      hasAttached: true,
      drive: registration.drive ?? null,
      folderPath: registration.folderPath ?? null,
      title: registration.title ?? "",
      api: undefined as unknown as SessionApi,
    };
    session.api = this.createApi(session);
    this.session = session;
    this.servedId = registration.id;
    this.forwardTo(registration, session);
  }

  private attachExisting(registration: PlayerSlotRegistration): void {
    const session = this.session;
    if (!session) {
      this.startSession(registration);
      return;
    }
    session.state = "attached";
    session.slotId = registration.id;
    session.player = registration.player;
    session.registration = registration;
    if (registration.drive !== undefined) session.drive = registration.drive;
    if (registration.folderPath !== undefined) session.folderPath = registration.folderPath;
    this.servedId = registration.id;
    session.lastUrl = this.route;

    const traversed = takeRouteTraversal(this.route);
    const requested = routeTime(this.route);
    if (session.restoring) {
      session.restoring = false;
      session.renderInitialTime = readTime(session) ?? registration.initialTime;
    } else if (
      requested !== undefined &&
      Number.isFinite(requested) &&
      !traversed
    ) {
      if (session.kind === "video") {
        try {
          session.api.controller?.seek(requested);
        } catch {
          // The player may not be ready for a seek yet.
        }
      }
      session.renderInitialTime = requested;
    } else {
      session.renderInitialTime = readTime(session) ?? registration.initialTime;
    }
    session.lastSlotInitialTime = registration.initialTime;
    session.hasAttached = true;

    this.forwardTo(registration, session);
    if (session.kind === "video" && registration.autoPlay) {
      try {
        session.api.controller?.play();
      } catch {
        // Nothing to start yet.
      }
    }
  }

  private forwardTo(
    registration: PlayerSlotRegistration,
    session: LayerSession,
  ): void {
    registration.onMediaController?.(session.api.controller);
    assignRef(registration.videoRef, session.api.videoEl);
  }

  /**
   * Whether the swipe may minimize this player: a boxable file that has a
   * controller. The playing gate is the leave's, not the swipe's, because the
   * swipe asks for the box explicitly.
   */
  private canMinimize(session: LayerSession): boolean {
    if (session.fileId === null) return false;
    if (session.kind !== "video" && session.kind !== "loft") return false;
    if (typeof window === "undefined") return false;
    // A shell below version 5 cannot keep the session; a version-5 one can.
    if (isNativeShell() && !shellKeepsSession()) return false;
    return session.api.controller !== null;
  }

  /** The swipe's mark is good for the first leave within its second, once. */
  private takeMinimizeMark(): boolean {
    const at = this.minimizingSince;
    this.minimizingSince = null;
    return at !== null && Date.now() - at <= PENDING_DEADLINE_MS;
  }

  private canBox(session: LayerSession, minimizing = false): boolean {
    if (session.fileId === null) return false;
    if (session.kind !== "video" && session.kind !== "loft") return false;
    if (typeof window === "undefined") return false;
    if (isNativeShell() && !shellKeepsSession()) return false;
    if (session.api.controller === null) return false;
    if (minimizing) return true;
    return isPlaying(session.api.controller);
  }

  private promotePending(session: LayerSession): void {
    session.state = "pending";
    session.slotId = null;
    session.registration = null;
    this.servedId = null;
    if (session.api.controller) refreshMediaClock(session.api.controller);
    this.pendingSince = Date.now();
    this.clearDeadline();
    this.deadline = setTimeout(() => {
      this.deadline = null;
      const current = this.session;
      if (current === session && current.state === "pending") {
        this.detach();
      }
    }, PENDING_DEADLINE_MS);
  }

  private detach(): void {
    const session = this.session;
    if (!session || session.state !== "pending") return;
    session.state = "detached";
    this.clearDeadline();
    this.publish();
  }

  private clearDeadline(): void {
    if (this.deadline === null) return;
    clearTimeout(this.deadline);
    this.deadline = null;
  }

  private closeSession(pause: boolean): void {
    const session = this.session;
    if (!session) return;
    const excludeSlot = session.slotId;
    const excludeFile = session.fileId;
    if (pause) {
      try {
        session.api.controller?.pause();
      } catch {
        // Already gone.
      }
    }
    this.session = null;
    this.servedId = null;
    this.clearDeadline();
    for (const [id, registration] of this.slots) {
      if (id === excludeSlot) continue;
      if (excludeFile !== null && registration.fileId === excludeFile) continue;
      this.startSession(registration);
      break;
    }
    this.publish();
  }

  private publish(): void {
    this.version += 1;
    for (const listener of this.listeners) listener();
  }
}

export const PlayerLayerContext = createContext<PlayerLayerStore | null>(null);

export function usePlayerLayerStore(): PlayerLayerStore | null {
  return useContext(PlayerLayerContext);
}

const noopSubscribe = () => () => {};

/** True while another file's player owns the layer, so this page must wait. */
export function usePlayerSessionBlocks(fileId: string | null): boolean {
  const store = usePlayerLayerStore();
  const subscribe = useCallback(
    (listener: () => void) => (store ? store.subscribe(listener) : noopSubscribe()),
    [store],
  );
  const getSnapshot = useCallback(
    () => (store ? store.blocksFile(fileId) : false),
    [store, fileId],
  );
  return useSyncExternalStore(subscribe, getSnapshot, () => false);
}
