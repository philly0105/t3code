/**
 * Split view layout: which threads share the chat area, and which pane had focus last.
 *
 * The router stays the source of truth for the focused pane: the route's thread is always
 * the focused one, so the sidebar, command palette, shortcuts and document title follow it
 * without knowing panes exist. This store only remembers the other panes.
 */
import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import { ScopedThreadRef } from "@t3tools/contracts/environment";
import * as Schema from "effect/Schema";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { DraftId } from "./composerDraftStore";
import { resolveStorage } from "./lib/storage";
import type { ThreadRouteTarget } from "./threadRoutes";

export const MAX_SPLIT_PANES = 4;

const SPLIT_VIEW_STORAGE_KEY = "t3code:split-view:v1";

export interface SplitPane {
  /** Stable for the life of the pane, so swapping its thread never remounts the view. */
  readonly id: string;
  readonly target: ThreadRouteTarget;
}

export interface SplitLayout {
  readonly panes: ReadonlyArray<SplitPane>;
  readonly focusedPaneId: string | null;
}

export const EMPTY_SPLIT_LAYOUT: SplitLayout = { panes: [], focusedPaneId: null };

export function splitPaneTargetKey(target: ThreadRouteTarget): string {
  return target.kind === "server"
    ? `server:${scopedThreadKey(target.threadRef)}`
    : `draft:${target.draftId}`;
}

function nextPaneId(panes: ReadonlyArray<SplitPane>): string {
  const used = new Set(panes.map((pane) => pane.id));
  let index = 1;
  while (used.has(`pane-${index}`)) index += 1;
  return `pane-${index}`;
}

function focusedPaneIndex(layout: SplitLayout): number {
  return Math.max(
    0,
    layout.panes.findIndex((pane) => pane.id === layout.focusedPaneId),
  );
}

export function focusedSplitPane(layout: SplitLayout): SplitPane | null {
  return layout.panes[focusedPaneIndex(layout)] ?? null;
}

/**
 * Fits the stored layout to the route. A routed thread that already has a pane takes focus
 * there; any other thread replaces whatever the focused pane was showing. Returns the input
 * unchanged when it already agrees with the route.
 */
export function resolveSplitLayout(
  layout: SplitLayout,
  routeTarget: ThreadRouteTarget,
): SplitLayout {
  if (layout.panes.length === 0) {
    const id = nextPaneId(layout.panes);
    return { panes: [{ id, target: routeTarget }], focusedPaneId: id };
  }
  const routeKey = splitPaneTargetKey(routeTarget);
  const routed = layout.panes.find((pane) => splitPaneTargetKey(pane.target) === routeKey);
  if (routed) {
    return routed.id === layout.focusedPaneId ? layout : { ...layout, focusedPaneId: routed.id };
  }
  const index = focusedPaneIndex(layout);
  const focused = layout.panes[index]!;
  return {
    panes: layout.panes.map((pane, paneIndex) =>
      paneIndex === index ? { id: pane.id, target: routeTarget } : pane,
    ),
    focusedPaneId: focused.id,
  };
}

/** Opens `target` in a new pane right after the focused one. No-op when it is already open or the layout is full. */
export function addSplitPane(layout: SplitLayout, target: ThreadRouteTarget): SplitLayout {
  const key = splitPaneTargetKey(target);
  if (
    layout.panes.length >= MAX_SPLIT_PANES ||
    layout.panes.some((pane) => splitPaneTargetKey(pane.target) === key)
  ) {
    return layout;
  }
  const insertAt = layout.panes.length === 0 ? 0 : focusedPaneIndex(layout) + 1;
  const pane: SplitPane = { id: nextPaneId(layout.panes), target };
  return {
    panes: [...layout.panes.slice(0, insertAt), pane, ...layout.panes.slice(insertAt)],
    focusedPaneId: layout.focusedPaneId,
  };
}

/** Removes a pane. Focus moves to the neighbor when the focused pane goes away. */
export function removeSplitPane(layout: SplitLayout, paneId: string): SplitLayout {
  const index = layout.panes.findIndex((pane) => pane.id === paneId);
  if (index < 0) return layout;
  const panes = layout.panes.filter((pane) => pane.id !== paneId);
  const focusedPaneId =
    layout.focusedPaneId === paneId
      ? (panes[Math.max(0, index - 1)]?.id ?? null)
      : layout.focusedPaneId;
  return { panes, focusedPaneId };
}

export function replaceSplitPaneTarget(
  layout: SplitLayout,
  paneId: string,
  target: ThreadRouteTarget,
): SplitLayout {
  const key = splitPaneTargetKey(target);
  if (layout.panes.some((pane) => pane.id !== paneId && splitPaneTargetKey(pane.target) === key)) {
    // The thread already has its own pane; keeping both would show it twice.
    return removeSplitPane(layout, paneId);
  }
  return {
    ...layout,
    panes: layout.panes.map((pane) => (pane.id === paneId ? { id: pane.id, target } : pane)),
  };
}

/**
 * Grows or shrinks to `count` panes. Growing fills from `candidates` in order and stops early
 * when they run out; shrinking always keeps the focused pane.
 */
export function setSplitPaneCount(
  layout: SplitLayout,
  count: number,
  candidates: ReadonlyArray<ThreadRouteTarget>,
): SplitLayout {
  const target = Math.min(MAX_SPLIT_PANES, Math.max(1, count));
  if (layout.panes.length > target) {
    const focused = focusedSplitPane(layout);
    let othersToKeep = target - 1;
    const panes = layout.panes.filter((pane) => {
      if (pane.id === focused?.id) return true;
      if (othersToKeep === 0) return false;
      othersToKeep -= 1;
      return true;
    });
    return { panes, focusedPaneId: focused?.id ?? null };
  }
  // Appended rather than inserted beside the focused pane, so filling a grid keeps reading order.
  const panes = [...layout.panes];
  const openKeys = new Set(panes.map((pane) => splitPaneTargetKey(pane.target)));
  for (const candidate of candidates) {
    if (panes.length >= target) break;
    const key = splitPaneTargetKey(candidate);
    if (openKeys.has(key)) continue;
    openKeys.add(key);
    panes.push({ id: nextPaneId(panes), target: candidate });
  }
  return panes.length === layout.panes.length ? layout : { ...layout, panes };
}

const PersistedSplitLayout = Schema.Struct({
  panes: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      target: Schema.Union([
        Schema.Struct({ kind: Schema.Literal("server"), threadRef: ScopedThreadRef }),
        Schema.Struct({ kind: Schema.Literal("draft"), draftId: DraftId }),
      ]),
    }),
  ),
  focusedPaneId: Schema.NullOr(Schema.String),
});
const decodePersistedSplitLayout = Schema.decodeUnknownOption(PersistedSplitLayout);

/** Storage is user-editable and outlives schema changes, so anything unreadable resets to single view. */
export function sanitizePersistedSplitLayout(value: unknown): SplitLayout {
  const decoded = decodePersistedSplitLayout(value);
  if (decoded._tag === "None") return EMPTY_SPLIT_LAYOUT;
  const seenIds = new Set<string>();
  const seenTargets = new Set<string>();
  const panes = decoded.value.panes.filter((pane) => {
    const key = splitPaneTargetKey(pane.target);
    if (seenIds.has(pane.id) || seenTargets.has(key)) return false;
    seenIds.add(pane.id);
    seenTargets.add(key);
    return true;
  });
  return { panes: panes.slice(0, MAX_SPLIT_PANES), focusedPaneId: decoded.value.focusedPaneId };
}

interface SplitViewStoreState {
  layout: SplitLayout;
  setLayout: (layout: SplitLayout) => void;
}

export const useSplitViewStore = create<SplitViewStoreState>()(
  persist(
    (set) => ({
      layout: EMPTY_SPLIT_LAYOUT,
      setLayout: (layout) => set((state) => (state.layout === layout ? state : { layout })),
    }),
    {
      name: SPLIT_VIEW_STORAGE_KEY,
      storage: createJSONStorage(() =>
        resolveStorage(typeof window !== "undefined" ? window.localStorage : undefined),
      ),
      partialize: (state) => ({ layout: state.layout }),
      merge: (persisted, current) => ({
        ...current,
        layout: sanitizePersistedSplitLayout(
          typeof persisted === "object" && persisted !== null && "layout" in persisted
            ? persisted.layout
            : null,
        ),
      }),
    },
  ),
);
