import { createContext, use } from "react";

export interface SplitPaneContextValue {
  /** Null when the view is not hosted in a split view pane. */
  readonly paneId: string | null;
  /** Panes on screen, this one included. */
  readonly paneCount: number;
  /**
   * Whether this pane shows the routed thread. Only the focused pane may answer window-level
   * shortcuts or open overlays, so one keypress never lands in every pane at once.
   */
  readonly focused: boolean;
}

/** Below this each pane would be narrower than a phone, so only the focused thread shows. */
export const SPLIT_VIEW_MEDIA_QUERY = "(min-width: 1024px)";

/** Marks controls whose click should not first pull focus to their pane. */
export const SPLIT_PANE_KEEP_FOCUS_ATTRIBUTE = "data-split-pane-keep-focus";

const STANDALONE_PANE: SplitPaneContextValue = { paneId: null, paneCount: 1, focused: true };

export const SplitPaneContext = createContext(STANDALONE_PANE);

export function useSplitPane(): SplitPaneContextValue {
  return use(SplitPaneContext);
}
