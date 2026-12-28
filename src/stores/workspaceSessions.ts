import { signal, type Signal } from "nsh";
import type { DockAreaLayout, DockNode } from "nsh/base";
import { Window, isAvailable as desktopAvailable } from "nsh/desktop";
import { animatePanelLayout } from "../theme/motion";
import {
  activeTabId as globalActiveTabId,
  activeObjectCategory as globalActiveObjectCategory,
  createDefaultDockLayout,
  dockLayout as globalDockLayout,
  focusObjectsTab as globalFocusObjectsTab,
  INSPECTOR_PANEL_ID,
  mainWindowOpen,
  markWindowFocused,
  OBJECTS_HOME_TAB_ID,
  openMainWindow,
  openWorkspaceTab as globalOpenWorkspaceTab,
  requestCloseWorkspaceTab as globalRequestCloseWorkspaceTab,
  scheduleWorkspacePersist,
  setDockLayoutPersisted,
  tabsById as globalTabsById,
  toggleInspector as globalToggleInspector,
  toggleSidebar as globalToggleSidebar,
  type ObjectCategoryKind,
  type WorkspaceTab,
} from "./workspace";
export interface OpenedDatabaseEntry {
  key: string;
  connectionId: string;
  database: string;
  schema?: string | null;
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
  activeObjectCategory: Signal<ObjectCategoryKind>;
  openConnectionPickerOpen: Signal<boolean>;
  openDatabasePickerOpen: Signal<boolean>;
}

export function openedDbKey(connectionId: string, database: string): string {
  return `${connectionId}::${database}`;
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
  activeObjectCategory: globalActiveObjectCategory,
  openConnectionPickerOpen: signal(false),
  openDatabasePickerOpen: signal(false),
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
  const session: WorkspaceSession = {
    windowId,
    isMain: false,
    openedDatabases: signal<OpenedDatabaseEntry[]>([]),
    activeConnectionId: signal<string | null>(null),
    activeDatabase: signal<string | null>(null),
    activeSchema: signal<string | null>(null),
    dockLayout: signal<DockAreaLayout>(createDefaultDockLayout()),
    tabsById: signal<Record<string, WorkspaceTab>>({}),
    activeTabId: signal<string | null>(OBJECTS_HOME_TAB_ID),
    activeObjectCategory: signal<ObjectCategoryKind>("table"),
    openConnectionPickerOpen: signal(false),
    openDatabasePickerOpen: signal(false),
  };
  extraWorkspaceSessions.update((list) => [...list, session]);
  focusedWorkspaceId.set(windowId);
  if (desktopAvailable) {
    queueMicrotask(() => {
      const win = Window.get(windowId);
      win?.show();
      win?.focus();
    });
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

  const curKey =
    session.activeConnectionId() && session.activeDatabase()
      ? openedDbKey(session.activeConnectionId()!, session.activeDatabase()!)
      : null;
  if (curKey === key) {
    const fallback = next[0] ?? null;
    session.activeConnectionId.set(fallback?.connectionId ?? null);
    session.activeDatabase.set(fallback?.database ?? null);
    session.activeSchema.set(fallback?.schema ?? null);
  }
}

export function removeConnectionFromAllSessions(connectionId: string): void {
  const sessions = [mainWorkspaceSession, ...extraWorkspaceSessions()];
  for (const session of sessions) {
    const filtered = session.openedDatabases().filter((e) => e.connectionId !== connectionId);
    if (filtered.length !== session.openedDatabases().length) {
      session.openedDatabases.set(filtered);
    }
    if (session.activeConnectionId() === connectionId) {
      const fallback = filtered[0] ?? null;
      session.activeConnectionId.set(fallback?.connectionId ?? null);
      session.activeDatabase.set(fallback?.database ?? null);
      session.activeSchema.set(fallback?.schema ?? null);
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

export function openTabInSession(session: WorkspaceSession, tab: WorkspaceTab): void {
  if (session.isMain) {
    globalOpenWorkspaceTab(tab);
    return;
  }
  session.tabsById.update((m) => ({ ...m, [tab.id]: tab }));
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
  if (tabId === OBJECTS_HOME_TAB_ID) return;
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
    session.activeTabId.set(remaining[remaining.length - 1] ?? OBJECTS_HOME_TAB_ID);
  }
}

export function focusObjectsInSession(session: WorkspaceSession, category?: ObjectCategoryKind): void {
  if (session.isMain) {
    if (category) session.activeObjectCategory.set(category);
    globalFocusObjectsTab();
    return;
  }
  if (category) session.activeObjectCategory.set(category);
  session.dockLayout.update((layout) => {
    const focused = focusPanel(layout.center, OBJECTS_HOME_TAB_ID);
    return focused.found ? { ...layout, center: focused.node } : layout;
  });
  session.activeTabId.set(OBJECTS_HOME_TAB_ID);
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
