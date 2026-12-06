import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { isListedThreadLineage } from "@t3tools/contracts/orchestrationV2";
import { useRouter } from "@tanstack/react-router";
import { msg, useMessages } from "gt-react";

import { SPLIT_VIEW_MEDIA_QUERY } from "../components/splitView/splitPaneContext";
import { toastManager } from "../components/ui/toast";
import {
  addSplitPane,
  focusedSplitPane,
  MAX_SPLIT_PANES,
  removeSplitPane,
  replaceSplitPaneTarget,
  resolveSplitLayout,
  setSplitPaneCount,
  splitPaneTargetKey,
  useSplitViewStore,
  type SplitLayout,
} from "../splitViewStore";
import { readThreadShells } from "../state/entities";
import {
  buildDraftThreadRouteParams,
  buildThreadRouteParams,
  resolveThreadRouteTarget,
  type ThreadRouteTarget,
} from "../threadRoutes";

/** Most recently active threads first; settled ones only after every active one. */
function recentThreadTargets(): ThreadRouteTarget[] {
  return readThreadShells()
    .filter(
      (thread) =>
        thread.archivedAt === null &&
        thread.deletedAt === null &&
        isListedThreadLineage(thread.lineage),
    )
    .toSorted(
      (left, right) =>
        Number(left.settledAt !== null) - Number(right.settledAt !== null) ||
        right.updatedAt.localeCompare(left.updatedAt),
    )
    .map((thread) => ({
      kind: "server",
      threadRef: scopeThreadRef(thread.environmentId, thread.id),
    }));
}

/**
 * Every way to change the split layout. The routed thread is the focused pane, so anything
 * that moves focus is a navigation, ordered around the store write so the route never names a
 * thread the layout is about to drop.
 */
export function useSplitViewActions() {
  const router = useRouter();
  const m = useMessages();

  const navigateToTarget = (target: ThreadRouteTarget, options: { replace: boolean }) =>
    target.kind === "server"
      ? router.navigate({
          to: "/$environmentId/$threadId",
          params: buildThreadRouteParams(target.threadRef),
          replace: options.replace,
        })
      : router.navigate({
          to: "/draft/$draftId",
          params: buildDraftThreadRouteParams(target.draftId),
          replace: options.replace,
        });

  /** The layout as rendered right now, or null away from a thread route. */
  const readLayout = (): SplitLayout | null => {
    const params = router.state.matches[router.state.matches.length - 1]?.params ?? {};
    const routeTarget = resolveThreadRouteTarget(params);
    return routeTarget
      ? resolveSplitLayout(useSplitViewStore.getState().layout, routeTarget)
      : null;
  };
  const setLayout = (layout: SplitLayout) => useSplitViewStore.getState().setLayout(layout);
  const closePane = async (paneId: string) => {
    const layout = readLayout();
    if (!layout || layout.panes.length <= 1) return;
    const next = removeSplitPane(layout, paneId);
    const nextFocused = focusedSplitPane(next);
    if (layout.focusedPaneId === paneId && nextFocused) {
      await navigateToTarget(nextFocused.target, { replace: true });
    }
    setLayout(next);
  };

  return {
    /** Focus is not a history entry: Back should leave the split, not replay pane clicks. */
    focusPane: (paneId: string) => {
      const pane = readLayout()?.panes.find((candidate) => candidate.id === paneId);
      if (pane) void navigateToTarget(pane.target, { replace: true });
    },
    /** Whether `openBeside` would add a pane: room on screen, a free slot, thread not shown yet. */
    canOpenBeside: (target: ThreadRouteTarget): boolean => {
      const layout = readLayout();
      const targetKey = splitPaneTargetKey(target);
      return (
        layout !== null &&
        layout.panes.length < MAX_SPLIT_PANES &&
        layout.panes.every((pane) => splitPaneTargetKey(pane.target) !== targetKey) &&
        window.matchMedia(SPLIT_VIEW_MEDIA_QUERY).matches
      );
    },
    /** Opens a thread in its own pane next to the focused one, or focuses the pane it already has. */
    openBeside: async (target: ThreadRouteTarget) => {
      const layout = readLayout();
      if (layout) setLayout(addSplitPane(layout, target));
      await navigateToTarget(target, { replace: false });
    },
    closePane,
    /**
     * For a pane whose thread can no longer show there. `to` is the thread it became, such as a
     * promoted draft's; null means the thread is gone, which closes the pane.
     */
    leavePane: async (paneId: string, to: ScopedThreadRef | null) => {
      const layout = readLayout();
      if (!layout) return;
      if (to === null) {
        await closePane(paneId);
      } else if (layout.focusedPaneId === paneId) {
        await navigateToTarget({ kind: "server", threadRef: to }, { replace: true });
      } else {
        setLayout(replaceSplitPaneTarget(layout, paneId, { kind: "server", threadRef: to }));
      }
    },
    /** Grows by pulling in the most recent threads that are not already on screen. */
    setPaneCount: (count: number) => {
      const layout = readLayout();
      if (!layout) return;
      const next = setSplitPaneCount(layout, count, recentThreadTargets());
      if (next === layout) {
        toastManager.add({ type: "info", title: m(msg("No other threads to show")) });
        return;
      }
      setLayout(next);
    },
  };
}
