import { Columns2Icon, Grid2x2Icon, SquareIcon, XIcon } from "lucide-react";
import { useGT } from "gt-react";

import { useSplitViewActions } from "../../hooks/useSplitViewActions";
import { Button } from "../ui/button";
import { Menu, MenuPopup, MenuRadioGroup, MenuRadioItem, MenuTrigger } from "../ui/menu";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { SPLIT_PANE_KEEP_FOCUS_ATTRIBUTE, useSplitPane } from "./splitPaneContext";

/** Header controls for the pane they sit in: pick a layout, or close this pane. */
export function SplitViewControls() {
  const gt = useGT();
  const pane = useSplitPane();
  const { closePane, setPaneCount } = useSplitViewActions();
  if (pane.paneId === null) return null;
  const { paneId } = pane;
  // Three panes are a grid with one slot still free.
  const currentPaneCount = pane.paneCount > 2 ? 4 : pane.paneCount;
  const layoutOptions = [
    { paneCount: 1, label: gt`Single`, Icon: SquareIcon },
    { paneCount: 2, label: gt`Side by side`, Icon: Columns2Icon },
    { paneCount: 4, label: gt`Grid`, Icon: Grid2x2Icon },
  ];

  return (
    <div className="ml-auto flex shrink-0 items-center gap-1 [-webkit-app-region:no-drag]">
      <Menu>
        <SharedTooltipTrigger
          render={
            <MenuTrigger
              render={
                <Button type="button" variant="ghost" size="icon-sm" aria-label={gt`Split view`} />
              }
            />
          }
          label={gt`Split view`}
          side="bottom"
        >
          <Columns2Icon className="size-4" />
        </SharedTooltipTrigger>
        <MenuPopup align="end" className="w-44">
          <MenuRadioGroup
            value={String(currentPaneCount)}
            onValueChange={(value) => setPaneCount(Number(value))}
          >
            {layoutOptions.map(({ paneCount, label, Icon }) => (
              <MenuRadioItem key={paneCount} value={String(paneCount)} closeOnClick>
                <span className="flex items-center gap-2">
                  <Icon className="size-4 text-muted-foreground" />
                  {label}
                </span>
              </MenuRadioItem>
            ))}
          </MenuRadioGroup>
        </MenuPopup>
      </Menu>
      {pane.paneCount > 1 ? (
        <SharedTooltipTrigger
          render={
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={gt`Close pane`}
              onClick={() => void closePane(paneId)}
              {...{ [SPLIT_PANE_KEEP_FOCUS_ATTRIBUTE]: "" }}
            />
          }
          label={gt`Close pane`}
          side="bottom"
        >
          <XIcon className="size-4" />
        </SharedTooltipTrigger>
      ) : null}
    </div>
  );
}
