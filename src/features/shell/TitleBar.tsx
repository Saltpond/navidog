import { platform, signal, Text, View } from "nsh";
import { TitleBar as WindowTitleBar } from "nsh/base";
import { t } from "nsh/i18n";
import {
  AppTooltip,
  Button,
  CodeEditor,
  Icon,
  IconButton,
  Popover,
  Separator,
} from "../../components";
import type { SafeMode } from "../../lib/native";
import { SHORTCUTS, shortcutLabel, triggerNewQuery } from "../../lib/shortcuts";
import { getTabStagedChanges } from "../../stores/activeChanges";
import {
  connectedStatus,
  getConnectionById,
  openQueryTabForConnection,
  openRedisBrowserTab,
  openRedisConsoleTab,
  openRedisInfoTab,
  openRedisMonitorTab,
  openRedisPubSubTab,
  saveConnectionConfig,
} from "../../stores/connections";
import { effectiveSafeMode } from "../../stores/safeMode";
import {
  commandLoggerOpen,
  commandPaletteOpen,
  openSettings,
  quickOpenOpen,
} from "../../stores/workspace";
import {
  isInspectorOpenInSession,
  isSidebarOpenInSession,
  mainWorkspaceSession,
  toggleInspectorInSession,
  toggleSidebarInSession,
  type WorkspaceSession,
} from "../../stores/workspaceSessions";
import { parseRedisDbIndex } from "../redis/redisUtils";

/** Capsule corner and the inset of the controls inside it. Inner radius is outer minus inset. */
const CLUSTER_RADIUS = 16;
const CLUSTER_INSET = 2;

const PILL_TINTS: Record<string, { bg: string; border: string }> = {
  red: { bg: "rgba(255, 59, 48, 0.16)", border: "rgba(255, 59, 48, 0.32)" },
  amber: { bg: "rgba(255, 149, 0, 0.16)", border: "rgba(255, 149, 0, 0.32)" },
  green: { bg: "rgba(52, 199, 89, 0.16)", border: "rgba(52, 199, 89, 0.32)" },
  blue: { bg: "rgba(0, 122, 255, 0.15)", border: "rgba(0, 122, 255, 0.30)" },
  purple: { bg: "rgba(175, 82, 222, 0.15)", border: "rgba(175, 82, 222, 0.30)" },
};

const SAFE_MODE_OPTIONS = [
  { value: "silent" as SafeMode, label: () => t("safe_mode.option_silent") },
  {
    value: "alert1" as SafeMode,
    label: () => t("safe_mode.option_alert1"),
    dot: { color: "#F59E0B", filled: true },
  },
  {
    value: "alert2" as SafeMode,
    label: () => t("safe_mode.option_alert2"),
    dot: { color: "#F59E0B", filled: false },
  },
  {
    value: "safe1" as SafeMode,
    label: () => t("safe_mode.option_safe1"),
    dot: { color: "#EF4444", filled: true },
  },
  {
    value: "safe2" as SafeMode,
    label: () => t("safe_mode.option_safe2"),
    dot: { color: "#EF4444", filled: false },
  },
];

function dialectLabel(dialect: string | undefined): string {
  switch (dialect) {
    case "mysql":
      return "MySQL";
    case "mariadb":
      return "MariaDB";
    case "postgres":
      return "PostgreSQL";
    case "sqlite":
      return "SQLite";
    case "redis":
      return "Redis";
    default:
      return "";
  }
}

/**
 * TablePlus-aligned macOS 48px titlebar:
 * `[Sidebar, Connection]` | `[Discard, Preview SQL, Commit]` | `[Safe Mode Lock, DB, SQL]` |
 * `[Tinted Connection/DB/Table Pill]` | `[Command Logger, Command Palette, Settings | Inspector]`.
 */
export function TitleBar(props: { session?: WorkspaceSession } = {}) {
  const session = props.session ?? mainWorkspaceSession;
  const isMac = platform.os === "macos";
  const previewPopoverOpen = signal(false);
  const safeModePopoverOpen = signal(false);

  const activeConn = () => getConnectionById(session.activeConnectionId());
  const activeStatus = () => {
    const cid = session.activeConnectionId();
    return cid ? connectedStatus()[cid] : undefined;
  };
  const isLiveConn = () => Boolean(activeStatus());
  const isRedisActive = () => activeConn()?.dialect === "redis";
  const activeRedisDb = () => parseRedisDbIndex(session.activeDatabase(), activeConn()?.redis?.db ?? 0);
  const activeSafeMode = () => effectiveSafeMode(activeConn());
  const activeTab = () => {
    const id = session.activeTabId();
    return id ? session.tabsById()[id] : undefined;
  };
  const staged = () => getTabStagedChanges(session.activeTabId());
  const hasStaged = () => Boolean(staged() && staged()!.count > 0);
  const stagedSqlText = () => {
    const cur = staged();
    if (!cur || cur.count === 0) return "";
    return cur.getPreviewSql().join(";\n");
  };

  const pillTint = () => {
    const c = activeConn();
    if (!c) return null;
    if (c.color && PILL_TINTS[c.color]) return PILL_TINTS[c.color];
    if (c.isProduction) return PILL_TINTS.red;
    if (c.readOnly) return PILL_TINTS.amber;
    return null;
  };

  const centerPillText = () => {
    const c = activeConn();
    if (!c) return null;
    const envTag = c.isProduction
      ? "PROD"
      : c.readOnly
        ? "READ-ONLY"
        : c.name.toUpperCase();
    const ver = activeStatus()?.version;
    const engine = ver ? `${dialectLabel(c.dialect)} ${ver}` : dialectLabel(c.dialect);
    const db = session.activeDatabase() ?? c.database ?? "";
    const tab = activeTab();
    const obj = tab?.objectName ?? (tab?.kind === "query" ? tab.title : "");
    const parts = [db, obj].filter(Boolean);
    return `${envTag} | ${engine}${parts.length > 0 ? ` : ${parts.join(" : ")}` : ""}`;
  };

  const setConnectionSafeMode = (mode: SafeMode) => {
    const c = activeConn();
    if (!c) return;
    saveConnectionConfig({ ...c, safeMode: mode });
    safeModePopoverOpen.set(false);
  };

  const clusterStyle = {
    borderRadius: CLUSTER_RADIUS,
    borderCurve: "continuous" as const,
    ...(isMac ? { glassEffect: "regular" as const } : {}),
  };
  const innerStyle = {
    borderRadius: CLUSTER_RADIUS - CLUSTER_INSET,
    borderCurve: "continuous" as const,
  };

  return (
    <View
      macos={
        isMac
          ? { backdrop: { material: "titlebar", blending: "withinWindow", state: "followsWindowActiveState" } }
          : undefined
      }
      class={`shrink-0 border-b border-hairline ${isMac ? "bg-transparent" : "bg-surface-subtle"}`}
    >
      <WindowTitleBar class="min-h-12 flex-row items-center justify-between">
        {/* Leading toolbar clusters */}
        <View class={`h-8 shrink-0 flex-row items-center gap-2 ${isMac ? "pl-1" : "pl-3"}`}>
          {/* Capsule 1: Sidebar toggle + Open Connection */}
          <View
            class="h-8 flex-row items-center gap-0.5 border border-border/60 bg-secondary/70 p-0.5"
            style={clusterStyle}
          >
            <IconButton
              icon="sidebar-left"
              size="sm"
              active={isSidebarOpenInSession(session)}
              accessibilityLabel={t("menu.toggle_sidebar")}
              tooltip={`${t("menu.toggle_sidebar")} (${shortcutLabel(SHORTCUTS.toggleSidebar)})`}
              onPress={() => toggleSidebarInSession(session)}
              style={innerStyle}
            />
            <IconButton
              testID="titlebar-open-connection-btn"
              icon="plug"
              size="sm"
              accessibilityLabel={t("connection_manager.open_connection_title")}
              tooltip={t("connection_manager.open_connection_title")}
              onPress={() => session.openConnectionPickerOpen.set(true)}
              style={innerStyle}
            />
          </View>

          {/* Capsule 2: TablePlus Staged Changes [Discard | Preview SQL | Commit] */}
          <If when={!isRedisActive()}>
            <View
              testID="titlebar-staged-cluster"
              class="h-8 flex-row items-center gap-0.5 border border-border/60 bg-secondary/70 p-0.5"
              style={clusterStyle}
            >
              <IconButton
                testID="titlebar-discard-changes-btn"
                icon="x"
                size="sm"
                disabled={!hasStaged() || Boolean(staged()?.applying)}
                accessibilityLabel={t("grid.discard_changes")}
                tooltip={t("grid.discard_changes")}
                onPress={() => staged()?.discard()}
                style={innerStyle}
              />
              <Popover
                open={previewPopoverOpen()}
                onOpenChange={(open) => previewPopoverOpen.set(open)}
                align="start"
                class="w-[460px] p-0"
                trigger={
                  <IconButton
                    testID="titlebar-preview-changes-btn"
                    icon="eye"
                    size="sm"
                    disabled={!hasStaged()}
                    active={previewPopoverOpen()}
                    accessibilityLabel={t("common.preview_sql")}
                    tooltip={t("common.preview_sql")}
                    onPress={() => {}}
                    style={innerStyle}
                  />
                }
              >
                <View class="overflow-hidden" style={{ borderRadius: 10 }}>
                  <View class="h-60 border-b border-hairline">
                    <CodeEditor value={stagedSqlText()} language="sql" readOnly />
                  </View>
                  <View class="flex-row items-center justify-between bg-surface-subtle px-2.5 py-2">
                    <View class="flex-row items-center gap-1.5">
                      <Button
                        size="xs"
                        variant="ghost"
                        icon="x"
                        label={t("common.discard")}
                        onPress={() => {
                          staged()?.discard();
                          previewPopoverOpen.set(false);
                        }}
                      />
                      <Button
                        size="xs"
                        variant="primary"
                        icon="arrow-up"
                        label={t("grid.commit_changes")}
                        onPress={() => {
                          previewPopoverOpen.set(false);
                          void staged()?.commit();
                        }}
                      />
                    </View>
                    <Button
                      size="xs"
                      variant="secondary"
                      label={t("command_logger.open_in_query")}
                      onPress={() => {
                        const cur = staged();
                        const sql = stagedSqlText();
                        if (cur && sql) {
                          openQueryTabForConnection(
                            cur.connectionId,
                            cur.database ?? undefined,
                            sql,
                          );
                        }
                        previewPopoverOpen.set(false);
                      }}
                    />
                  </View>
                </View>
              </Popover>
              <IconButton
                testID="titlebar-commit-changes-btn"
                icon="arrow-up"
                size="sm"
                disabled={!hasStaged() || Boolean(staged()?.applying)}
                accessibilityLabel={t("grid.commit_changes")}
                tooltip={t("grid.commit_changes")}
                onPress={() => void staged()?.commit()}
                style={innerStyle}
              />
            </View>
          </If>

          {/* Capsule 3: Safe Mode Lock + Database Picker + SQL */}
          <View
            class="h-8 flex-row items-center gap-0.5 border border-border/60 bg-secondary/70 p-0.5"
            style={clusterStyle}
          >
            <Popover
              open={safeModePopoverOpen()}
              onOpenChange={(open) => safeModePopoverOpen.set(open)}
              align="start"
              class="w-[460px] p-1.5"
              trigger={
                <IconButton
                  testID="titlebar-safe-mode-btn"
                  icon={
                    activeSafeMode() === "silent" && !activeConn()?.readOnly ? "unlock" : "lock"
                  }
                  size="sm"
                  disabled={!activeConn()}
                  active={activeSafeMode() !== "silent" || Boolean(activeConn()?.readOnly)}
                  accessibilityLabel={t("connection.safe_mode")}
                  tooltip={t("connection.safe_mode")}
                  onPress={() => {}}
                  style={innerStyle}
                />
              }
            >
              <View class="gap-0.5">
                <Each of={SAFE_MODE_OPTIONS} key={(opt) => opt.value}>
                  {(opt) => {
                    const selected = () => activeSafeMode() === opt().value;
                    return (
                      <View
                        testID={`safe-mode-option-${opt().value}`}
                        class={`cursor-pointer flex-row items-center gap-2 rounded-md px-2 py-1.5 ${
                          selected() ? "bg-accent" : "hover:bg-accent/60"
                        }`}
                        onPress={() => setConnectionSafeMode(opt().value)}
                      >
                        <View class="w-3.5 items-center">
                          <If when={selected()}>
                            <Icon name="check" size={12} tone="primary" />
                          </If>
                        </View>
                        <View class="w-4 items-center">
                          <If
                            when={opt().dot}
                            else={<Icon name="unlock" size={12} />}
                          >
                            {(dot) => (
                              <View
                                class="size-2.5 rounded-full"
                                style={
                                  dot().filled
                                    ? { backgroundColor: dot().color }
                                    : { borderWidth: 1.5, borderColor: dot().color }
                                }
                              />
                            )}
                          </If>
                        </View>
                        <Text class="flex-1 text-xs text-foreground">{opt().label()}</Text>
                      </View>
                    );
                  }}
                </Each>
              </View>
            </Popover>
            <IconButton
              testID="titlebar-open-database-btn"
              icon="database"
              size="sm"
              disabled={!isLiveConn()}
              accessibilityLabel={t("connection_manager.open_database_title")}
              tooltip={t("connection_manager.open_database_title")}
              onPress={() => session.openDatabasePickerOpen.set(true)}
              style={innerStyle}
            />
            <Button
              testID="titlebar-new-query-btn"
              variant="ghost"
              size="sm"
              label={isRedisActive() ? t("redis.console") : "SQL"}
              tooltip={`${isRedisActive() ? t("redis.console") : t("menu.new_query")} (${shortcutLabel(SHORTCUTS.newQuery)})`}
              onPress={() => {
                const cid = session.activeConnectionId();
                if (cid && isRedisActive()) {
                  openRedisConsoleTab(cid, activeRedisDb());
                  return;
                }
                if (cid) {
                  openQueryTabForConnection(
                    cid,
                    session.activeDatabase() ?? undefined,
                  );
                  return;
                }
                triggerNewQuery();
              }}
              style={innerStyle}
            />
          </View>

          {/* Redis workspace tools pill */}
          <If when={isRedisActive() && isLiveConn()}>
            <View
              class="h-8 flex-row items-center gap-0.5 border border-border/60 bg-secondary/70 p-0.5"
              style={clusterStyle}
            >
              <Button
                variant="ghost"
                size="sm"
                icon="key"
                label={t("redis.keys")}
                onPress={() => {
                  const cid = session.activeConnectionId();
                  if (cid) openRedisBrowserTab(cid, activeRedisDb());
                }}
                style={innerStyle}
              />
              <Button
                variant="ghost"
                size="sm"
                icon="info"
                label={t("redis.server_info")}
                onPress={() => {
                  const cid = session.activeConnectionId();
                  if (cid) openRedisInfoTab(cid);
                }}
                style={innerStyle}
              />
              <Button
                variant="ghost"
                size="sm"
                icon="terminal"
                label={t("redis.pubsub")}
                onPress={() => {
                  const cid = session.activeConnectionId();
                  if (cid) openRedisPubSubTab(cid);
                }}
                style={innerStyle}
              />
              <Button
                variant="ghost"
                size="sm"
                icon="eye"
                label={t("redis.monitor")}
                onPress={() => {
                  const cid = session.activeConnectionId();
                  if (cid) openRedisMonitorTab(cid);
                }}
                style={innerStyle}
              />
            </View>
          </If>
        </View>

        {/* Center TablePlus tinted status & quick-jump capsule */}
        <Button
          testID="titlebar-status-pill"
          variant="ghost"
          size="sm"
          onPress={() => quickOpenOpen.set(true)}
          accessibilityLabel={t("menu.quick_open")}
          tooltip={
            <AppTooltip
              text={`${centerPillText() ?? t("command.quick_open_placeholder")} (${shortcutLabel(SHORTCUTS.quickOpen)})`}
            />
          }
          class="mx-3 h-8 min-w-36 flex-1 justify-start border border-border/60 bg-secondary/70 px-3 hover:bg-accent/70"
          style={{
            ...clusterStyle,
            ...(pillTint()
              ? { backgroundColor: pillTint()!.bg, borderColor: pillTint()!.border }
              : {}),
          }}
        >
          <Text
            class={`flex-1 truncate font-mono text-[11.5px] ${
              centerPillText() ? "font-medium text-foreground" : "text-muted-foreground"
            }`}
          >
            {centerPillText() ?? t("command.quick_open_placeholder")}
          </Text>
        </Button>

        {/* Trailing utility capsule */}
        <View
          testID="titlebar-trailing"
          class="mr-3 h-8 shrink-0 flex-row items-center gap-0.5 border border-border/60 bg-secondary/70 p-0.5"
          style={clusterStyle}
        >
          <IconButton
            testID="titlebar-command-logger-btn"
            icon="terminal"
            size="sm"
            active={commandLoggerOpen()}
            accessibilityLabel={t("command_logger.title")}
            tooltip={`${t("command_logger.title")} (${shortcutLabel(SHORTCUTS.commandLogger)})`}
            onPress={() => commandLoggerOpen.update((v) => !v)}
            style={innerStyle}
          />
          <IconButton
            icon="command"
            size="sm"
            accessibilityLabel={t("menu.command_palette")}
            tooltip={`${t("menu.command_palette")} (${shortcutLabel(SHORTCUTS.commandPalette)})`}
            onPress={() => commandPaletteOpen.set(true)}
            style={innerStyle}
          />
          <IconButton
            icon="settings"
            size="sm"
            accessibilityLabel={t("menu.settings")}
            tooltip={`${t("menu.settings")} (${shortcutLabel(SHORTCUTS.settings)})`}
            onPress={() => openSettings("general")}
            style={innerStyle}
          />
          <Separator vertical class="mx-0.5" />
          <IconButton
            testID="titlebar-right-dock-toggle"
            icon="sidebar-right"
            size="sm"
            active={isInspectorOpenInSession(session)}
            accessibilityLabel={t("menu.toggle_inspector")}
            tooltip={`${t("menu.toggle_inspector")} (${shortcutLabel(SHORTCUTS.toggleInspector)})`}
            onPress={() => toggleInspectorInSession(session)}
            style={innerStyle}
          />
        </View>
      </WindowTitleBar>
    </View>
  );
}
