import { signal } from "nsh";
import type { DatasetMutationSummary } from "../components";
import type { ColumnDraft, Dialect, IndexInfo, ResultColumn } from "../lib/native";

export interface DataRowDetailsContext {
  kind: "data-row";
  tabId: string;
  connectionId: string;
  database?: string | null;
  schema?: string | null;
  tableName: string;
  datasetId: number;
  rowIndex: number;
  rev: number;
  editable: boolean;
  columns: ResultColumn[];
  onMutated: (stats: DatasetMutationSummary) => void;
}

export interface StructureColumnDetailsContext {
  kind: "structure-column";
  tabId: string;
  tableName: string;
  dialect: Dialect;
  columnIndex: number;
  column: ColumnDraft;
  originalColumn?: ColumnDraft | null;
  isUnique: boolean;
  originalIsUnique?: boolean;
  fkLabel?: string;
  originalFkLabel?: string;
  checkLabel?: string;
  originalCheckLabel?: string;
  readOnly: boolean;
  onPatch: (patch: Partial<ColumnDraft>) => void;
  onSetUnique: (unique: boolean) => void;
}

export interface IndexItemDetailsContext {
  kind: "index-item";
  tabId: string;
  tableName: string;
  dialect: Dialect;
  indexPos: number;
  index: IndexInfo;
  originalIndex?: IndexInfo | null;
  columnNames: string[];
  readOnly: boolean;
  onPatch: (patch: Partial<IndexInfo>) => void;
}

export type DetailsContext =
  | DataRowDetailsContext
  | StructureColumnDetailsContext
  | IndexItemDetailsContext;

/**
 * Active context driving the right-hand TablePlus-style Details panel.
 * When `null`, the Details panel displays the selected Navigator object (`inspectorTarget`).
 */
export const detailsContext = signal<DetailsContext | null>(null);

export function setDetailsContext(next: DetailsContext | null): void {
  detailsContext.set(next);
}

export function clearDetailsContextForTab(tabId: string): void {
  const cur = detailsContext();
  if (cur && cur.tabId === tabId) {
    detailsContext.set(null);
  }
}
