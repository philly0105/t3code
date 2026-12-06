import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";

import {
  ComposerHandleContext,
  useComposerHandleContext,
  type ComposerHandleRef,
} from "../../composerHandleContext";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { useSplitViewActions } from "../../hooks/useSplitViewActions";
import { cn } from "../../lib/utils";
import { resolveSplitLayout, useSplitViewStore, type SplitPane } from "../../splitViewStore";
import type { ThreadRouteTarget } from "../../threadRoutes";
import type { ChatComposerHandle } from "../chat/ChatComposer";
import { ThreadRouteView } from "../ThreadRouteView";
import { SidebarInset } from "../ui/sidebar";
import {
  SPLIT_PANE_KEEP_FOCUS_ATTRIBUTE,
  SPLIT_VIEW_MEDIA_QUERY,
  SplitPaneContext,
} from "./splitPaneContext";

const SPLIT_PANE_SELECTOR = "[data-split-pane]";

/**
 * A pane's own composer handle. While the pane is focused it also feeds the app-wide handle, so
 * the command palette and file browser reach the composer the user is actually working in.
 */
function createPaneComposerHandle(appRef: ComposerHandleRef | null) {
  let handle: ChatComposerHandle | null = null;
  let forwarding = false;
  const ref: ComposerHandleRef = {
    get current() {
      return handle;
    },
    set current(next) {
      handle = next;
      if (forwarding && appRef) appRef.current = next;
    },
  };
  return {
    ref,
    setForwarding(next: boolean) {
      forwarding = next;
      if (!appRef) return;
      if (next) appRef.current = handle;
      else if (appRef.current === handle) appRef.current = null;
    },
  };
}

function SplitPaneFrame(props: {
  readonly pane: SplitPane;
  readonly index: number;
  /** Panes on screen. */
  readonly paneCount: number;
  readonly focused: boolean;
  /** False on viewports too small to split, where the layout controls are hidden. */
  readonly canSplit: boolean;
  /** Whether the layout holds other panes, on screen or not. */
  readonly hasOtherPanes: boolean;
  readonly background: boolean;
}) {
  const { pane, index, paneCount, focused, canSplit, hasOtherPanes, background } = props;
  const { focusPane, leavePane } = useSplitViewActions();
  const appComposerRef = useComposerHandleContext();
  const [composer] = useState(() => createPaneComposerHandle(appComposerRef));
  const frameRef = useRef<HTMLDivElement | null>(null);
  const focusedByPointerRef = useRef(false);
  const wasFocusedRef = useRef(focused);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- points the app-wide composer handle at this pane's composer while the pane is focused
  useLayoutEffect(() => {
    composer.setForwarding(focused);
    return () => composer.setForwarding(false);
  }, [composer, focused]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- moves DOM focus into the pane that just became the focused one
  useEffect(() => {
    const becameFocused = focused && !wasFocusedRef.current;
    wasFocusedRef.current = focused;
    if (!becameFocused) return;
    const focusedByPointer = focusedByPointerRef.current;
    focusedByPointerRef.current = false;
    if (!focusedByPointer) {
      composer.ref.current?.focusAtEnd();
      return;
    }
    // A click already put the caret or selection where the user wants it. Only make sure the
    // pane left behind is not still the one receiving keystrokes.
    const active = document.activeElement;
    if (!(active instanceof HTMLElement)) return;
    const activePane = active.closest(SPLIT_PANE_SELECTOR);
    if (activePane !== null && activePane !== frameRef.current) active.blur();
  }, [composer, focused]);

  const split = paneCount > 1;
  const columnCount = split ? 2 : 1;
  const spansRow = paneCount === 3 && index === 2;
  const row = Math.floor(index / columnCount);
  const column = index % columnCount;
  const reachesRightEdge = spansRow || column === columnCount - 1;
  const style = {
    ...(spansRow ? { gridColumn: "1 / -1" } : {}),
    // The titlebar reserves room for the sidebar toggle on the left and the native window
    // controls on the right. Only the panes that actually touch those corners need it.
    ...(index === 0 ? {} : { "--workspace-titlebar-content-left": "1.25rem" }),
    ...(row === 0 && reachesRightEdge
      ? {}
      : {
          "--workspace-controls-right": "0.75rem",
          "--workspace-native-controls-inset": "1.25rem",
        }),
  } as CSSProperties;

  return (
    <div
      ref={frameRef}
      data-split-pane={pane.id}
      className={cn(
        "relative flex min-h-0 min-w-0 flex-col overflow-hidden",
        // Makes the pane the containing block of a chat view's fixed titlebar controls.
        split && "[contain:layout]",
        column > 0 && "border-l border-border",
        row > 0 && "border-t border-border",
        // A header below the top row is not part of the window titlebar.
        row > 0 && "[&_.drag-region]:[-webkit-app-region:no-drag]",
        split &&
          focused &&
          "after:pointer-events-none after:absolute after:inset-0 after:z-[60] after:ring-1 after:ring-inset after:ring-ring/60",
      )}
      style={style}
      onPointerDownCapture={(event) => {
        if (focused) return;
        const keepsFocus =
          event.target instanceof Element &&
          event.target.closest(`[${SPLIT_PANE_KEEP_FOCUS_ATTRIBUTE}]`) !== null;
        if (keepsFocus) return;
        focusedByPointerRef.current = true;
        focusPane(pane.id);
      }}
      onFocusCapture={(event) => {
        // Tabbing straight from one pane into another takes the shortcuts along.
        if (
          !focused &&
          event.relatedTarget instanceof Element &&
          event.relatedTarget.closest(SPLIT_PANE_SELECTOR) !== null
        ) {
          focusedByPointerRef.current = true;
          focusPane(pane.id);
        }
      }}
    >
      <SplitPaneContext value={{ paneId: canSplit ? pane.id : null, paneCount, focused }}>
        <ComposerHandleContext value={composer.ref}>
          <ThreadRouteView
            target={pane.target}
            background={background}
            focused={focused}
            alone={!split}
            {...(hasOtherPanes
              ? { onRedirect: (to) => void leavePane(pane.id, to) }
              : // Alone, the pane is the page: the view navigates as it does without split view.
                {})}
          />
        </ComposerHandleContext>
      </SplitPaneContext>
    </div>
  );
}

/**
 * The chat area for thread and draft routes: one pane normally, up to four in split view. The
 * routed thread is the focused pane; the others come from the split view store. Panes are keyed
 * by pane id, so changing focus or a pane's thread never remounts its chat view.
 */
export function ThreadWorkspace(props: {
  readonly target: ThreadRouteTarget;
  readonly background: boolean;
}) {
  const { target, background } = props;
  const storedLayout = useSplitViewStore((state) => state.layout);
  const setLayout = useSplitViewStore((state) => state.setLayout);
  const canSplit = useMediaQuery(SPLIT_VIEW_MEDIA_QUERY);
  const layout = resolveSplitLayout(storedLayout, target);
  const splitLayout = layout !== storedLayout && layout.panes.length > 1 ? layout : null;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- writes the route's focus change back to the persisted split layout; single view never needs remembering, which keeps ordinary navigation out of storage
  useEffect(() => {
    if (splitLayout) setLayout(splitLayout);
  }, [setLayout, splitLayout]);

  const visiblePanes = canSplit
    ? layout.panes
    : layout.panes.filter((pane) => pane.id === layout.focusedPaneId);
  const hasOtherPanes = layout.panes.length > 1;
  const split = visiblePanes.length > 1;

  return (
    <SidebarInset
      className="h-svh min-h-0 overflow-hidden overscroll-y-none md:h-dvh"
      inert={background}
    >
      <div
        className={cn(
          "grid min-h-0 flex-1 auto-rows-[minmax(0,1fr)]",
          split ? "grid-cols-[repeat(2,minmax(0,1fr))]" : "grid-cols-[minmax(0,1fr)]",
        )}
      >
        {visiblePanes.map((pane, index) => (
          <SplitPaneFrame
            key={pane.id}
            pane={pane}
            index={index}
            paneCount={visiblePanes.length}
            focused={pane.id === layout.focusedPaneId}
            canSplit={canSplit}
            hasOtherPanes={hasOtherPanes}
            background={background}
          />
        ))}
      </div>
    </SidebarInset>
  );
}
