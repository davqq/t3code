import type { ModelSelection } from "@t3tools/contracts";
import { modelSelectionsEqual } from "@t3tools/shared/model";
import { T, useGT } from "gt-react";
import { XIcon } from "lucide-react";

import type { ProviderInstanceEntry } from "../../providerInstances";
import { Button } from "../ui/button";
import { Select, SelectItem, SelectPopup, SelectTrigger } from "../ui/select";
import { Switch } from "../ui/switch";
import type { chooseQuotaRoute, QuotaRoutingSettings } from "./quotaRouting";

const reserveOptions = [5, 10, 15, 20, 30, 50] as const;

export function QuotaRoutingControls({
  settings,
  active,
  route,
  selectedModel,
  entries,
  onSettingsChange,
  onToggle,
}: {
  settings: QuotaRoutingSettings;
  active: boolean;
  route: ReturnType<typeof chooseQuotaRoute>;
  selectedModel: ModelSelection;
  entries: readonly ProviderInstanceEntry[];
  onSettingsChange: (update: (settings: QuotaRoutingSettings) => QuotaRoutingSettings) => void;
  onToggle: (enabled: boolean) => void;
}) {
  const gt = useGT();
  const selectedEntry = entries.find((entry) => entry.instanceId === selectedModel.instanceId);
  const canSave = selectedEntry?.enabled && selectedModel.model !== "" && route === null;
  const alreadySaved = settings.targets.some((target) =>
    modelSelectionsEqual(target, selectedModel),
  );
  const reset = route
    ? new Date(route.resetsAt).toLocaleTimeString([], {
        hour: "numeric",
        minute: "2-digit",
      })
    : null;

  return (
    <div className="space-y-2 border-t border-border/70 px-3 py-2 text-xs">
      <div className="flex items-center justify-between gap-2">
        <div>
          <div className="font-medium">
            <T>Auto by quota</T>
          </div>
          <div className="text-muted-foreground">
            {route && reset
              ? gt`${{ account: route.entry.displayName }} · ${{ model: route.selection.model }} · resets at ${{ reset }}`
              : active
                ? gt`No saved model has enough current quota.`
                : gt`Use the saved account with the earliest session reset.`}
          </div>
        </div>
        <Switch
          size="sm"
          aria-label={gt`Auto by quota`}
          checked={active}
          onCheckedChange={onToggle}
        />
      </div>
      <div data-model-picker-content className="max-h-20 space-y-1 overflow-y-auto">
        {settings.targets.map((target) => {
          const account =
            entries.find((entry) => entry.instanceId === target.instanceId)?.displayName ??
            target.instanceId;
          return (
            <div key={target.instanceId} className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate">
                {account} · {target.model}
              </span>
              <Button
                variant="ghost"
                size="icon-micro"
                aria-label={gt`Remove ${{ account }} from Auto`}
                onClick={() =>
                  onSettingsChange((current) => ({
                    ...current,
                    targets: current.targets.filter(
                      (entry) => entry.instanceId !== target.instanceId,
                    ),
                  }))
                }
              >
                <XIcon />
              </Button>
            </div>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button
          variant="outline"
          size="xs"
          disabled={!canSave || alreadySaved}
          onClick={() =>
            onSettingsChange((current) => ({
              ...current,
              targets: [
                ...current.targets.filter((entry) => entry.instanceId !== selectedModel.instanceId),
                selectedModel,
              ],
            }))
          }
        >
          <T>Save selected model for Auto</T>
        </Button>
        <div className="flex items-center gap-1 text-muted-foreground">
          <T>Minimum quota</T>
          <Select
            value={settings.minimumRemaining}
            onValueChange={(minimumRemaining) => {
              if (minimumRemaining !== null)
                onSettingsChange((current) => ({ ...current, minimumRemaining }));
            }}
          >
            <SelectTrigger size="xs" variant="ghost" aria-label={gt`Minimum quota`}>
              {settings.minimumRemaining}%
            </SelectTrigger>
            <SelectPopup data-model-picker-option-menu>
              {reserveOptions.map((option) => (
                <SelectItem key={option} value={option}>
                  {option}%
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        </div>
      </div>
    </div>
  );
}
