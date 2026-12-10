import type { EnvironmentId, ProjectId, ProviderInstanceId } from "@t3tools/contracts";
import type { UnifiedSettings } from "@t3tools/contracts/settings";
import { pickModelSelection } from "@t3tools/shared/model";
import { useGT } from "gt-react";

import { getAppModelOptionsForInstance } from "../../modelSelection";
import {
  getDefaultProviderInstanceModel,
  providerInstanceEntriesFor,
  type ProviderInstanceEntry,
} from "../../providerInstances";
import { useEnvironmentProviders } from "../../state/environments";
import { EMPTY_SERVER_PROVIDERS } from "../../state/server";
import { QUOTA_RESERVE_OPTIONS, useQuotaRoutingSettings } from "../chat/quotaRouting";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Switch } from "../ui/switch";
import { SettingsRow, SettingsSection } from "./settingsLayout";
import { useOptionalSettingsScope, useSettingsScope } from "./SettingsScopeContext";
import { useScopedModelDisabledReason } from "./useScopedModelAvailability";
import { useScopedSettings } from "./useScopedSettings";

export function ProjectQuotaRoutingSettings() {
  const scope = useOptionalSettingsScope();
  return scope?.target?.projectId ? <ScopedProjectQuotaRoutingSettings /> : null;
}

function ScopedProjectQuotaRoutingSettings() {
  const gt = useGT();
  const { target, targets } = useSettingsScope();
  const providers = useEnvironmentProviders();
  const settings = useScopedSettings();
  const entries = providerInstanceEntriesFor(
    (target ? providers.get(target.environmentId) : undefined) ?? EMPTY_SERVER_PROVIDERS,
    settings,
    target?.projectId ?? null,
  );
  const getModelDisabledReason = useScopedModelDisabledReason(settings, entries);
  if (!target?.projectId) return null;
  if (targets.length > 1) {
    return (
      <SettingsSection id="quota-routing" title={gt`Auto by quota`}>
        <SettingsRow title={gt`Select one checkout to set up Auto.`} />
      </SettingsSection>
    );
  }
  return (
    <QuotaRoutingSettingsForCheckout
      environmentId={target.environmentId}
      projectId={target.projectId}
      settings={settings}
      entries={entries}
      getModelDisabledReason={getModelDisabledReason}
    />
  );
}

function QuotaRoutingSettingsForCheckout({
  environmentId,
  projectId,
  settings,
  entries,
  getModelDisabledReason,
}: {
  environmentId: EnvironmentId;
  projectId: ProjectId;
  settings: UnifiedSettings;
  entries: readonly ProviderInstanceEntry[];
  getModelDisabledReason: (instanceId: ProviderInstanceId, model: string) => string | null;
}) {
  const gt = useGT();
  const [routing, setRouting] = useQuotaRoutingSettings(environmentId, projectId);
  const accountIds = new Set([
    ...entries
      .filter(
        (entry) =>
          entry.enabled &&
          entry.installed &&
          entry.models.length > 0 &&
          entry.snapshot.auth.status === "authenticated",
      )
      .map((entry) => entry.instanceId),
    ...routing.targets.map((target) => target.instanceId),
  ]);

  return (
    <SettingsSection id="quota-routing" title={gt`Auto by quota`}>
      <SettingsRow
        title={gt`Enable for new threads`}
        description={gt`Choose the included account with the earliest session reset and enough quota. Saved on this device.`}
        control={
          <Switch
            aria-label={gt`Auto by quota`}
            checked={routing.enabled}
            disabled={!routing.enabled && routing.targets.length === 0}
            onCheckedChange={(enabled) => setRouting((current) => ({ ...current, enabled }))}
          />
        }
      />
      <SettingsRow
        title={gt`Minimum quota`}
        description={gt`Required remaining quota in both the session and weekly windows.`}
        control={
          <Select
            value={routing.minimumRemaining}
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
      <SettingsRow
        title={gt`Eligible accounts`}
        description={gt`Include the accounts Auto can use. Each starts with its default model.`}
      />
      {[...accountIds].map((instanceId) => {
        const entry = entries.find((candidate) => candidate.instanceId === instanceId);
        const account = entry?.displayName ?? instanceId;
        const target = routing.targets.find((candidate) => candidate.instanceId === instanceId);
        const models = entry?.enabled
          ? getAppModelOptionsForInstance(settings, entry, target?.model).filter(
              (model) => !model.isUnavailable && !getModelDisabledReason(instanceId, model.slug),
            )
          : [];
        const defaultSlug = entry
          ? getDefaultProviderInstanceModel([entry.snapshot], instanceId)
          : undefined;
        const defaultModel = models.find((model) => model.slug === defaultSlug) ?? models[0];
        const selectModel = (model: string | null) =>
          setRouting((current) => ({
            ...current,
            targets: [
              ...current.targets.filter((candidate) => candidate.instanceId !== instanceId),
              ...(model === null ? [] : [pickModelSelection(target ?? null, instanceId, model)]),
            ],
          }));
        return (
          <SettingsRow
            key={instanceId}
            title={account}
            control={
              <div className="flex min-w-0 items-center gap-2">
                {target ? (
                  <Select
                    value={target.model}
                    onValueChange={(value) => {
                      if (value !== null && models.some((model) => model.slug === value))
                        selectModel(value);
                    }}
                  >
                    <SelectTrigger
                      size="sm"
                      disabled={models.length === 0}
                      aria-label={gt`Model for ${{ account }} in Auto`}
                    >
                      <SelectValue>
                        {models.find((model) => model.slug === target.model)?.name ?? target.model}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectPopup align="end">
                      {models.map((model) => (
                        <SelectItem key={model.slug} value={model.slug}>
                          {model.name}
                        </SelectItem>
                      ))}
                    </SelectPopup>
                  </Select>
                ) : null}
                <Switch
                  aria-label={gt`Include ${{ account }} in Auto`}
                  checked={target !== undefined}
                  disabled={!target && !defaultModel}
                  onCheckedChange={(included) =>
                    selectModel(included ? (defaultModel?.slug ?? null) : null)
                  }
                />
              </div>
            }
          />
        );
      })}
      {accountIds.size === 0 ? <SettingsRow title={gt`No signed-in accounts available`} /> : null}
    </SettingsSection>
  );
}
