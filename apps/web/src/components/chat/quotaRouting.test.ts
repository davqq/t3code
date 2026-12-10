import { ProviderDriverKind, ProviderInstanceId, type ServerProvider } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { deriveProviderInstanceEntries } from "../../providerInstances";
import { chooseQuotaRoute, DEFAULT_QUOTA_ROUTING } from "./quotaRouting";

const checkedAt = "2026-12-10T12:00:00Z";
const now = Date.parse(checkedAt);

function account(id: string, sessionReset: string, weeklyUsed = 20): ServerProvider {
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
        {
          id: "session",
          kind: "session",
          label: "Session",
          usedPercent: 35,
          resetsAt: sessionReset,
        },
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
});
