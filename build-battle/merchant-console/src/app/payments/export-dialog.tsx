"use client"

import { Button } from "@/components/Button"
import {
  Drawer,
  DrawerBody,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/Drawer"
import {
  DEFAULT_EXPORT_COLUMNS,
  EXPORT_COLUMN_LABELS,
  EXPORT_COLUMNS,
  type ExportColumn,
} from "@/lib/export-columns"
import { Download } from "lucide-react"
import { useState } from "react"

/**
 * Export options for the payments table (NWP-101).
 *
 * This only chooses what to ask for. The server validates the column names
 * again and builds the file, so a hand-edited URL gets no further than this
 * does.
 */

type Scope = "filter" | "all"

// One list shared with the server (src/lib/export-columns.ts), so a column
// added there shows up here. Card digits are opt-in: files go to merchants.
const COLUMNS = EXPORT_COLUMNS.map((id) => ({
  id,
  label: EXPORT_COLUMN_LABELS[id],
}))

export function ExportDialog({
  query,
  filteredCount,
  allCount,
}: {
  /** The page's current filter query string, without page or export params. */
  query: string
  filteredCount: number
  allCount: number
}) {
  const [selected, setSelected] = useState<ExportColumn[]>([
    ...DEFAULT_EXPORT_COLUMNS,
  ])
  const [scope, setScope] = useState<Scope>("filter")

  const count = scope === "all" ? allCount : filteredCount
  const hasColumns = selected.length > 0
  const hasRows = count > 0
  const canDownload = hasColumns && hasRows

  const toggle = (id: ExportColumn) =>
    setSelected((current) =>
      current.includes(id) ? current.filter((c) => c !== id) : [...current, id],
    )

  // Keep the table's own column order in the file, whatever order they ticked.
  const href = () => {
    const params = new URLSearchParams(scope === "all" ? "" : query)
    params.delete("page")
    params.set("scope", scope)
    params.set(
      "columns",
      COLUMNS.filter((c) => selected.includes(c.id))
        .map((c) => c.id)
        .join(","),
    )
    return `/api/payments/export?${params.toString()}`
  }

  return (
    <Drawer>
      <DrawerTrigger asChild>
        <Button variant="secondary" className="w-full gap-2 py-1.5 sm:w-fit">
          <Download
            className="-ml-0.5 size-4 shrink-0 text-gray-400 dark:text-gray-600"
            aria-hidden="true"
          />
          Export
        </Button>
      </DrawerTrigger>
      <DrawerContent>
        <DrawerHeader>
          <DrawerTitle>Export payments</DrawerTitle>
          <DrawerDescription>
            Choose what goes in the file. Card last four is off unless you add it.
          </DrawerDescription>
        </DrawerHeader>

        <DrawerBody className="space-y-6">
          <fieldset>
            <legend className="text-sm font-medium text-gray-900 dark:text-gray-50">
              Scope
            </legend>
            <div className="mt-2 space-y-2">
              {(
                [
                  ["filter", "Current filter", filteredCount],
                  ["all", "All payments", allCount],
                ] as const
              ).map(([value, label, n]) => (
                <label
                  key={value}
                  className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300"
                >
                  <input
                    type="radio"
                    name="export-scope"
                    value={value}
                    checked={scope === value}
                    onChange={() => setScope(value)}
                    className="size-4"
                  />
                  {label}
                  <span className="text-gray-500 tabular-nums">
                    ({n.toLocaleString()})
                  </span>
                </label>
              ))}
            </div>
            {!hasRows && (
              <p role="alert" className="mt-3 text-sm text-red-600 dark:text-red-500">
                No payments match the current filter, so there is nothing to export.
              </p>
            )}
          </fieldset>

          <fieldset>
            <legend className="text-sm font-medium text-gray-900 dark:text-gray-50">
              Columns
            </legend>
            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {COLUMNS.map((column) => (
                <label
                  key={column.id}
                  className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300"
                >
                  <input
                    type="checkbox"
                    checked={selected.includes(column.id)}
                    onChange={() => toggle(column.id)}
                    className="size-4 rounded"
                  />
                  {column.label}
                </label>
              ))}
            </div>
            {!hasColumns && (
              <p role="alert" className="mt-3 text-sm text-red-600 dark:text-red-500">
                Select at least one column to download.
              </p>
            )}
          </fieldset>
        </DrawerBody>

        <DrawerFooter className="items-center sm:justify-between">
          <p className="text-sm text-gray-500" aria-live="polite">
            {count.toLocaleString()} {count === 1 ? "row" : "rows"} will be exported
          </p>
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <DrawerClose asChild>
              <Button variant="secondary">Cancel</Button>
            </DrawerClose>
            {canDownload ? (
              <Button asChild>
                <a href={href()}>Download CSV</a>
              </Button>
            ) : (
              <Button disabled>Download CSV</Button>
            )}
          </div>
        </DrawerFooter>
      </DrawerContent>
    </Drawer>
  )
}
