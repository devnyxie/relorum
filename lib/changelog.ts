import entries from "./changelog.json";

export interface Release {
  version: string;
  date: string;
  title: string;
  highlights: string[];
}

// Newest first; next.config.mjs guarantees an entry for APP_VERSION.
export const CHANGELOG: Release[] = entries;

export const APP_VERSION = process.env.NEXT_PUBLIC_APP_VERSION ?? CHANGELOG[0].version;

export const CURRENT_RELEASE = CHANGELOG.find((r) => r.version === APP_VERSION) ?? CHANGELOG[0];

// Unseen when the user hasn't dismissed it and it shipped after they joined -
// a new account starts with nothing to catch up on.
export function hasUnseenRelease(lastSeenVersion: string | null, accountCreatedAt: string): boolean {
  if (lastSeenVersion === APP_VERSION) return false;
  return CURRENT_RELEASE.date > accountCreatedAt.slice(0, 10);
}
