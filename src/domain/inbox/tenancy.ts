import type { InboxStatus } from "./types";

/**
 * Mail tenancy is always workspace-scoped: one sealed Gmail (or demo)
 * connection per workspace. Independent hotel/cafe groups never share
 * mailbox OAuth tokens or cached messages.
 */
export function isWorkspaceMailboxBound(status: InboxStatus | undefined | null): boolean {
  return Boolean(status?.connected && (status.email || "").trim());
}

/**
 * Real Gmail OAuth can use a platform-wide Google Cloud client or this
 * workspace's own sealed client credentials. Either path still binds the
 * resulting mailbox tokens to the current workspace only.
 */
export function canStartGmailOAuth(status: InboxStatus | undefined | null): boolean {
  return Boolean(status?.gmailReady || status?.hasAppCredentials);
}

/**
 * Prefer showing the workspace's own Google Cloud client as the production
 * path when selling Duaa to independent property groups.
 */
export function usesWorkspaceGmailApp(status: InboxStatus | undefined | null): boolean {
  return Boolean(status?.hasAppCredentials);
}
