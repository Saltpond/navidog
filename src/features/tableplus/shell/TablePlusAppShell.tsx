import { cleanup, computed, effect, platform, Text, View, type JSX } from "nsh";
import { isAvailable as desktopAvailable } from "nsh/desktop";
import { t } from "nsh/i18n";
import {
  AppTooltip,
  Button,
  CopyErrorButton,
  DockWorkspace,
  EmptyState,
  Icon,
  IconButton,
  LoadingIndicator,
  type IconName,
} from "../../../components";
import { showContextMenu } from "../../../lib/contextMenu";
import { registerGlobalActionHandlers } from "../../../lib/shortcuts";
import {
  activeConnectionId,
  activeDatabase,
  connectedStatus,
  connectingIds,
  connectionErrorById,
  connections,
  connectToConnection,
  loadingScopes,
  openQueryTabForConnection,
  reopenLastClosedQueryTab,
} from "../../../stores/connections";
import { closedQueryCount } from "../../shared/query/queryDraftStore";
import {
  AI_PANEL_ID,
  canDetachTab,
  closeAllWorkspaceTabs,
  closeOtherWorkspaceTabs,
  detachWorkspaceTab,
  handleWorkspacePanelRemoved,
  requestCloseWorkspaceTab,
  duplicateWorkspaceTab,
  INSPECTOR_PANEL_ID,
  isDockUtilityPanel,
  isPanelInSideDock,
  isSingleTabSideDockPanel,
  NAVIGATOR_PANEL_ID,
  statusInfo,
  type WorkspaceTab,
} from "../../../stores/workspace";
import {
  closeTabInSession,
  focusTabInSession,
  getFocusedWorkspaceSession,
  mainWorkspaceSession,
  pinTabInSession,
  setActiveTabInSession,
  setDockLayoutInSession,
  type WorkspaceSession,
} from "../../../stores/workspaceSessions";
import { AiAssistantPanel } from "../../shared/ai/AiAssistantPanel";
import { CommandPalettes } from "../../shared/command-palette/CommandPalettes";
import {
  OpenConnectionPickerModal,
  OpenDatabasePickerModal,
} from "../connections/WorkspacePickers";
import { SafeModeDialog } from "../../shared/connections/SafeModeDialog";
import { CommandLoggerDialog } from "../../shared/shell/CommandLoggerDialog";
import { ObjectDdlDesigner } from "../../shared/designer/ObjectDdlDesigner";
import { TableDesigner } from "../../shared/designer/TableDesigner";
import { InspectorPanel } from "../../shared/inspector/InspectorPanel";
import { CreateDbSchemaDialog, MaintenanceView } from "../../shared/maintenance/MaintenanceView";
import { NavigatorTree } from "../navigator/TablePlusNavigatorTree";
import { QueryWorkbench } from "../../shared/query/QueryWorkbench";
import { RedisBrowserView } from "../../shared/redis/RedisBrowserView";
import { RedisConsoleView } from "../../shared/redis/RedisConsoleView";
import { RedisDatabasesHomeView } from "../../shared/redis/RedisDatabasesHomeView";
import { RedisMonitorView } from "../../shared/redis/RedisMonitorView";
import { RedisPubSubView } from "../../shared/redis/RedisPubSubView";
import { RedisServerInfoView } from "../../shared/redis/RedisServerInfoView";
import { parseRedisDbIndex } from "../../shared/redis/redisUtils";
import { TableViewer } from "../table-viewer/TablePlusTableViewer";
import { DetachedTabWindows } from "../../shared/shell/DetachedTabWindows";
import { TitleBar } from "./TablePlusTitleBar";
import { UnsavedTabCloseDialog } from "../../shared/shell/UnsavedTabCloseDialog";
import { WelcomeSurface } from "../../shared/shell/WelcomeSurface";

export interface AppShellSlots {
  session?: WorkspaceSession;
  renderSidebar?: () => JSX.Element;
  renderInspector?: () => JSX.Element;
  renderTabContent?: (tab: WorkspaceTab) => JSX.Element;
  renderOverlays?: () => JSX.Element;
}

function tabIcon(tab: WorkspaceTab): IconName {
  switch (tab.kind) {
    case "table":
      return "table";
    case "query":
      return "terminal";
    case "table-designer":
      return "wrench";
    case "object-designer":
      return "file-code";
    case "maintenance":
      return "sparkles";
    case "redis-browser":
      return "key";
    case "redis-console":
      return "terminal";
    case "redis-info":
      return "info";
    case "redis-pubsub":
      return "globe";
    case "redis-monitor":
      return "eye";
  }
}

/** Keeps tab titles crisp without leaving trailing whitespace from CSS max-width ellipsis. */
function formatTabLabel(title: string, maxChars = 20): string {
  if (title.length <= maxChars) return title;
  return `${title.slice(0, maxChars - 1).trimEnd()}…`;
}

/**
 * Guards restored connection-dependent tabs while their connection is offline:
 * avoids firing disconnected RPC errors on startup and auto-mounts the tab as
 * soon as the connection opens (from this CTA or from the sidebar).
 */
function ConnectedTabGate(props: { tab: WorkspaceTab; children: JSX.Element }) {
  const conn = () => connections().find((c) => c.id === props.tab.connectionId);
  const isConnected = () => Boolean(conn() && connectedStatus()[conn()!.id]);
  const isConnecting = () => Boolean(conn() && connectingIds()[conn()!.id]);
  const connError = () => connectionErrorById()[props.tab.connectionId];
  const targetLabel = () => props.tab.objectName ?? props.tab.title;

  return (
    <View class="flex-1 bg-background">
      <If
        when={isConnected()}
        else={
          <If
            when={conn()}
            else={
              <EmptyState
                showMark
                title={t("shell.tab_connection_missing_title")}
                description={t("shell.tab_connection_missing_desc", { target: targetLabel() })}
                action={
                  <Button
                    testID="disconnected-tab-close"
                    size="sm"
                    variant="outline"
                    label={t("menu.close_tab")}
                    onPress={() => requestCloseWorkspaceTab(props.tab.id)}
                  />
                }
              />
            }
          >
            {(c) => (
              <EmptyState
                showMark
                title={t("shell.tab_disconnected_title")}
                description={t("shell.tab_disconnected_desc", {
                  connection: c().name,
                  target: targetLabel(),
                })}
                action={
                  <View class="items-center gap-2">
                    <View class="flex-row items-center gap-2">
                      <Button
                        testID="disconnected-tab-connect"
                        size="sm"
                        variant="primary"
                        icon="link"
                        busy={isConnecting()}
                        disabled={isConnecting()}
                        label={isConnecting() ? t("app.connecting") : t("shell.tab_connect_cta")}
                        onPress={() => void connectToConnection(props.tab.connectionId)}
                      />
                      <Button
                        testID="disconnected-tab-close"
                        size="sm"
                        variant="outline"
                        label={t("menu.close_tab")}
                        onPress={() => requestCloseWorkspaceTab(props.tab.id)}
                      />
                    </View>
                    <If when={connError()}>
                      {(err) => (
                        <View class="max-w-sm flex-row items-start justify-center gap-1.5">
                          <Text
                            testID="disconnected-tab-error"
                            class="flex-1 text-center text-xs text-destructive"
                          >
                            {err()}
                          </Text>
                          <CopyErrorButton text={err()} />
                        </View>
                      )}
                    </If>
                  </View>
                }
              />
            )}
          </If>
        }
      >
        {props.children}
      </If>
    </View>
  );
}

/** Empty center workspace fallback: shows Redis databases overview for Redis, else WelcomeSurface. */
function EmptyWorkspacePanel(props: { session: WorkspaceSession }) {
  const activeRedisConnId = () => {
    const cid = props.session.activeConnectionId();
    if (!cid || !connectedStatus()[cid]) return null;
    const cfg = connections().find((c) => c.id === cid);
    return cfg?.dialect === "redis" ? cid : null;
  };

  return (
    <If when={activeRedisConnId()} else={<WelcomeSurface />}>
      {(cid) => <RedisDatabasesHomeView connectionId={cid()} />}
    </If>
  );
}

/** Compact bottom status bar with live connection dot, global loading indicator, and row/latency metrics. */
function StatusBar(props: { session: WorkspaceSession }) {
  const effectiveStatus = computed(() => {
    const id = props.session.activeConnectionId();
    const status = id ? connectedStatus()[id] : undefined;
    const cfg = id ? connections().find((c) => c.id === id) : undefined;
    const connected = Boolean(status);
    const connectionId = id ?? undefined;
    const connectionLabel = cfg
      ? status
        ? `${cfg.name} · ${status.version}`
        : cfg.name
      : undefined;
    const prev = statusInfo();
    if (prev.connectionId === connectionId && Boolean(prev.connected) === connected) {
      return { ...prev, connectionLabel };
    }
    return { connectionId, connected, connectionLabel };
  });

  const globalBusyLabel = (): string | null => {
    if (Object.keys(connectingIds()).length > 0) return t("app.connecting");
    if (Object.keys(loadingScopes()).length > 0) return t("app.loading");
    return null;
  };

  return (
    <View
      class={`h-6 flex-row items-center justify-between border-t border-hairline px-3 ${
        platform.os === "macos" ? "bg-transparent" : "bg-surface-subtle"
      }`}
    >
      <View class="min-w-0 flex-1 flex-row items-center gap-2 overflow-hidden pr-2">
        <View
          class={`size-1.5 shrink-0 rounded-full ${
            effectiveStatus().connected ? "bg-success" : "bg-muted-foreground/45"
          }`}
        />
        <Text
          class="max-w-52 shrink-0 truncate text-[11px] text-muted-foreground"
          tooltip={
            <AppTooltip text={effectiveStatus().connectionLabel ?? t("app.no_connection")} />
          }
        >
          {effectiveStatus().connectionLabel ?? t("app.no_connection")}
        </Text>
        <If when={globalBusyLabel()}>
          {(lbl) => <LoadingIndicator label={lbl()} class="ml-1 shrink-0" />}
        </If>
        <If when={effectiveStatus().message}>
          {(msg) => (
            <Text
              class="min-w-0 flex-1 truncate text-[11px] text-foreground"
              tooltip={<AppTooltip text={msg()} />}
            >
              {msg()}
            </Text>
          )}
        </If>
      </View>

      <View class="shrink-0 flex-row items-center gap-3">
        <If when={(effectiveStatus().pendingChanges ?? 0) > 0}>
          <Text class="text-[11px] font-medium text-warning">
            {t("shell.status_changes", { count: effectiveStatus().pendingChanges ?? 0 })}
          </Text>
        </If>
        <If when={effectiveStatus().rowCount !== undefined}>
          <Text
            class="font-mono text-[11px] text-muted-foreground"
            style={{ fontVariant: ["tabular-nums"] }}
          >
            {t("shell.status_rows", { count: effectiveStatus().rowCount ?? 0 })}
          </Text>
        </If>
        <If when={effectiveStatus().elapsedMs !== undefined}>
          <Text
            class="font-mono text-[11px] text-muted-foreground"
            style={{ fontVariant: ["tabular-nums"] }}
          >
            {t("shell.status_elapsed", { ms: effectiveStatus().elapsedMs ?? 0 })}
          </Text>
        </If>
      </View>
    </View>
  );
}

export function AppShell(props: AppShellSlots) {
  const session = props.session ?? mainWorkspaceSession;
  let lastTabClickPanel: string | null = null;
  let lastTabClickAt = 0;

  if (session.isMain) {
    registerGlobalActionHandlers({
      onNewQuery: () => {
        const active = getFocusedWorkspaceSession();
        openQueryTabForConnection(active.activeConnectionId(), active.activeDatabase());
      },
    });
  }

  const openTabContextMenu = (panelId: string, pagePos: { x: number; y: number }) => {
    const tab = session.tabsById()[panelId];
    const hasOtherTabs = Object.keys(session.tabsById()).some((id) => id !== panelId);
    showContextMenu(
      [
        tab?.preview
          ? {
              label: t("menu.keep_tab_open"),
              onSelect: () => pinTabInSession(session, panelId),
            }
          : null,
        {
          label: t("menu.close_tab"),
          shortcut: "mod+w",
          onSelect: () => closeTabInSession(session, panelId),
        },
        session.isMain
          ? {
              label: t("menu.close_other_tabs"),
              disabled: !hasOtherTabs,
              onSelect: () => closeOtherWorkspaceTabs(panelId),
            }
          : null,
        session.isMain
          ? {
              label: t("menu.close_all_tabs"),
              disabled: Object.keys(session.tabsById()).length === 0,
              onSelect: () => closeAllWorkspaceTabs(),
            }
          : null,
        session.isMain && tab ? { type: "separator" as const } : null,
        session.isMain && tab
          ? {
              label: t("menu.duplicate_tab"),
              onSelect: () => duplicateWorkspaceTab(panelId),
            }
          : null,
        closedQueryCount() > 0
          ? {
              label: t("menu.reopen_closed_query"),
              onSelect: () => {
                reopenLastClosedQueryTab();
              },
            }
          : null,
        session.isMain && desktopAvailable && tab
          ? {
              label: t("menu.detach_tab"),
              disabled: !canDetachTab(panelId).ok,
              onSelect: () => {
                detachWorkspaceTab(panelId);
              },
            }
          : null,
      ],
      pagePos,
    );
  };

  const renderTabBody = (tab: WorkspaceTab): JSX.Element => {
    if (props.renderTabContent) {
      return props.renderTabContent(tab);
    }
    switch (tab.kind) {
      case "table":
        return (
          <ConnectedTabGate tab={tab}>
            <TableViewer tab={tab} />
          </ConnectedTabGate>
        );
      case "query":
        return <QueryWorkbench tab={tab} />;
      case "table-designer":
        return (
          <ConnectedTabGate tab={tab}>
            <TableDesigner tab={tab} />
          </ConnectedTabGate>
        );
      case "object-designer":
        return (
          <ConnectedTabGate tab={tab}>
            <ObjectDdlDesigner tab={tab} />
          </ConnectedTabGate>
        );
      case "maintenance":
        return (
          <ConnectedTabGate tab={tab}>
            <MaintenanceView tab={tab} />
          </ConnectedTabGate>
        );
      case "redis-browser":
        return (
          <ConnectedTabGate tab={tab}>
            <RedisBrowserView
              connectionId={tab.connectionId}
              initialDb={parseRedisDbIndex(tab.database, 0)}
            />
          </ConnectedTabGate>
        );
      case "redis-console":
        return (
          <ConnectedTabGate tab={tab}>
            <RedisConsoleView
              connectionId={tab.connectionId}
              initialDb={parseRedisDbIndex(tab.database, 0)}
              initialCommand={tab.initialSql}
            />
          </ConnectedTabGate>
        );
      case "redis-info":
        return (
          <ConnectedTabGate tab={tab}>
            <RedisServerInfoView connectionId={tab.connectionId} />
          </ConnectedTabGate>
        );
      case "redis-pubsub":
        return (
          <ConnectedTabGate tab={tab}>
            <RedisPubSubView connectionId={tab.connectionId} />
          </ConnectedTabGate>
        );
      case "redis-monitor":
        return (
          <ConnectedTabGate tab={tab}>
            <RedisMonitorView connectionId={tab.connectionId} />
          </ConnectedTabGate>
        );
    }
  };

  const isMac = platform.os === "macos";

  return (
    <View
      testID="navidog-shell"
      class={`flex-1 ${isMac ? "bg-transparent" : "bg-background"}`}
    >
      <TitleBar session={session} />

      {/* Unified DockArea: vibrant draggable left/right utility docks (collapsing tab bar when single-tab) + opaque center workspace */}
      <DockWorkspace
        layout={session.dockLayout()}
        onLayoutChange={({ layout }) => setDockLayoutInSession(session, layout)}
        onPanelActiveChange={({ panel, active }) => {
          if (active && !isDockUtilityPanel(panel)) {
            setActiveTabInSession(session, panel);
          }
        }}
        onPanelRemove={({ panel }) => {
          if (session.isMain) {
            handleWorkspacePanelRemoved(panel);
          } else {
            closeTabInSession(session, panel);
          }
        }}
        onPanelDropOutside={({ panel, screenPoint }) => {
          if (session.isMain && desktopAvailable) {
            detachWorkspaceTab(panel, screenPoint);
          }
        }}
        panels={[
          { id: NAVIGATOR_PANEL_ID, closable: false, zoomable: false },
          { id: INSPECTOR_PANEL_ID, closable: false, zoomable: false },
          { id: AI_PANEL_ID, closable: false, zoomable: false },
          ...Object.values(session.tabsById())
            .filter((tab) => tab.dirty)
            .map((tab) => ({ id: tab.id, closable: false })),
        ]}
        renderEmpty={() => (
          <View class="flex-1 bg-background">
            <EmptyWorkspacePanel session={session} />
          </View>
        )}
        renderToolbar={(dockTab) => {
          const layout = session.dockLayout();
          if (isSingleTabSideDockPanel(layout, dockTab.panel)) {
            return <View class="hidden" />;
          }
          const inSideDock = isPanelInSideDock(layout, dockTab.panel);
          return (
            <View
              class={`h-[40px] flex-1 border-b border-hairline ${
                inSideDock ? (isMac ? "bg-transparent" : "bg-sidebar") : "bg-surface-subtle/80"
              }`}
            />
          );
        }}
        renderTab={(dockTab) => {
          const layout = session.dockLayout();
          if (isSingleTabSideDockPanel(layout, dockTab.panel)) {
            return <View class="hidden" />;
          }

          const inSideDock = isPanelInSideDock(layout, dockTab.panel);
          const barBg = inSideDock
            ? isMac
              ? "bg-transparent"
              : "bg-sidebar"
            : "bg-surface-subtle/80";
          const pillCls = dockTab.active
            ? inSideDock
              ? "h-[30px] flex-row items-center gap-1.5 rounded-[7px] border border-border/60 bg-foreground/12 px-2.5"
              : "h-[30px] flex-row items-center gap-1.5 rounded-[7px] border border-border/80 bg-card px-2.5 shadow-xs"
            : inSideDock
              ? "h-[30px] flex-row items-center gap-1.5 rounded-[7px] px-2.5 hover:bg-foreground/10"
              : "h-[30px] flex-row items-center gap-1.5 rounded-[7px] px-2.5 hover:bg-accent/70";

          if (dockTab.panel === NAVIGATOR_PANEL_ID) {
            return (
              <View class={`h-[40px] flex-row items-center border-b border-hairline px-1 ${barBg}`}>
                <View testID="dock-tab-navigator" class={pillCls}>
                  <Icon name="database" size={12} tone={dockTab.active ? "primary" : "muted-foreground"} />
                  <Text class="text-xs font-medium text-foreground">{t("shell.sidebar_title")}</Text>
                </View>
              </View>
            );
          }
          if (dockTab.panel === INSPECTOR_PANEL_ID) {
            return (
              <View class={`h-[40px] flex-row items-center border-b border-hairline px-1 ${barBg}`}>
                <View testID="dock-tab-inspector" class={pillCls}>
                  <Icon name="info" size={12} tone={dockTab.active ? "primary" : "muted-foreground"} />
                  <Text class="text-xs font-medium text-foreground">{t("shell.inspector_title")}</Text>
                </View>
              </View>
            );
          }
          if (dockTab.panel === AI_PANEL_ID) {
            return (
              <View class={`h-[40px] flex-row items-center border-b border-hairline px-1 ${barBg}`}>
                <View testID="dock-tab-ai" class={pillCls}>
                  <Icon name="sparkles" size={12} tone={dockTab.active ? "primary" : "muted-foreground"} />
                  <Text class="text-xs font-medium text-foreground">{t("ai.tab_label")}</Text>
                </View>
              </View>
            );
          }
          const tab = () => session.tabsById()[dockTab.panel];
          const handleTabTitlePress = (clickCount: number) => {
            if (!dockTab.active) {
              focusTabInSession(session, dockTab.panel);
            }
            if (clickCount >= 2) {
              lastTabClickPanel = null;
              lastTabClickAt = 0;
              pinTabInSession(session, dockTab.panel);
              return;
            }
            const now = Date.now();
            if (lastTabClickPanel === dockTab.panel && now - lastTabClickAt < 400) {
              lastTabClickPanel = null;
              lastTabClickAt = 0;
              pinTabInSession(session, dockTab.panel);
              return;
            }
            lastTabClickPanel = dockTab.panel;
            lastTabClickAt = now;
          };
          return (
            <View class={`h-[40px] flex-row items-center border-b border-hairline px-1 ${barBg}`}>
              <View
                testID={`dock-tab-${dockTab.panel}`}
                class={pillCls}
                tooltip={tab() ? <AppTooltip text={tab()!.title} /> : undefined}
                onContextMenu={(e) => openTabContextMenu(dockTab.panel, e.pagePosition)}
              >
                <If when={tab()}>
                  {(tItem) => (
                    <View
                      testID={`dock-tab-title-${dockTab.panel}`}
                      class="flex-row items-center gap-1.5"
                      onPress={(e) => handleTabTitlePress(e.clickCount)}
                    >
                      <Icon
                        name={tabIcon(tItem())}
                        size={12}
                        tone={dockTab.active ? "primary" : "muted-foreground"}
                      />
                      <Text
                        testID={`dock-tab-label-${dockTab.panel}`}
                        class={`text-xs text-foreground ${tItem().preview ? "italic" : ""}`}
                      >
                        {formatTabLabel(tItem().title)}
                      </Text>
                      <If when={Boolean(tItem().dirty)}>
                        <View class="size-1.5 rounded-full bg-primary" />
                      </If>
                    </View>
                  )}
                </If>
                <View
                  class="shrink-0"
                  onTouchStart={(e) => e.stopPropagation()}
                  onTouchMove={(e) => e.stopPropagation()}
                  onStartShouldSetResponder={() => true}
                  onResponderTerminationRequest={() => false}
                >
                  <IconButton
                    icon="x"
                    iconSize={11}
                    size="xs"
                    hitSlop={4}
                    accessibilityLabel={t("menu.close_tab")}
                    onPress={() => closeTabInSession(session, dockTab.panel)}
                    class="size-5 shrink-0 rounded-[4px]"
                  />
                </View>
              </View>
            </View>
          );
        }}
        renderPanel={(panel) => {
          const sidebarSurface = isMac ? "bg-transparent" : "bg-sidebar";
          const sidebarBackdrop = isMac
            ? {
                backdrop: {
                  material: "sidebar" as const,
                  blending: "behindWindow" as const,
                  state: "followsWindowActiveState" as const,
                },
              }
            : undefined;

          if (panel.id === NAVIGATOR_PANEL_ID) {
            return (
              <View macos={sidebarBackdrop} class={`flex-1 ${sidebarSurface}`}>
                {props.renderSidebar ? props.renderSidebar() : <NavigatorTree session={session} />}
              </View>
            );
          }
          if (panel.id === INSPECTOR_PANEL_ID) {
            return (
              <View macos={sidebarBackdrop} class={`flex-1 ${sidebarSurface}`}>
                {props.renderInspector ? (
                  props.renderInspector()
                ) : (
                  <InspectorPanel windowId={session.windowId} />
                )}
              </View>
            );
          }
          if (panel.id === AI_PANEL_ID) {
            return (
              <View macos={sidebarBackdrop} class={`flex-1 ${sidebarSurface}`}>
                <AiAssistantPanel />
              </View>
            );
          }
          const tab = session.tabsById()[panel.id];
          if (!tab) {
            return (
              <View class="flex-1 bg-background">
                <EmptyWorkspacePanel session={session} />
              </View>
            );
          }
          return <View class="flex-1 bg-background">{renderTabBody(tab)}</View>;
        }}
      />

      {/* Workspace overlays & detached tab windows */}
      <OpenConnectionPickerModal session={session} />
      <OpenDatabasePickerModal session={session} />
      {session.isMain && (
        <>
          <UnsavedTabCloseDialog />
          <CommandPalettes />
          <CommandLoggerDialog />
          <SafeModeDialog />
          <DetachedTabWindows tabIcon={tabIcon} renderTabBody={renderTabBody} />
          <CreateDbSchemaDialog />
        </>
      )}
      {props.renderOverlays?.()}
    </View>
  );
}
