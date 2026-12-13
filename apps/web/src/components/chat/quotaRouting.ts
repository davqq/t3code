import { ModelSelection, type EnvironmentId } from "@t3tools/contracts";
import * as Schema from "effect/Schema";

import { useLocalStorage } from "../../hooks/useLocalStorage";
import { isProviderInstancePickerReady, type ProviderInstanceEntry } from "../../providerInstances";

export const QUOTA_RESERVE_OPTIONS = [5, 10, 15, 20, 30, 50] as const;

const QuotaRoutingSettings = Schema.Struct({
  enabled: Schema.Boolean,
  minimumRemaining: Schema.Literals(QUOTA_RESERVE_OPTIONS),
  targets: Schema.Array(ModelSelection),
});

export type QuotaRoutingSettings = typeof QuotaRoutingSettings.Type;

export const DEFAULT_QUOTA_ROUTING: QuotaRoutingSettings = {
  enabled: false,
  minimumRemaining: 15,
  targets: [],
};

export function useQuotaRoutingSettings(environmentId: EnvironmentId) {
  return useLocalStorage(
    `quota-router:v2:${environmentId}`,
    DEFAULT_QUOTA_ROUTING,
    QuotaRoutingSettings,
  );
}

export function chooseQuotaRoute(
  settings: QuotaRoutingSettings,
  entries: readonly ProviderInstanceEntry[],
  now: number,
) {
  if (!settings.enabled) return null;

  const candidates = settings.targets.flatMap((selection) => {
    const entry = entries.find((candidate) => candidate.instanceId === selection.instanceId);
    const limits = entry?.snapshot.usageLimits;
    if (
      !entry ||
      !isProviderInstancePickerReady(entry) ||
      !entry.installed ||
      entry.snapshot.auth.status !== "authenticated" ||
      !limits ||
      limits.unavailable ||
      limits.needsUsageAccess ||
      !(Date.parse(limits.checkedAt) + 15 * 60_000 > now)
    )
      return [];

    const model = entry.models.find(
      (candidate) =>
        candidate.slug === selection.model || candidate.aliases?.includes(selection.model),
    );
    if (
      !model ||
      entry.snapshot.subProviders?.some(
        (provider) =>
          provider.name === model.subProvider && provider.unavailableReason !== undefined,
      )
    )
      return [];

    const windows = limits.windows.filter(
      (window) =>
        (window.modelIds === undefined ||
          window.modelIds.some(
            (id) => id === model.slug || id === selection.model || model.aliases?.includes(id),
          )) &&
        (window.providerIds === undefined ||
          window.providerIds.includes(model.slug.split("/")[0] ?? "")),
    );
    const weekly = windows.find((window) => window.kind === "weekly");
    if (!weekly) return [];

    // Codex can report a weekly allowance as its only plan window.
    const routingWindow = windows.find((window) => window.kind === "session") ?? weekly;
    const resetsAt = Date.parse(routingWindow.resetsAt ?? "");
    const weeklyReset = Date.parse(weekly.resetsAt ?? "");
    if (
      !(resetsAt > now && weeklyReset > now) ||
      windows.some((window) => 100 - window.usedPercent < settings.minimumRemaining)
    )
      return [];

    const validUntil = Math.min(resetsAt, weeklyReset, Date.parse(limits.checkedAt) + 15 * 60_000);
    return [{ entry, selection, resetsAt, validUntil, remaining: 100 - routingWindow.usedPercent }];
  });

  return candidates.sort((a, b) => a.resetsAt - b.resetsAt || b.remaining - a.remaining)[0] ?? null;
}
