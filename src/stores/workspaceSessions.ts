import { batch, signal, type Signal } from "nsh";
import type { DockAreaLayout, DockNode } from "nsh/base";
import { Window, isAvailable as desktopAvailable } from "nsh/desktop";
import { animatePanelLayout } from "../theme/motion";
import { pushClosedQueryTab } from "../features/query/queryDraftStore";
import {
  activeTabId as globalActiveTabId,
  createDefaultDockLayout,
  dockLayout as globalDockLayout,
  flushQueryDraftForTab,
  INSPECTOR_PANEL_ID,
  mainWindowOpen,
  markWindowFocused,
  openMainWindow,
  openWorkspaceTab as globalOpenWorkspaceTab,
  pinWorkspaceTab as globalPinWorkspaceTab,
  requestCloseWorkspaceTab as globalRequestCloseWorkspaceTab,
  scheduleWorkspacePersist,
  setDockLayoutPersisted,
  tabsById as globalTabsById,
  toggleInspector as globalToggleInspector,
  toggleSidebar as globalToggleSidebar,
  type WorkspaceTab,
} from "./workspace";
export interface OpenedDatabaseEntry {
  key: string;
  connectionId: string;
  database: string;
  schema?: string | null;
}

export interface DatabaseTabSnapshot {
  center: DockNode;
  tabsById: Record<string, WorkspaceTab>;
  activeTabId: string | null;
}

export interface WorkspaceSession {
  windowId: string;
  isMain: boolean;
  openedDatabases: Signal<OpenedDatabaseEntry[]>;
  activeConnectionId: Signal<string | null>;
  activeDatabase: Signal<string | null>;
  activeSchema: Signal<string | null>;
  dockLayout: Signal<DockAreaLayout>;
  tabsById: Signal<Record<string, WorkspaceTab>>;
  activeTabId: Signal<string | null>;
  openConnectionPickerOpen: Signal<boolean>;
  openDatabasePickerOpen: Signal<boolean>;
  /** Per-DB center tab snapshots so switching DBs in the left rail isolates open tabs. */
  dbSnapshots: Map<string, DatabaseTabSnapshot>;
  /** Tracks which DB key currently owns `dockLayout().center` and `tabsById()`. */
  activeDbKey: string | null;
}

export function openedDbKey(connectionId: string, database: string): string {
  return `${connectionId}::${database}`;
}

function createDefaultCenterNode(): DockNode {
  return {
    type: "split",
    id: 1,
    axis: "horizontal",
    children: [{ type: "tabs", id: 2, panels: [], activeIndex: 0 }],
  };
}

function createDefaultSnapshot(): DatabaseTabSnapshot {
  return {
    center: createDefaultCenterNode(),
    tabsById: {},
    activeTabId: null,
  };
}

function captureCurrentSnapshot(session: WorkspaceSession): DatabaseTabSnapshot {
  return {
    center: session.dockLayout().center,
    tabsById: { ...session.tabsById() },
    activeTabId: session.activeTabId(),
  };
}

function applySnapshotToSession(session: WorkspaceSession, snap: DatabaseTabSnapshot): void {
  batch(() => {
    session.tabsById.set({ ...snap.tabsById });
    session.activeTabId.set(snap.activeTabId);
    session.dockLayout.update((layout) => ({
      ...layout,
      center: snap.center,
    }));
  });
  if (session.isMain) {
    scheduleWorkspacePersist();
  }
}

/**
 * Switches which opened database owns the center tab bar in `session`,
 * saving the previous DB's tabs and restoring the target DB's tabs.
 */
export function switchActiveDatabaseInSession(
  session: WorkspaceSession,
  targetKey: string,
): void {
  const prevKey = session.activeDbKey;
  if (prevKey === targetKey) return;

  if (prevKey) {
    session.dbSnapshots.set(prevKey, captureCurrentSnapshot(session));
    const nextSnap = session.dbSnapshots.get(targetKey) ?? createDefaultSnapshot();
    session.activeDbKey = targetKey;
    applySnapshotToSession(session, nextSnap);
    return;
  }

  // First database opened in this window: adopt any existing tabs unless a snapshot exists.
  session.activeDbKey = targetKey;
  const existingSnap = session.dbSnapshots.get(targetKey);
  if (existingSnap) {
    applySnapshotToSession(session, existingSnap);
  }
}

export const mainActiveConnectionId = signal<string | null>(null);
export const mainActiveDatabase = signal<string | null>(null);
export const mainActiveSchema = signal<string | null>(null);

export const mainWorkspaceSession: WorkspaceSession = {
  windowId: "main",
  isMain: true,
  openedDatabases: signal<OpenedDatabaseEntry[]>([]),
  activeConnectionId: mainActiveConnectionId,
  activeDatabase: mainActiveDatabase,
  activeSchema: mainActiveSchema,
  dockLayout: globalDockLayout,
  tabsById: globalTabsById,
  activeTabId: globalActiveTabId,
  openConnectionPickerOpen: signal(false),
  openDatabasePickerOpen: signal(false),
  dbSnapshots: new Map(),
  activeDbKey: null,
};

export const extraWorkspaceSessions = signal<WorkspaceSession[]>([]);
export const focusedWorkspaceId = signal<string>("main");

let nextWorkspaceCounter = 2;

export function getWorkspaceSession(windowId: string): WorkspaceSession {
  if (windowId === "main") return mainWorkspaceSession;
  return extraWorkspaceSessions().find((s) => s.windowId === windowId) ?? mainWorkspaceSession;
}

export function getFocusedWorkspaceSession(): WorkspaceSession {
  return getWorkspaceSession(focusedWorkspaceId());
}

export function markWorkspaceFocused(windowId: string): void {
  focusedWorkspaceId.set(windowId);
  markWindowFocused(windowId);
}

export function hasAnyOpenWorkspaceWindow(): boolean {
  return mainWindowOpen() || extraWorkspaceSessions().length > 0;
}

export function createExtraWorkspaceSession(): WorkspaceSession {
  const windowId = `workspace-${nextWorkspaceCounter++}`;
  return attachExtraWorkspaceSession(windowId, true);
}

export function createRestoredExtraWorkspaceSession(windowId: string): WorkspaceSession {
  const match = /^workspace-(\d+)$/.exec(windowId);
  if (match) {
    const parsed = Number(match[1]);
    if (Number.isFinite(parsed) && parsed >= nextWorkspaceCounter) {
      nextWorkspaceCounter = parsed + 1;
    }
  }
  return attachExtraWorkspaceSession(windowId, false);
}

function attachExtraWorkspaceSession(windowId: string, focusNow: boolean): WorkspaceSession {
  const session: WorkspaceSession = {
    windowId,
    isMain: false,
    openedDatabases: signal<OpenedDatabaseEntry[]>([]),
    activeConnectionId: signal<string | null>(null),
    activeDatabase: signal<string | null>(null),
    activeSchema: signal<string | null>(null),
    dockLayout: signal<DockAreaLayout>(createDefaultDockLayout()),
    tabsById: signal<Record<string, WorkspaceTab>>({}),
    activeTabId: signal<string | null>(null),
    openConnectionPickerOpen: signal(false),
    openDatabasePickerOpen: signal(false),
    dbSnapshots: new Map(),
    activeDbKey: null,
  };
  extraWorkspaceSessions.update((list) => [...list, session]);
  if (focusNow) {
    focusedWorkspaceId.set(windowId);
    if (desktopAvailable) {
      queueMicrotask(() => {
        const win = Window.get(windowId);
        win?.show();
        win?.focus();
      });
    }
  }
  return session;
}

export function closeExtraWorkspaceSession(windowId: string): void {
  if (windowId === "main") {
    mainWindowOpen.set(false);
    return;
  }
  extraWorkspaceSessions.update((list) => list.filter((s) => s.windowId !== windowId));
  if (focusedWorkspaceId() === windowId) {
    const remaining = extraWorkspaceSessions();
    focusedWorkspaceId.set(
      mainWindowOpen() ? "main" : (remaining[remaining.length - 1]?.windowId ?? "main"),
    );
  }
}

/**
 * Allocates a workspace window for launching a connection from the Connection Manager (`Cmd+N`):
 * - Reuses `main` if `main` is closed or has no active connection yet.
 * - Otherwise opens a brand-new independent workspace window.
 */
export function allocateWorkspaceForConnectionManager(
  allowExtraWindows = desktopAvailable,
): WorkspaceSession {
  const mainHasActive =
    mainWindowOpen() &&
    (mainWorkspaceSession.openedDatabases().length > 0 ||
      Boolean(mainWorkspaceSession.activeConnectionId()));
  if (!mainHasActive) {
    openMainWindow();
    focusedWorkspaceId.set("main");
    return mainWorkspaceSession;
  }
  if (!allowExtraWindows) {
    openMainWindow();
    focusedWorkspaceId.set("main");
    return mainWorkspaceSession;
  }
  return createExtraWorkspaceSession();
}

export function addOpenedDatabaseToSession(
  session: WorkspaceSession,
  entry: { connectionId: string; database: string; schema?: string | null },
): void {
  const key = openedDbKey(entry.connectionId, entry.database);
  session.openedDatabases.update((list) => {
    const existingIdx = list.findIndex((item) => item.key === key);
    if (existingIdx >= 0) {
      if (entry.schema !== undefined && list[existingIdx].schema !== entry.schema) {
        const next = [...list];
        next[existingIdx] = { ...list[existingIdx], schema: entry.schema };
        return next;
      }
      return list;
    }
    return [...list, { key, ...entry }];
  });
}

export function removeOpenedDatabaseFromSession(session: WorkspaceSession, key: string): void {
  const prev = session.openedDatabases();
  const next = prev.filter((item) => item.key !== key);
  if (next.length === prev.length) return;
  session.openedDatabases.set(next);
  session.dbSnapshots.delete(key);

  const isActive =
    session.activeDbKey === key ||
    (session.activeConnectionId() &&
      session.activeDatabase() &&
      openedDbKey(session.activeConnectionId()!, session.activeDatabase()!) === key);

  if (isActive) {
    const fallback = next[0] ?? null;
    if (fallback) {
      const fallbackSnap = session.dbSnapshots.get(fallback.key) ?? createDefaultSnapshot();
      session.activeDbKey = fallback.key;
      batch(() => {
        session.activeConnectionId.set(fallback.connectionId);
        session.activeDatabase.set(fallback.database);
        session.activeSchema.set(fallback.schema ?? null);
      });
      applySnapshotToSession(session, fallbackSnap);
    } else {
      session.activeDbKey = null;
      batch(() => {
        session.activeConnectionId.set(null);
        session.activeDatabase.set(null);
        session.activeSchema.set(null);
      });
      applySnapshotToSession(session, createDefaultSnapshot());
    }
  }
}

/** Closes every opened database in `session` except `keepKey`. */
export function closeOtherOpenedDatabasesInSession(
  session: WorkspaceSession,
  keepKey: string,
): void {
  const kept = session.openedDatabases().find((item) => item.key === keepKey);
  if (!kept) return;

  if (session.activeDbKey !== keepKey) {
    switchActiveDatabaseInSession(session, keepKey);
    batch(() => {
      session.activeConnectionId.set(kept.connectionId);
      session.activeDatabase.set(kept.database);
      session.activeSchema.set(kept.schema ?? null);
    });
  }

  for (const existingKey of Array.from(session.dbSnapshots.keys())) {
    if (existingKey !== keepKey) {
      session.dbSnapshots.delete(existingKey);
    }
  }
  session.openedDatabases.set([kept]);
}

/**
 * Detaches an opened database (along with all of its open center tabs) from `sourceSession`
 * into a brand-new independent workspace window.
 */
export function moveOpenedDatabaseToNewWindow(
  sourceSession: WorkspaceSession,
  entryKey: string,
): WorkspaceSession | null {
  const entry = sourceSession.openedDatabases().find((item) => item.key === entryKey);
  if (!entry) return null;

  const isActiveInSource = sourceSession.activeDbKey === entryKey;
  const snap = isActiveInSource
    ? captureCurrentSnapshot(sourceSession)
    : (sourceSession.dbSnapshots.get(entryKey) ?? createDefaultSnapshot());

  const targetSession = createExtraWorkspaceSession();
  targetSession.openedDatabases.set([entry]);
  targetSession.activeDbKey = entry.key;
  targetSession.dbSnapshots.set(entry.key, snap);
  batch(() => {
    targetSession.activeConnectionId.set(entry.connectionId);
    targetSession.activeDatabase.set(entry.database);
    targetSession.activeSchema.set(entry.schema ?? null);
  });
  applySnapshotToSession(targetSession, snap);

  removeOpenedDatabaseFromSession(sourceSession, entryKey);
  return targetSession;
}

export function removeConnectionFromAllSessions(connectionId: string): void {
  const sessions = [mainWorkspaceSession, ...extraWorkspaceSessions()];
  for (const session of sessions) {
    const keysToRemove = session
      .openedDatabases()
      .filter((e) => e.connectionId === connectionId)
      .map((e) => e.key);
    for (const key of keysToRemove) {
      removeOpenedDatabaseFromSession(session, key);
    }
  }
}

// ---- Per-session dock / tab helpers ----

function collectPanels(node: DockNode): string[] {
  if (node.type === "tabs") return node.panels;
  return node.children.flatMap(collectPanels);
}

function focusPanel(node: DockNode, panelId: string): { node: DockNode; found: boolean } {
  if (node.type === "tabs") {
    const idx = node.panels.indexOf(panelId);
    if (idx >= 0) return { node: { ...node, activeIndex: idx }, found: true };
    return { node, found: false };
  }
  let found = false;
  const children = node.children.map((child) => {
    if (found) return child;
    const res = focusPanel(child, panelId);
    if (res.found) found = true;
    return res.node;
  });
  return { node: { ...node, children }, found };
}

function insertPanel(node: DockNode, panelId: string): { node: DockNode; inserted: boolean } {
  if (node.type === "tabs") {
    const existing = node.panels.indexOf(panelId);
    if (existing >= 0) return { node: { ...node, activeIndex: existing }, inserted: true };
    const panels = [...node.panels, panelId];
    return { node: { ...node, panels, activeIndex: panels.length - 1 }, inserted: true };
  }
  let inserted = false;
  const children = node.children.map((child) => {
    if (inserted) return child;
    const res = insertPanel(child, panelId);
    if (res.inserted) inserted = true;
    return res.node;
  });
  if (!inserted) {
    children.push({ type: "tabs", panels: [panelId], activeIndex: 0 });
  }
  return { node: { ...node, children }, inserted: true };
}

function replacePanel(
  node: DockNode,
  oldPanelId: string,
  newPanelId: string,
): { node: DockNode; replaced: boolean } {
  if (node.type === "tabs") {
    const idx = node.panels.indexOf(oldPanelId);
    if (idx < 0) return { node, replaced: false };
    const panels = node.panels.map((id, i) => (i === idx ? newPanelId : id));
    return { node: { ...node, panels, activeIndex: idx }, replaced: true };
  }
  let replaced = false;
  const children = node.children.map((child) => {
    if (replaced) return child;
    const res = replacePanel(child, oldPanelId, newPanelId);
    if (res.replaced) replaced = true;
    return res.node;
  });
  return { node: { ...node, children }, replaced };
}

function removePanel(node: DockNode, panelId: string): DockNode {
  if (node.type === "tabs") {
    const idx = node.panels.indexOf(panelId);
    if (idx < 0) return node;
    const panels = node.panels.filter((id) => id !== panelId);
    const activeIndex = Math.max(0, Math.min(node.activeIndex ?? 0, Math.max(0, panels.length - 1)));
    return { ...node, panels, activeIndex };
  }
  const updated = node.children.map((c) => removePanel(c, panelId));
  const nonEmpty = updated.filter((c) => c.type !== "tabs" || c.panels.length > 0);
  const children = nonEmpty.length > 0 ? nonEmpty : updated.slice(0, 1);
  if (children.length !== node.children.length) {
    const { sizes: _stale, ...rest } = node;
    return { ...rest, children };
  }
  return { ...node, children };
}

export function pinTabInSession(session: WorkspaceSession, tabId: string): void {
  if (session.isMain) {
    globalPinWorkspaceTab(tabId);
    return;
  }
  session.tabsById.update((m) => {
    const existing = m[tabId];
    if (!existing || !existing.preview) return m;
    return { ...m, [tabId]: { ...existing, preview: false } };
  });
}

export function focusTabInSession(session: WorkspaceSession, tabId: string): void {
  session.dockLayout.update((layout) => {
    const focused = focusPanel(layout.center, tabId);
    return focused.found ? { ...layout, center: focused.node } : layout;
  });
  session.activeTabId.set(tabId);
  if (session.isMain) {
    scheduleWorkspacePersist();
  }
}

export function openTabInSession(session: WorkspaceSession, tab: WorkspaceTab): void {
  if (session.isMain) {
    globalOpenWorkspaceTab(tab);
    return;
  }
  const existing = session.tabsById()[tab.id];
  const nextTab: WorkspaceTab = existing
    ? { ...existing, ...tab, preview: existing.preview ? Boolean(tab.preview) : false }
    : { ...tab, preview: Boolean(tab.preview) };

  const previewToReplace =
    !existing && nextTab.preview
      ? (collectPanels(session.dockLayout().center).find((id) => {
          const candidate = session.tabsById()[id];
          return Boolean(candidate?.preview && !candidate.dirty && id !== tab.id);
        }) ?? null)
      : null;

  if (previewToReplace) {
    session.tabsById.update((m) => {
      const copy = { ...m, [tab.id]: nextTab };
      delete copy[previewToReplace];
      return copy;
    });
    session.dockLayout.update((layout) => {
      const replaced = replacePanel(layout.center, previewToReplace, tab.id);
      if (replaced.replaced) return { ...layout, center: replaced.node };
      return { ...layout, center: insertPanel(layout.center, tab.id).node };
    });
    session.activeTabId.set(tab.id);
    return;
  }

  session.tabsById.update((m) => ({ ...m, [tab.id]: nextTab }));
  session.dockLayout.update((layout) => {
    const focused = focusPanel(layout.center, tab.id);
    if (focused.found) return { ...layout, center: focused.node };
    return { ...layout, center: insertPanel(layout.center, tab.id).node };
  });
  session.activeTabId.set(tab.id);
}

export function closeTabInSession(session: WorkspaceSession, tabId: string): void {
  if (session.isMain) {
    globalRequestCloseWorkspaceTab(tabId);
    return;
  }
  flushQueryDraftForTab(tabId);
  const closingTab = session.tabsById()[tabId];
  if (
    closingTab &&
    closingTab.kind === "query" &&
    !closingTab.savedQueryName &&
    !closingTab.isDefaultQuery &&
    (closingTab.initialSql ?? "").trim().length > 0
  ) {
    pushClosedQueryTab({
      connectionId: closingTab.connectionId,
      database: closingTab.database,
      schema: closingTab.schema,
      sql: closingTab.initialSql ?? "",
    });
  }
  session.tabsById.update((m) => {
    if (!(tabId in m)) return m;
    const copy = { ...m };
    delete copy[tabId];
    return copy;
  });
  session.dockLayout.update((layout) => ({
    ...layout,
    center: removePanel(layout.center, tabId),
  }));
  if (session.activeTabId() === tabId) {
    const remaining = Object.keys(session.tabsById());
    session.activeTabId.set(remaining[remaining.length - 1] ?? null);
  }
}

export function isSidebarOpenInSession(session: WorkspaceSession): boolean {
  const left = session.dockLayout().left;
  return Boolean(left && left.open !== false && collectPanels(left.layout).length > 0);
}

export function isInspectorOpenInSession(session: WorkspaceSession): boolean {
  const right = session.dockLayout().right;
  return Boolean(right && right.open !== false && collectPanels(right.layout).length > 0);
}

export function toggleSidebarInSession(session: WorkspaceSession): void {
  if (session.isMain) {
    globalToggleSidebar();
    return;
  }
  animatePanelLayout();
  session.dockLayout.update((layout) => {
    if (!layout.left || collectPanels(layout.left.layout).length === 0) return layout;
    return { ...layout, left: { ...layout.left, open: layout.left.open === false } };
  });
}

export function toggleInspectorInSession(session: WorkspaceSession): void {
  if (session.isMain) {
    globalToggleInspector();
    return;
  }
  animatePanelLayout();
  session.dockLayout.update((layout) => {
    if (!layout.right || collectPanels(layout.right.layout).length === 0) {
      return {
        ...layout,
        right: {
          layout: { type: "tabs", id: 20, panels: [INSPECTOR_PANEL_ID], activeIndex: 0 },
          size: 320,
          open: true,
          collapsible: true,
        },
      };
    }
    return { ...layout, right: { ...layout.right, open: layout.right.open === false } };
  });
}

export function setDockLayoutInSession(session: WorkspaceSession, layout: DockAreaLayout): void {
  if (session.isMain) {
    setDockLayoutPersisted(layout);
    return;
  }
  session.dockLayout.set(layout);
}

export function setActiveTabInSession(session: WorkspaceSession, panelId: string): void {
  session.activeTabId.set(panelId);
  if (session.isMain) {
    scheduleWorkspacePersist();
  }
}
