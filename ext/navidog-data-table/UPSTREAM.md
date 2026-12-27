# Upstream Provenance: `navidog-data-table`

- **Upstream repository**: `https://github.com/longbridge/nsh`
- **Upstream path**: `crates/nsh-base/src/data_table/` (+ `crates/nsh-base/src/window.rs`)
- **Upstream version**: `nsh-base v0.11.1`
- **Upstream commit SHA**: `9b9260cd8ce04e797729e424c6188f79715bce85`

## Architecture & Merge Policy

All copied upstream files live in `src/data_table/` and `src/window.rs` with the smallest possible import adjustments (`nsh_base::` instead of `crate::`) and minimal extension hooks. All Navidog database spreadsheet extensions live in isolated sibling modules so future upstream pulls from `longbridge/nsh` remain trivial:

1. `src/editing.rs` — Inline cell editing state machine (Enter / double-click / direct typing, Tab / Shift+Tab / Enter commit-and-advance, Escape cancel, NULL / empty string shortcuts).
2. `src/multi_selection.rs` — Non-contiguous Cmd/Ctrl multi-selection (disjoint rows, columns, cells) + header/row-number drag range helpers layered cleanly alongside upstream `cellRangeSelectable`.
3. `src/cell_state.rs` — Database semantic cell & column state hooks (`NULL`, dirty/modified, pending insert, pending delete, PK/FK badges, multi-column sort priority badges).
4. `src/clipboard.rs` — Rectangular matrix paste parser (TSV/CSV) and multi-format copy serializers (`TSV`, `CSV`, `JSON`, dialect-quoted `INSERT INTO ... VALUES ...` SQL).

## Local Deltas in Copied Upstream Files

- `src/data_table/axis.rs`: synced cleanly with `nsh-base v0.11.1` (`project` / `projected_content` proportional scrollbar projection); zero local deltas.
- `src/data_table/columns.rs`: synced with `nsh-base v0.11.1` (key-sequence order tracking in `updated`, `all()` accessor, batched `apply_fits`, NaN width guard); replaced `crate::sort::sort_by_key` with standard `slice::sort_by_key`.
- `src/data_table/controller.rs`: synced with `nsh-base v0.11.1` (`sync_rows_axis` / `reproject_rows`, `scroll_to_offset` / `DataTableEvent::Scroll`, `display_cell_text` single-line break folding & measurement, `wheel_points` Shift-wheel horizontal scrolling, `take_focus` / `give_up_focus`, `sync_columns` active/drag/resize cleanup, `columns_rev` refresh on column-only updates, and `load_more_at` reset when row count changes). Navidog deltas: `crate::terminal` -> `nsh_base::terminal`; bound in-process `navidog_db::GridDataset` (`dataset_id`/`dataset_rev`) with O(1) cell text and staged visual flags (plus `data_index` tracked in `columns_rev`); O(1) `FxHashMap` `cell_classes` index; native Rust inline cell editing (`start_edit`/`commit_edit`/`cancel_edit`/`set_cell_null` + inline-editing key interception); `suspend_grid_copy` gate for `mod+c`; and RFC 4180 CSV clipboard copy with headers (`format_selection_csv`) instead of TSV.
- `src/data_table/data.rs`: synced with `nsh-base v0.11.1` (mixed object/array row lookup and `pooled_thread_local!` `RowCache`). Navidog delta: `write_tsv` omitted because clipboard copy uses RFC 4180 CSV.
- `src/data_table/selection.rs`: synced cleanly with `nsh-base v0.11.1`; zero local deltas.
- `src/data_table/parts.rs`: switched `crate::text_view::PartStyle` -> `nsh_base::text_view::PartStyle` and added `row_deleted`, `row_inserted`, `cell_null`, `cell_dirty`, `cell_editor`, and `cell_editor_input` styling parts.
- `src/data_table/view.rs`: synced with `nsh-base v0.11.1` (per-column `renderCell`, `BarTargets` echoed scroll queue, clipped `fixed_edge`, `pooled_thread_local!` cell keys, `display_cell_text`, column-identity header rebuilds, `wheel_points`, and `loadingView` wheel pass-through). Navidog deltas: `crate::` -> `nsh_base::`, pure-Rust dataset row/cell state styling + `tabular_nums`, and native Rust `input()` inline cell editor in `cell_editor_overlay` above `hit_layer` (a bound `GridDataset` uses the dataset revision for `row_hash`).
- `src/data_table/mod.rs`: synced with `nsh-base v0.11.1` (`DataTableColumn.render_cell`, `DataTableEvent::Scroll`, `scroll_offset`/`scroll_to_offset`, `take_focus`/`give_up_focus`), renamed exported component to `NavidogDataTable` (avoiding name collision with `nsh/base`'s `DataTable`), and added `data_index`/`tabular_nums` column fields, `dataset_id`/`dataset_rev`/`editable`/`editing_cell`/`render_editor` props, `CellEditCommit`/`EditingChange` events, and `start_edit`/`cancel_edit`/`set_cell_null` ref methods.

## Upgrading from Future `longbridge/nsh` Releases

1. Diff upstream `crates/nsh-base/src/data_table` (and `crates/nsh-base/src/window.rs`) between `9b9260cd8ce04e797729e424c6188f79715bce85` and the target SHA.
2. Apply the upstream patch cleanly to `src/data_table/` and `src/window.rs`.
3. Re-verify the local deltas above and run `cargo test -p navidog-data-table`.
