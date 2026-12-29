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
  undo?: () => void;
  commit: () => Promise<void> | void;
}

const registry = signal<Record<string, ActiveStagedChanges>>({});
/** Optional staged changes owned by the right-hand Object Details panel (e.g. table comment edits). */
const objectDetailsStaged = signal<ActiveStagedChanges | null>(null);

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

/** Registers or clears staged changes for the Object Details panel (table comment edit). */
export function setObjectDetailsStagedChanges(entry: ActiveStagedChanges | null): void {
  objectDetailsStaged.set(entry);
}

export function getObjectDetailsStagedChanges(): ActiveStagedChanges | null {
  return objectDetailsStaged();
}

/** Reads the staged changes controller for a given active tab ID. */
export function getTabStagedChanges(tabId: string | null | undefined): ActiveStagedChanges | null {
  const objStaged = objectDetailsStaged();
  if (objStaged && objStaged.count > 0) {
    return objStaged;
  }
  if (!tabId) return null;
  return registry()[tabId] ?? null;
}
