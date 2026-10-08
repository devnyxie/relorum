"use client";

import { useMemo } from "react";
import {
  metaHelper,
  rowSelectionFeature,
  rowSortingFeature,
  tableFeatures,
  useTable,
  type ColumnDef,
  type OnChangeFn,
  type RowSelectionState,
  type SortingState,
} from "@tanstack/react-table";
import { ArrowDown, ArrowUp, ChevronsUpDown } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";

interface DataTableColumnMeta {
  headerClassName?: string;
  cellClassName?: string;
}

export const dataTableFeatures = tableFeatures({
  rowSortingFeature,
  rowSelectionFeature,
  columnMeta: metaHelper<DataTableColumnMeta>(),
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- columns mix value types
export type DataTableColumn<T extends object> = ColumnDef<typeof dataTableFeatures, T, any>;

// Sorting is always the caller's: rows arrive already in order, and a header
// click only reports the new sort (asc → desc → off). That keeps one sort
// definition per screen, whether it runs on the client or the server.
export function DataTable<T extends object>({
  data,
  columns,
  getRowId,
  sorting,
  onSortingChange,
  rowSelection,
  onRowSelectionChange,
  onRowClick,
  activeRowId,
}: {
  data: T[];
  columns: DataTableColumn<T>[];
  getRowId: (row: T) => string;
  sorting: SortingState;
  onSortingChange: OnChangeFn<SortingState>;
  rowSelection?: RowSelectionState;
  onRowSelectionChange?: OnChangeFn<RowSelectionState>;
  onRowClick?: (row: T) => void;
  activeRowId?: string | null;
}) {
  const selectable = rowSelection !== undefined;
  const allColumns = useMemo(() => (selectable ? [selectionColumn<T>(), ...columns] : columns), [selectable, columns]);
  const table = useTable({
    features: dataTableFeatures,
    data,
    columns: allColumns,
    getRowId,
    state: { sorting, ...(selectable && { rowSelection }) },
    onSortingChange,
    onRowSelectionChange,
    enableRowSelection: selectable,
    manualSorting: true,
    enableMultiSort: false,
  });

  return (
    <table data-slot="table" className="w-full border-collapse text-sm">
      <TableHeader className="sticky top-0 z-10 bg-background">
        {table.getHeaderGroups().map((group) => (
          <TableRow key={group.id} className="hover:bg-transparent">
            {group.headers.map((header) => {
              const sorted = header.column.getIsSorted();
              return (
                <TableHead
                  key={header.id}
                  aria-sort={sorted === "asc" ? "ascending" : sorted === "desc" ? "descending" : undefined}
                  className={cn(
                    "px-3 text-caption2 font-medium uppercase tracking-widest text-faint first:pl-6 last:pr-6",
                    header.column.columnDef.meta?.headerClassName,
                  )}
                >
                  {header.isPlaceholder ? null : header.column.getCanSort() ? (
                    <button
                      type="button"
                      onClick={header.column.getToggleSortingHandler()}
                      className={cn(
                        "-mx-1 inline-flex items-center gap-1 rounded px-1 py-1 uppercase tracking-widest outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
                        sorted && "text-foreground",
                      )}
                    >
                      <table.FlexRender header={header} />
                      {sorted === "asc" ? (
                        <ArrowUp className="size-3" />
                      ) : sorted === "desc" ? (
                        <ArrowDown className="size-3" />
                      ) : (
                        <ChevronsUpDown className="size-3 opacity-50" />
                      )}
                    </button>
                  ) : (
                    <table.FlexRender header={header} />
                  )}
                </TableHead>
              );
            })}
          </TableRow>
        ))}
      </TableHeader>
      <TableBody>
        {table.getRowModel().rows.map((row) => (
          <TableRow
            key={row.id}
            data-state={row.getIsSelected() ? "selected" : undefined}
            onClick={onRowClick && (() => onRowClick(row.original))}
            className={cn(
              onRowClick && "cursor-pointer",
              row.id === activeRowId && "bg-card ring-1 ring-inset ring-accent/50",
            )}
          >
            {row.getAllCells().map((cell) => (
              <TableCell
                key={cell.id}
                className={cn("px-3 py-2.5 first:pl-6 last:pr-6", cell.column.columnDef.meta?.cellClassName)}
              >
                <table.FlexRender cell={cell} />
              </TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </table>
  );
}

function selectionColumn<T extends object>(): DataTableColumn<T> {
  return {
    id: "select",
    enableSorting: false,
    meta: { headerClassName: "w-10", cellClassName: "w-10" },
    header: ({ table }) => (
      <Checkbox
        aria-label="Select all"
        checked={table.getIsAllRowsSelected()}
        indeterminate={table.getIsSomeRowsSelected() && !table.getIsAllRowsSelected()}
        onCheckedChange={(checked) => table.toggleAllRowsSelected(checked)}
      />
    ),
    cell: ({ row }) => (
      // The row itself opens the item; the checkbox cell must not.
      <span className="flex" onClick={(e) => e.stopPropagation()}>
        <Checkbox
          aria-label="Select row"
          checked={row.getIsSelected()}
          onCheckedChange={(checked) => row.toggleSelected(checked)}
        />
      </span>
    ),
  };
}
