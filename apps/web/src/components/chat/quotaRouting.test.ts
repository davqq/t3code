import { ProviderDriverKind, ProviderInstanceId, type ServerProvider } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { deriveProviderInstanceEntries } from "../../providerInstances";
import { chooseQuotaRoute, DEFAULT_QUOTA_ROUTING } from "./quotaRouting";

const checkedAt = "2026-12-10T12:00:00Z";
const now = Date.parse(checkedAt);

function account(
  id: string,
  sessionReset: string | null,
  weeklyUsed = 20,
  sessionUsed = 35,
): ServerProvider {
  return {
    instanceId: ProviderInstanceId.make(id),
    driver: ProviderDriverKind.make("codex"),
    enabled: true,
    installed: true,
    version: null,
    status: "ready",
    auth: { status: "authenticated" },
    checkedAt,
    models: [{ slug: "model", name: "Model", isCustom: false, capabilities: null }],
    slashCommands: [],
    skills: [],
    usageLimits: {
      checkedAt,
      windows: [
        ...(sessionReset
          ? [
              {
                id: "session",
                kind: "session" as const,
                label: "Session",
                usedPercent: sessionUsed,
                resetsAt: sessionReset,
              },
            ]
          : []),
        {
          id: "weekly",
          kind: "weekly",
          label: "Weekly",
          usedPercent: weeklyUsed,
          resetsAt: "2026-12-14T12:00:00Z",
        },
      ],
    },
  };
}

describe("quota routing", () => {
  const first = account("work-1", "2026-12-10T14:00:00Z");
  const second = account("work-2", "2026-12-10T16:00:00Z");
  const personal = account("personal", "2026-12-10T13:00:00Z");
  const settings = {
    ...DEFAULT_QUOTA_ROUTING,
    enabled: true,
    targets: [first, second].map(({ instanceId }) => ({ instanceId, model: "model" })),
  };

  it("uses the earliest eligible reset inside the project’s saved accounts", () => {
    expect(
      chooseQuotaRoute(settings, deriveProviderInstanceEntries([personal, second, first]), now)
        ?.selection.instanceId,
    ).toBe(first.instanceId);
  });

  it("skips models below the weekly reserve and rejects stale readings", () => {
    const entries = deriveProviderInstanceEntries([
      account("work-1", "2026-12-10T14:00:00Z", 95),
      second,
    ]);
    expect(chooseQuotaRoute(settings, entries, now)?.selection.instanceId).toBe(second.instanceId);
    expect(chooseQuotaRoute(settings, entries, now + 16 * 60_000)).toBeNull();
  });

  it("uses a weekly-only account when the other account has used its session quota", () => {
    const entries = deriveProviderInstanceEntries([
      account("work-1", "2026-12-10T14:00:00Z", 77, 100),
      account("work-2", null, 39),
    ]);

    expect(chooseQuotaRoute(settings, entries, now)).toMatchObject({
      selection: { instanceId: second.instanceId },
      remaining: 61,
      resetsAt: Date.parse("2026-12-14T12:00:00Z"),
      validUntil: now + 15 * 60_000,
    });
  });

  it("requires a weekly-only account to meet the reserve and have a current reset", () => {
    const lowQuota = account("work-2", null, 95);
    const resetAccount = account("work-1", null, 39);
    const expired = {
      ...resetAccount,
      usageLimits: {
        checkedAt,
        windows: resetAccount.usageLimits!.windows.map((window) => ({
          ...window,
          resetsAt: checkedAt,
        })),
      },
    };

    expect(
      chooseQuotaRoute(settings, deriveProviderInstanceEntries([lowQuota, expired]), now),
    ).toBeNull();
  });
});
