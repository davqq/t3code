import {
  type DraftId,
  deriveEffectiveComposerModelState,
  useComposerDraftModelState,
} from "../../composerDraftStore";
import { draftModelSelectionApplies } from "../../lib/chatThreadActions";
import {
  type ModelSelection,
  type EnvironmentId,
  type ProjectId,
  ProviderDriverKind,
  type ScopedThreadRef,
  type ServerProvider,
} from "@t3tools/contracts";
import {
  NO_PROVIDER_MODEL_SELECTION,
  providerInstanceEntriesFor,
  type ProviderInstanceEntry,
} from "../../providerInstances";
import { type UnifiedSettings } from "@t3tools/contracts/settings";
import { getComposerPromptInjectionState, getComposerProviderState } from "./composerProviderState";
import { resolveComposerProviderSelection } from "../ChatView.logic";
import { createModelSelection } from "@t3tools/shared/model";
import { useNowMinute } from "../../hooks/useNowMinute";
import { chooseQuotaRoute, type QuotaRoutingSettings } from "./quotaRouting";
import { refreshUsageLimits } from "@t3tools/client-runtime/state/usage";
import { useEffect, useEffectEvent } from "react";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";

const NO_PROVIDER_MODELS: ServerProvider["models"] = [];

/**
 * The provider instances the composer offers, which one is selected, and the model and options
 * the draft resolves to on it. The draft store is read first so every derivation follows the only
 * hook here; in the composer body they would straddle its later hooks and lose their cache.
 */
export function useComposerProviderModel(
  input: Omit<Parameters<typeof resolveComposerProviderSelection>[0], "entries"> & {
    readonly providerStatuses: ReadonlyArray<ServerProvider>;
    readonly settings: UnifiedSettings;
    readonly activeProjectId: ProjectId | null;
    readonly threadRef: ScopedThreadRef | DraftId;
    readonly threadModelSelection: ModelSelection | null | undefined;
    readonly projectModelSelection: ModelSelection | null | undefined;
    readonly promptInjectionState: ReturnType<typeof getComposerPromptInjectionState>;
    readonly threadStarted: boolean;
    readonly quotaRouting?: QuotaRoutingSettings | null;
    readonly environmentId?: EnvironmentId;
  },
) {
  const {
    providerStatuses,
    settings,
    activeProjectId,
    threadRef,
    threadModelSelection,
    projectModelSelection,
    promptInjectionState,
    candidateInstanceIds,
    lockedProvider,
    lockedInstanceId,
    threadStarted,
  } = input;
  const draftModelState = useComposerDraftModelState(threadRef);
  const minute = useNowMinute();
  const refreshProviders = useAtomCommand(serverEnvironment.refreshProviders, {
    reportFailure: false,
  });
  const refreshQuota = useEffectEvent((environmentId: EnvironmentId) => {
    void refreshUsageLimits(
      environmentId,
      () =>
        refreshProviders({
          environmentId,
          input: { limitsOnly: true, fresh: false },
        }),
      true,
    ).catch(() => undefined);
  });
  const refreshQuotaEnvironment = input.quotaRouting?.targets.length
    ? input.environmentId
    : undefined;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- keep the visible draft's provider quota fresh using the shared throttle
  useEffect(() => {
    if (!refreshQuotaEnvironment) return;
    refreshQuota(refreshQuotaEnvironment);
    const timer = window.setInterval(() => refreshQuota(refreshQuotaEnvironment), 60_000);
    return () => window.clearInterval(timer);
  }, [refreshQuotaEnvironment]);
  const providerInstanceEntries: ReadonlyArray<ProviderInstanceEntry> = providerInstanceEntriesFor(
    providerStatuses,
    settings,
    activeProjectId,
  );
  const selection = resolveComposerProviderSelection({
    entries: providerInstanceEntries,
    candidateInstanceIds: [
      draftModelSelectionApplies(draftModelState, threadStarted)
        ? draftModelState.activeProvider
        : null,
      ...candidateInstanceIds,
    ],
    lockedProvider,
    lockedInstanceId,
  });
  const selectedInstanceId =
    selection.selectedProviderEntry?.instanceId ?? NO_PROVIDER_MODEL_SELECTION.instanceId;
  const selectedProvider: ProviderDriverKind =
    selection.selectedProviderEntry?.driverKind ?? selection.requestedDriverKind;
  const modelState = deriveEffectiveComposerModelState({
    draft: draftModelState,
    threadStarted,
    providers: providerStatuses,
    selectedProvider,
    selectedInstanceId,
    requestedInstanceId: selection.requestedInstanceId,
    threadModelSelection,
    projectModelSelection,
    settings,
  });
  const selectedProviderModels = selection.selectedProviderEntry?.models ?? NO_PROVIDER_MODELS;
  const manualProviderState = getComposerProviderState({
    provider: selectedProvider,
    model: modelState.selectedModel,
    models: selectedProviderModels,
    promptInjectionState,
    modelOptions: modelState.modelOptions?.[selectedInstanceId],
  });
  const manualModelSelection = createModelSelection(
    selectedInstanceId,
    modelState.selectedModel,
    manualProviderState.modelOptionsForDispatch,
  );
  const quotaRoute = input.quotaRouting
    ? chooseQuotaRoute(input.quotaRouting, providerInstanceEntries, Date.parse(`${minute}Z`))
    : null;
  const routedProvider = quotaRoute?.entry;
  const draftRoute =
    routedProvider && draftModelState.modelSelectionExplicit
      ? draftModelState.modelSelectionByProvider[routedProvider.instanceId]
      : undefined;
  const routedOptions =
    draftRoute && draftRoute.model === quotaRoute?.selection.model
      ? draftRoute.options
      : quotaRoute?.selection.options;
  return {
    providerInstanceEntries,
    ...selection,
    manualModelSelection,
    quotaRoute,
    selectedProviderEntry: routedProvider ?? selection.selectedProviderEntry,
    selectedInstanceId: routedProvider?.instanceId ?? selectedInstanceId,
    selectedProvider: routedProvider?.driverKind ?? selectedProvider,
    selectedProviderModels: routedProvider?.models ?? selectedProviderModels,
    composerModelOptions: routedProvider
      ? { ...modelState.modelOptions, [routedProvider.instanceId]: routedOptions }
      : modelState.modelOptions,
    selectedModel: quotaRoute?.selection.model ?? modelState.selectedModel,
    composerProviderState: quotaRoute
      ? getComposerProviderState({
          provider: quotaRoute.entry.driverKind,
          model: quotaRoute.selection.model,
          models: quotaRoute.entry.models,
          promptInjectionState,
          modelOptions: routedOptions,
        })
      : manualProviderState,
  };
}
