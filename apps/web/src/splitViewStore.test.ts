import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { describe, expect, it } from "vite-plus/test";

import { DraftId } from "./composerDraftStore";
import {
  addSplitPane,
  EMPTY_SPLIT_LAYOUT,
  removeSplitPane,
  replaceSplitPaneTarget,
  resolveSplitLayout,
  sanitizePersistedSplitLayout,
  setSplitPaneCount,
  type SplitLayout,
} from "./splitViewStore";
import type { ThreadRouteTarget } from "./threadRoutes";

const ENVIRONMENT = EnvironmentId.make("env");

function thread(id: string): ThreadRouteTarget {
  return { kind: "server", threadRef: scopeThreadRef(ENVIRONMENT, ThreadId.make(id)) };
}

function draft(id: string): ThreadRouteTarget {
  return { kind: "draft", draftId: DraftId.make(id) };
}

function layoutOf(focusedPaneId: string, ...targets: ThreadRouteTarget[]): SplitLayout {
  return {
    panes: targets.map((target, index) => ({ id: `pane-${index + 1}`, target })),
    focusedPaneId,
  };
}

function shown(layout: SplitLayout): string[] {
  return layout.panes.map((pane) =>
    pane.target.kind === "server" ? pane.target.threadRef.threadId : pane.target.draftId,
  );
}

describe("resolveSplitLayout", () => {
  it("opens the routed thread as the only pane when nothing is stored", () => {
    const layout = resolveSplitLayout(EMPTY_SPLIT_LAYOUT, thread("a"));

    expect(shown(layout)).toEqual(["a"]);
    expect(layout.focusedPaneId).toBe(layout.panes[0]?.id);
  });

  it("moves focus to the pane already showing the routed thread", () => {
    const stored = layoutOf("pane-1", thread("a"), thread("b"));

    const layout = resolveSplitLayout(stored, thread("b"));

    expect(layout.panes).toBe(stored.panes);
    expect(layout.focusedPaneId).toBe("pane-2");
  });

  it("swaps a thread nobody shows into the focused pane and keeps the pane id", () => {
    const stored = layoutOf("pane-2", thread("a"), thread("b"), thread("c"));

    const layout = resolveSplitLayout(stored, draft("new"));

    expect(shown(layout)).toEqual(["a", "new", "c"]);
    expect(layout.panes[1]?.id).toBe("pane-2");
    expect(layout.focusedPaneId).toBe("pane-2");
  });

  it("returns the stored layout itself when it already matches the route", () => {
    const stored = layoutOf("pane-1", thread("a"), thread("b"));

    expect(resolveSplitLayout(stored, thread("a"))).toBe(stored);
  });

  it("falls back to the first pane when the stored focus points nowhere", () => {
    const stored = layoutOf("gone", thread("a"), thread("b"));

    const layout = resolveSplitLayout(stored, thread("c"));

    expect(shown(layout)).toEqual(["c", "b"]);
    expect(layout.focusedPaneId).toBe("pane-1");
  });
});

describe("addSplitPane", () => {
  it("inserts the new pane right after the focused one", () => {
    const layout = addSplitPane(layoutOf("pane-1", thread("a"), thread("b")), thread("c"));

    expect(shown(layout)).toEqual(["a", "c", "b"]);
    expect(layout.focusedPaneId).toBe("pane-1");
    expect(new Set(layout.panes.map((pane) => pane.id)).size).toBe(3);
  });

  it("does not open a thread twice", () => {
    const stored = layoutOf("pane-1", thread("a"), thread("b"));

    expect(addSplitPane(stored, thread("b"))).toBe(stored);
  });

  it("stops at four panes", () => {
    const stored = layoutOf("pane-1", thread("a"), thread("b"), thread("c"), thread("d"));

    expect(addSplitPane(stored, thread("e"))).toBe(stored);
  });
});

describe("removeSplitPane", () => {
  it("hands focus to the previous pane when the focused one closes", () => {
    const layout = removeSplitPane(
      layoutOf("pane-2", thread("a"), thread("b"), thread("c")),
      "pane-2",
    );

    expect(shown(layout)).toEqual(["a", "c"]);
    expect(layout.focusedPaneId).toBe("pane-1");
  });

  it("hands focus to the next pane when the first one closes", () => {
    const layout = removeSplitPane(layoutOf("pane-1", thread("a"), thread("b")), "pane-1");

    expect(shown(layout)).toEqual(["b"]);
    expect(layout.focusedPaneId).toBe("pane-2");
  });

  it("leaves focus alone when another pane closes", () => {
    const layout = removeSplitPane(layoutOf("pane-1", thread("a"), thread("b")), "pane-2");

    expect(shown(layout)).toEqual(["a"]);
    expect(layout.focusedPaneId).toBe("pane-1");
  });
});

describe("replaceSplitPaneTarget", () => {
  it("swaps the thread in place", () => {
    const layout = replaceSplitPaneTarget(
      layoutOf("pane-1", thread("a"), draft("new")),
      "pane-2",
      thread("b"),
    );

    expect(shown(layout)).toEqual(["a", "b"]);
    expect(layout.panes[1]?.id).toBe("pane-2");
  });

  it("closes the pane instead of showing one thread twice", () => {
    const layout = replaceSplitPaneTarget(
      layoutOf("pane-1", thread("a"), draft("new")),
      "pane-2",
      thread("a"),
    );

    expect(shown(layout)).toEqual(["a"]);
  });
});

describe("setSplitPaneCount", () => {
  it("fills a grid from the candidates, skipping threads already on screen", () => {
    const layout = setSplitPaneCount(layoutOf("pane-1", thread("a")), 4, [
      thread("a"),
      thread("b"),
      thread("c"),
      thread("d"),
      thread("e"),
    ]);

    expect(shown(layout)).toEqual(["a", "b", "c", "d"]);
    expect(layout.focusedPaneId).toBe("pane-1");
    expect(new Set(layout.panes.map((pane) => pane.id)).size).toBe(4);
  });

  it("opens as many panes as there are threads to show", () => {
    const layout = setSplitPaneCount(layoutOf("pane-1", thread("a")), 4, [thread("b")]);

    expect(shown(layout)).toEqual(["a", "b"]);
  });

  it("returns the layout itself when there is nothing to add", () => {
    const stored = layoutOf("pane-1", thread("a"));

    expect(setSplitPaneCount(stored, 2, [thread("a")])).toBe(stored);
  });

  it("keeps the focused pane when shrinking", () => {
    const stored = layoutOf("pane-3", thread("a"), thread("b"), thread("c"), thread("d"));

    expect(shown(setSplitPaneCount(stored, 2, []))).toEqual(["a", "c"]);
    const single = setSplitPaneCount(stored, 1, []);
    expect(shown(single)).toEqual(["c"]);
    expect(single.focusedPaneId).toBe("pane-3");
  });
});

describe("sanitizePersistedSplitLayout", () => {
  it("round-trips a stored layout", () => {
    const stored = layoutOf("pane-2", thread("a"), draft("new"));

    expect(sanitizePersistedSplitLayout(JSON.parse(JSON.stringify(stored)))).toEqual(stored);
  });

  it("resets to single view when storage holds something else", () => {
    expect(sanitizePersistedSplitLayout(null)).toBe(EMPTY_SPLIT_LAYOUT);
    expect(
      sanitizePersistedSplitLayout({ panes: [{ id: "pane-1", target: { kind: "tab" } }] }),
    ).toBe(EMPTY_SPLIT_LAYOUT);
  });

  it("drops repeated panes and anything past four", () => {
    const layout = sanitizePersistedSplitLayout({
      focusedPaneId: "pane-1",
      panes: [
        { id: "pane-1", target: thread("a") },
        { id: "pane-1", target: thread("b") },
        { id: "pane-2", target: thread("a") },
        { id: "pane-3", target: thread("c") },
        { id: "pane-4", target: thread("d") },
        { id: "pane-5", target: thread("e") },
        { id: "pane-6", target: thread("f") },
      ],
    });

    expect(shown(layout)).toEqual(["a", "c", "d", "e"]);
  });
});
