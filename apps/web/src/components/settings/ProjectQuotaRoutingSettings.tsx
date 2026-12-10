import type { EnvironmentId, ProjectId, ServerSettings } from "@t3tools/contracts";
import { pickModelSelection } from "@t3tools/shared/model";
import { useGT } from "gt-react";
import { useState } from "react";

import { useMergedSettings } from "../../hooks/useSettings";
import { getAppModelOptionsForInstance } from "../../modelSelection";
import {
  getDefaultProviderInstanceModel,
  providerInstanceEntriesFor,
} from "../../providerInstances";
import { useEnvironmentProviders } from "../../state/environments";
import { EMPTY_SERVER_PROVIDERS } from "../../state/server";
import { QUOTA_RESERVE_OPTIONS, useQuotaRoutingSettings } from "../chat/quotaRouting";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Switch } from "../ui/switch";
import { SettingsRow, SettingsSection } from "./settingsLayout";
import { useOptionalSettingsScope, useSettingsScope } from "./SettingsScopeContext";
import { scopedSettingsTargetMember } from "./scopedSettings";

export function ProjectQuotaRoutingSettings() {
  const scope = useOptionalSettingsScope();
  return scope?.target?.projectId ? <ScopedProjectQuotaRoutingSettings /> : null;
}

function ScopedProjectQuotaRoutingSettings() {
  const gt = useGT();
  const { scope, target, targets } = useSettingsScope();
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const checkouts = targets.flatMap((candidate) => {
    if (!candidate.projectId) return [];
    const member = scopedSettingsTargetMember(scope, candidate);
    return [
      {
        ...candidate,
        projectId: candidate.projectId,
        key: JSON.stringify([candidate.environmentId, candidate.projectId]),
        label: member ? `${candidate.label} · ${member.workspaceRoot}` : candidate.label,
      },
    ];
  });
  const selected =
    checkouts.find((checkout) => checkout.key === selectedKey) ??
    checkouts.find(
      (checkout) =>
        checkout.environmentId === target?.environmentId && checkout.projectId === target.projectId,
    ) ??
    checkouts[0];
  if (!selected) return null;

  return (
    <SettingsSection id="quota-routing" title={gt`Auto by quota`}>
      {checkouts.length > 1 ? (
        <SettingsRow
          title={gt`Checkout for Auto`}
          description={gt`Auto settings apply to the selected checkout.`}
          control={
            <Select value={selected.key} onValueChange={setSelectedKey}>
              <SelectTrigger size="sm" aria-label={gt`Checkout for Auto`}>
                <SelectValue>{selected.label}</SelectValue>
              </SelectTrigger>
              <SelectPopup align="end">
                {checkouts.map((checkout) => (
                  <SelectItem key={checkout.key} value={checkout.key}>
                    {checkout.label}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          }
        />
      ) : null}
      <QuotaRoutingSettingsForCheckout
        key={selected.key}
        environmentId={selected.environmentId}
        projectId={selected.projectId}
        serverSettings={selected.settings}
      />
    </SettingsSection>
  );
}

function QuotaRoutingSettingsForCheckout({
  environmentId,
  projectId,
  serverSettings,
}: {
  environmentId: EnvironmentId;
  projectId: ProjectId;
  serverSettings: ServerSettings;
}) {
  const gt = useGT();
  const providers = useEnvironmentProviders();
  const settings = useMergedSettings(serverSettings);
  const entries = providerInstanceEntriesFor(
    providers.get(environmentId) ?? EMPTY_SERVER_PROVIDERS,
    settings,
    projectId,
  );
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
    <>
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
        const models =
          entry?.enabled && entry.isAvailable
            ? getAppModelOptionsForInstance(settings, entry, target?.model).filter(
                (model) => !model.isUnavailable,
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
    </>
  );
}
