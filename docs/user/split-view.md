# Split view

Split view shows up to four threads at once on web and desktop: two side by side, or a two-by-two grid.

## Open a split

- Click the split view button at the right of a thread's header and choose **Side by side** or **Grid**. T3 Code fills the new panes with your most recently active threads.
- Right-click a thread in the sidebar and choose **Open in split view** to add that thread as a pane next to the one you are working in.
- Open the command palette and run **Split view: side by side** or **Split view: grid**.

Three open threads lay out as two on top and one full-width pane below. A thread is never shown in two panes at once.

## Work in a split

One pane is focused at a time, marked by an outline. Click a pane, or tab into it, to focus it. Keyboard shortcuts and the command palette act on the focused pane, and the sidebar highlights its thread.

Opening a thread from the sidebar or the command palette replaces the focused pane. If that thread is already in another pane, focus moves there instead.

Threads in the other panes keep running and updating while you work. A few things belong to the focused pane only:

- **Right panel**: diffs, files, and the browser open as an overlay for the focused pane rather than taking space beside it, and close when you focus another pane.
- **Terminal**: each pane shows its own thread's terminal drawer.
- **Stash**: the stash shortcut applies to the focused pane's draft.

## Close a pane

Click the **×** in a pane's header to close it. The thread itself is not affected. To return to one thread, choose **Single** from the split view button, or run **Split view: single thread** from the command palette.

Your layout is remembered on this device, including after a restart. A pane closes on its own when its thread is deleted.

## Narrow windows

Below 1024 pixels wide, only the focused thread is shown and the split view controls are hidden. Your layout returns when the window is wide enough again. Split view is not available in the mobile app.
