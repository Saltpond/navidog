import { signal } from "nsh";

/**
 * Registration for the currently active tab's staged changes (Data edits or Structure/Index DDL),
 * powering the TablePlus-style TitleBar `[Discard | Preview SQL | Commit]` cluster.
 */
export interface ActiveStagedChanges {
  tabId: string;
  connectionId: string;
  database?: string | null;
  count: number;
  applying?: boolean;
  getPreviewSql: () => string[];
  discard: () => void;
  commit: () => Promise<void> | void;
}

const registry = signal<Record<string, ActiveStagedChanges>>({});

/** Registers or updates a tab's staged changes controller. */
export function setTabStagedChanges(entry: ActiveStagedChanges): void {
  registry.update((prev) => ({ ...prev, [entry.tabId]: entry }));
}

/** Removes a tab's staged changes controller on unmount or close. */
export function clearTabStagedChanges(tabId: string): void {
  registry.update((prev) => {
    if (!(tabId in prev)) return prev;
    const next = { ...prev };
    delete next[tabId];
    return next;
  });
}

/** Reads the staged changes controller for a given active tab ID. */
export function getTabStagedChanges(tabId: string | null | undefined): ActiveStagedChanges | null {
  if (!tabId) return null;
  return registry()[tabId] ?? null;
}
