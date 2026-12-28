import { Text, View, type JSX } from "nsh";
import { t } from "nsh/i18n";
import { Button, IconButton, RefreshButton, Select } from "../../components";

const PAGE_SIZE_OPTIONS = [
  { value: "100", label: "100" },
  { value: "500", label: "500" },
  { value: "1000", label: "1000" },
  { value: "5000", label: "5000" },
];

export type TableViewMode = "data" | "structure" | "index";
export type StructureSubMode = "columns" | "triggers" | "ddl";
export type IndexSubMode = "indexes" | "checks";

export interface TableBottomBarProps {
  isView: boolean;
  viewMode: TableViewMode;
  onViewModeChange: (mode: TableViewMode) => void;
  structureSubMode: StructureSubMode;
  onStructureSubModeChange: (sub: StructureSubMode) => void;
  indexSubMode: IndexSubMode;
  onIndexSubModeChange: (sub: IndexSubMode) => void;
  readOnly?: boolean;
  loading: boolean;
  applying: boolean;
  filterOpen: boolean;
  appliedFilterCount: number;
  onToggleFilter: () => void;
  columnsPickerSlot?: JSX.Element;
  page: number;
  pageSize: number;
  fromRow: number;
  toRow: number;
  totalRows: number | null;
  hasNextPage: boolean;
  onAddRow: () => void;
  onAddColumn: () => void;
  onAddIndex: () => void;
  onRefresh: () => void;
  onPrevPage: () => void;
  onNextPage: () => void;
  onPageSizeChange: (size: number) => void;
}

/**
 * TablePlus-aligned bottom bar:
 * - `[ Data | Structure | Index ]` segmented switch
 * - Mode-linked `+` button (`+ Row` / `+ Column` / `+ Index`) & contextual buttons (`Triggers`, `DDL`, `Checks`)
 * - In Data mode: row range, `[Filter]` toggle, `[Columns]` popover, and pagination controls.
 */
export function TableBottomBar(props: TableBottomBarProps) {
  const isData = () => props.viewMode === "data" || props.isView;
  const isStructure = () => props.viewMode === "structure" && !props.isView;
  const isIndex = () => props.viewMode === "index" && !props.isView;

  const rowSummaryText = () => {
    if (props.totalRows != null) {
      return t("grid.rows_summary", {
        from: props.fromRow,
        to: props.toRow,
        total: props.totalRows,
      });
    }
    return t("grid.rows_summary_open", {
      from: props.fromRow,
      to: props.toRow,
    });
  };

  return (
    <View class="h-10 min-w-0 flex-row items-center justify-between gap-2 overflow-hidden border-t border-hairline bg-surface-subtle/90 px-2.5">
      {/* Left: [Data | Structure | Index] + linked + action & contextual sub-view buttons */}
      <View class="shrink-0 flex-row items-center gap-1.5">
        <If when={!props.isView}>
          <View
            testID="table-view-mode-switch"
            class="flex-row items-center rounded-md border border-border/70 bg-secondary/70 p-0.5"
          >
            <Button
              testID="table-mode-data-btn"
              size="xs"
              variant={isData() ? "primary" : "ghost"}
              label={t("grid.mode_data")}
              onPress={() => props.onViewModeChange("data")}
            />
            <Button
              testID="table-mode-structure-btn"
              size="xs"
              variant={isStructure() ? "primary" : "ghost"}
              label={t("grid.mode_structure")}
              onPress={() => props.onViewModeChange("structure")}
            />
            <Button
              testID="table-mode-index-btn"
              size="xs"
              variant={isIndex() ? "primary" : "ghost"}
              label={t("grid.mode_index")}
              onPress={() => props.onViewModeChange("index")}
            />
          </View>
        </If>

        {/* Data mode: + Row */}
        <If when={isData() && !props.isView && !props.readOnly}>
          <Button
            testID="table-add-row-btn"
            size="xs"
            variant="secondary"
            icon="plus"
            label={t("grid.add_row_short")}
            onPress={props.onAddRow}
          />
        </If>

        {/* Structure mode: + Column | Triggers | DDL */}
        <If when={isStructure()}>
          <If when={!props.readOnly}>
            <Button
              testID="table-add-column-btn"
              size="xs"
              variant="secondary"
              icon="plus"
              label={t("grid.add_column_short")}
              onPress={() => {
                props.onStructureSubModeChange("columns");
                props.onAddColumn();
              }}
            />
          </If>
          <Button
            testID="table-triggers-btn"
            size="xs"
            variant={props.structureSubMode === "triggers" ? "primary" : "secondary"}
            label={t("grid.mode_triggers")}
            onPress={() =>
              props.onStructureSubModeChange(
                props.structureSubMode === "triggers" ? "columns" : "triggers",
              )
            }
          />
          <Button
            testID="table-ddl-btn"
            size="xs"
            variant={props.structureSubMode === "ddl" ? "primary" : "secondary"}
            label={t("grid.mode_ddl")}
            onPress={() =>
              props.onStructureSubModeChange(
                props.structureSubMode === "ddl" ? "columns" : "ddl",
              )
            }
          />
        </If>

        {/* Index mode: + Index | Checks */}
        <If when={isIndex()}>
          <If when={!props.readOnly}>
            <Button
              testID="table-add-index-btn"
              size="xs"
              variant="secondary"
              icon="plus"
              label={t("grid.add_index_short")}
              onPress={() => {
                props.onIndexSubModeChange("indexes");
                props.onAddIndex();
              }}
            />
          </If>
          <Button
            testID="table-checks-btn"
            size="xs"
            variant={props.indexSubMode === "checks" ? "primary" : "secondary"}
            label={t("grid.mode_checks")}
            onPress={() =>
              props.onIndexSubModeChange(
                props.indexSubMode === "checks" ? "indexes" : "checks",
              )
            }
          />
        </If>
      </View>

      {/* Center: row summary in Data mode */}
      <If when={isData()}>
        <Text
          class="min-w-0 flex-1 truncate text-center font-mono text-[11px] text-muted-foreground"
          style={{ fontVariant: ["tabular-nums"] }}
        >
          {rowSummaryText()}
        </Text>
      </If>

      {/* Right: Filter, Columns, Refresh & Pagination in Data mode */}
      <If when={isData()}>
        <View class="shrink-0 flex-row items-center gap-1.5">
          <Button
            testID="table-filter-toggle-btn"
            size="xs"
            variant={props.filterOpen || props.appliedFilterCount > 0 ? "primary" : "secondary"}
            icon="filter"
            label={
              props.appliedFilterCount > 0
                ? `${t("grid.filter")} (${props.appliedFilterCount})`
                : t("grid.filter")
            }
            onPress={props.onToggleFilter}
          />
          {props.columnsPickerSlot}
          <IconButton
            icon="chevron-left"
            size="xs"
            disabled={props.page <= 1 || props.loading}
            accessibilityLabel={t("grid.prev_page")}
            onPress={props.onPrevPage}
          />
          <Select
            size="xs"
            value={String(props.pageSize)}
            options={PAGE_SIZE_OPTIONS}
            onChange={(v) => props.onPageSizeChange(Number(v) || 1000)}
            accessibilityLabel="Page size"
          />
          <IconButton
            icon="chevron-right"
            size="xs"
            disabled={!props.hasNextPage || props.loading}
            accessibilityLabel={t("grid.next_page")}
            onPress={props.onNextPage}
          />
          <RefreshButton
            loading={props.loading || props.applying}
            size="xs"
            accessibilityLabel={t("common.refresh")}
            tooltip={t("common.refresh")}
            onPress={props.onRefresh}
          />
        </View>
      </If>
    </View>
  );
}
