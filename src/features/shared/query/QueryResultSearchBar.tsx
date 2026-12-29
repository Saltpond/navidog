import { Text, View } from "nsh";
import { Button as BaseButton } from "nsh/base";
import { t } from "nsh/i18n";
import { Button, Icon, IconButton, Select, TextInput } from "../../../components";
import type { ResultColumn } from "../../../lib/native";
import type { ResultSearchMode } from "./querySqlHelpers";

export interface QueryResultSearchBarProps {
  columns: ResultColumn[];
  selectedColumn: string;
  onChangeColumn: (col: string) => void;
  mode: ResultSearchMode;
  onChangeMode: (mode: ResultSearchMode) => void;
  query: string;
  onChangeQuery: (value: string) => void;
  matchCase: boolean;
  onToggleMatchCase: () => void;
  replaceText: string;
  onChangeReplaceText: (value: string) => void;
  matchCount: number;
  activeMatchIndex: number;
  canReplace: boolean;
  onPrevMatch: () => void;
  onNextMatch: () => void;
  onReplaceCurrent: () => void;
  onReplaceAll: () => void;
  onDone: () => void;
}

const ANY_COLUMN_VALUE = "__any__";

/** TablePlus-aligned inline Search & Replace bar shown above query results when Search is toggled. */
export function QueryResultSearchBar(props: QueryResultSearchBarProps) {
  const columnOptions = () => [
    { value: ANY_COLUMN_VALUE, label: t("query.search_any_column") },
    ...props.columns.map((col) => ({ value: col.name, label: col.name })),
  ];

  const modeOptions = () => [
    { value: "contains", label: t("query.search_contains") },
    { value: "equals", label: t("query.search_equals") },
    { value: "startsWith", label: t("query.search_starts_with") },
    { value: "endsWith", label: t("query.search_ends_with") },
  ];

  return (
    <View
      testID="query-result-search-bar"
      class="gap-1.5 border-b border-hairline bg-surface-subtle/60 px-2.5 py-1.5"
    >
      {/* Row 1: Column | Mode | Search input | Done */}
      <View class="flex-row items-center gap-1.5">
        <Select
          size="xs"
          value={props.selectedColumn}
          options={columnOptions()}
          class="w-32 shrink-0"
          onChange={(val) => props.onChangeColumn(val ?? ANY_COLUMN_VALUE)}
          accessibilityLabel={t("query.search_any_column")}
        />
        <Select
          size="xs"
          value={props.mode}
          options={modeOptions()}
          class="w-28 shrink-0"
          onChange={(val) => props.onChangeMode((val as ResultSearchMode) ?? "contains")}
          accessibilityLabel={t("query.search_contains")}
        />
        <View class="min-w-0 flex-1 flex-row items-center gap-1">
          <TextInput
            testID="query-result-search-input"
            size="xs"
            value={props.query}
            placeholder={t("query.search_placeholder")}
            class="flex-1"
            onChange={props.onChangeQuery}
            onSubmit={props.onNextMatch}
            accessibilityLabel={t("query.search_placeholder")}
          />
          <If when={props.query.length > 0}>
            <Text
              class="shrink-0 font-mono text-[11px] text-muted-foreground"
              style={{ fontVariant: ["tabular-nums"] }}
            >
              {props.matchCount > 0
                ? `${props.activeMatchIndex + 1}/${props.matchCount}`
                : "0"}
            </Text>
            <IconButton
              icon="chevron-up"
              size="xs"
              disabled={props.matchCount === 0}
              accessibilityLabel="Previous match"
              onPress={props.onPrevMatch}
            />
            <IconButton
              icon="chevron-down"
              size="xs"
              disabled={props.matchCount === 0}
              accessibilityLabel="Next match"
              onPress={props.onNextMatch}
            />
          </If>
        </View>
        <Button
          testID="query-result-search-done"
          size="xs"
          variant="soft"
          label={t("query.search_done")}
          class="w-20 shrink-0"
          onPress={props.onDone}
        />
      </View>

      {/* Row 2: Match Case | Replace input | Replace / All */}
      <View class="flex-row items-center gap-1.5">
        <BaseButton
          testID="query-result-match-case"
          class="h-6 w-32 shrink-0 flex-row items-center gap-1.5 rounded-[5px] px-1 hover:bg-foreground/[0.05]"
          onPress={props.onToggleMatchCase}
        >
          <View
            class={`size-3.5 items-center justify-center rounded-[3.5px] border ${
              props.matchCase
                ? "border-primary bg-primary"
                : "border-input bg-card"
            }`}
          >
            <If when={props.matchCase}>
              <Icon name="check" size={10} tone="primary-foreground" />
            </If>
          </View>
          <Text class="text-xs text-foreground">{t("query.search_match_case")}</Text>
        </BaseButton>
        <View class="w-28 shrink-0" />
        <TextInput
          testID="query-result-replace-input"
          size="xs"
          value={props.replaceText}
          placeholder={t("query.search_replace")}
          readonly={!props.canReplace}
          class="flex-1"
          onChange={props.onChangeReplaceText}
          accessibilityLabel={t("query.search_replace")}
        />
        <View
          class="h-[24px] w-20 shrink-0 flex-row items-center overflow-hidden rounded-[6px] bg-foreground/[0.06]"
          style={{ borderCurve: "continuous" }}
        >
          <BaseButton
            testID="query-result-replace-btn"
            disabled={!props.canReplace || props.matchCount === 0}
            class="h-full flex-1 items-center justify-center px-1.5 transition-colors duration-120 hover:bg-foreground/[0.08] disabled:opacity-40"
            onPress={props.onReplaceCurrent}
          >
            <Text class="text-[11px] font-medium text-foreground">
              {t("query.search_replace")}
            </Text>
          </BaseButton>
          <View class="h-3.5 w-px bg-border/80" />
          <BaseButton
            testID="query-result-replace-all-btn"
            disabled={!props.canReplace || props.matchCount === 0}
            class="h-full items-center justify-center px-2 transition-colors duration-120 hover:bg-foreground/[0.08] disabled:opacity-40"
            onPress={props.onReplaceAll}
          >
            <Text class="text-[11px] font-medium text-foreground">
              {t("query.search_replace_all")}
            </Text>
          </BaseButton>
        </View>
      </View>
    </View>
  );
}
