import type { EnvironmentId, ProviderInstanceId, ServerProviderModel } from "@t3tools/contracts";
import { pickModelSelection } from "@t3tools/shared/model";
import { T, useGT } from "gt-react";

import { QUOTA_RESERVE_OPTIONS, useQuotaRoutingSettings } from "../chat/quotaRouting";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Switch } from "../ui/switch";
import { SettingsRow, SettingsSection } from "./settingsLayout";

export function ProviderQuotaRoutingSettings({
  environmentId,
  readOnly,
}: {
  environmentId: EnvironmentId;
  readOnly: boolean;
}) {
  const gt = useGT();
  const [routing, setRouting] = useQuotaRoutingSettings(environmentId);
  return (
    <SettingsSection id="quota-routing" title={gt`Auto by quota`}>
      <SettingsRow
        title={gt`Enable for new threads`}
        description={gt`Set an Auto model on each account to include. Auto compares session reset times and uses the weekly reset for accounts without a session limit. Saved on this device.`}
        control={
          <Switch
            aria-label={gt`Auto by quota`}
            checked={routing.enabled}
            disabled={readOnly || (!routing.enabled && routing.targets.length === 0)}
            onCheckedChange={(enabled) => setRouting((current) => ({ ...current, enabled }))}
          />
        }
      />
      <SettingsRow
        title={gt`Minimum quota`}
        description={gt`Minimum remaining quota in each reported limit. A weekly limit is required.`}
        control={
          <Select
            value={routing.minimumRemaining}
            disabled={readOnly}
            onValueChange={(minimumRemaining) => {
              if (minimumRemaining !== null)
                setRouting((current) => ({ ...current, minimumRemaining }));
            }}
          >
            <SelectTrigger size="sm" aria-label={gt`Minimum quota`}>
              <SelectValue>{routing.minimumRemaining}%</SelectValue>
            </SelectTrigger>
            <SelectPopup align="end">
              {QUOTA_RESERVE_OPTIONS.map((option) => (
                <SelectItem key={option} value={option}>
                  {option}%
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        }
      />
    </SettingsSection>
  );
}

export function ProviderQuotaRoutingModel({
  environmentId,
  instanceId,
  models,
  readOnly,
}: {
  environmentId: EnvironmentId;
  instanceId: ProviderInstanceId;
  models: readonly ServerProviderModel[];
  readOnly: boolean;
}) {
  const gt = useGT();
  const [routing, setRouting] = useQuotaRoutingSettings(environmentId);
  const target = routing.targets.find((candidate) => candidate.instanceId === instanceId);
  const selected = target ? models.find((model) => model.slug === target.model) : undefined;
  return (
    <SettingsRow
      title={gt`Auto model`}
      description={gt`Choose the model Auto should use for this account.`}
      control={
        <Select
          value={target ? `model:${target.model}` : "excluded"}
          disabled={readOnly || (!target && models.length === 0)}
          onValueChange={(value) => {
            const model = models.find((candidate) => `model:${candidate.slug}` === value);
            if (!model && value !== "excluded") return;
            setRouting((current) => ({
              ...current,
              targets: [
                ...current.targets.filter((candidate) => candidate.instanceId !== instanceId),
                ...(model ? [pickModelSelection(target ?? null, instanceId, model.slug)] : []),
              ],
            }));
          }}
        >
          <SelectTrigger size="sm" aria-label={gt`Auto model`}>
            <SelectValue>{selected?.name ?? target?.model ?? gt`Excluded from Auto`}</SelectValue>
          </SelectTrigger>
          <SelectPopup align="end">
            <SelectItem value="excluded">
              <T>Excluded from Auto</T>
            </SelectItem>
            {models.map((model) => (
              <SelectItem key={model.slug} value={`model:${model.slug}`}>
                {model.name}
              </SelectItem>
            ))}
          </SelectPopup>
        </Select>
      }
    />
  );
}
