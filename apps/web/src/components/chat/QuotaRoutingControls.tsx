import { T, useGT } from "gt-react";

import { Button } from "../ui/button";
import type { chooseQuotaRoute } from "./quotaRouting";

export function QuotaRoutingControls({
  active,
  route,
  onRestoreAuto,
}: {
  active: boolean;
  route: ReturnType<typeof chooseQuotaRoute>;
  onRestoreAuto: () => void;
}) {
  const gt = useGT();
  const reset = route
    ? new Date(route.resetsAt).toLocaleString([], {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
    : null;

  return (
    <div className="flex items-center justify-between gap-2 border-t border-border/70 px-3 py-2 text-xs">
      <div>
        <div className="font-medium">
          <T>Auto by quota</T>
        </div>
        <div className="text-muted-foreground">
          {route && reset
            ? gt`${{ account: route.entry.displayName }} · ${{ model: route.selection.model }} · resets at ${{ reset }}`
            : active
              ? gt`No included account has enough current quota.`
              : gt`Manual model for this thread.`}
        </div>
      </div>
      {!active ? (
        <Button size="xs" variant="outline" onClick={onRestoreAuto}>
          <T>Use Auto</T>
        </Button>
      ) : null}
    </div>
  );
}
