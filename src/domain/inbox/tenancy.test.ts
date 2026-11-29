import { describe, expect, it } from "vitest";
import { canStartGmailOAuth, isWorkspaceMailboxBound, usesWorkspaceGmailApp } from "./tenancy";
import type { InboxStatus } from "./types";

const base: InboxStatus = {
  connected: false,
  unreadCount: 0,
  gmailReady: false,
};

describe("inbox tenancy", () => {
  it("treats a connected workspace email as a bound mailbox", () => {
    expect(isWorkspaceMailboxBound(base)).toBe(false);
    expect(isWorkspaceMailboxBound({ ...base, connected: true, email: "gm@hotel.com" })).toBe(true);
    expect(isWorkspaceMailboxBound({ ...base, connected: true, email: "  " })).toBe(false);
  });

  it("allows OAuth when platform or workspace Google app is ready", () => {
    expect(canStartGmailOAuth(base)).toBe(false);
    expect(canStartGmailOAuth({ ...base, gmailReady: true })).toBe(true);
    expect(canStartGmailOAuth({ ...base, hasAppCredentials: true })).toBe(true);
  });

  it("flags workspace-owned Google Cloud credentials", () => {
    expect(usesWorkspaceGmailApp(base)).toBe(false);
    expect(usesWorkspaceGmailApp({ ...base, hasAppCredentials: true })).toBe(true);
  });
});
