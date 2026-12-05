import { merchantById } from "@/data/merchants"
import { Payment, PaymentFilters } from "@/data/types"
import {
  DEFAULT_EXPORT_COLUMNS,
  EXPORT_COLUMNS,
  type ExportColumn,
} from "./export-columns"
import { formatMoney } from "./money"

/**
 * CSV export for the payments table.
 *
 * Ops chooses the columns (NWP-101). The card last four is opt-in, because
 * files regularly go to merchants. Column names arrive from the client, so
 * `parseColumns` is the only way a request turns into a column list. The
 * column list itself lives in `export-columns.ts`, which the dialog shares.
 */

export { DEFAULT_EXPORT_COLUMNS, EXPORT_COLUMNS, type ExportColumn }

export type ParsedColumns =
  | { ok: true; columns: ExportColumn[] }
  | { ok: false; error: string }

/**
 * Turns the `columns` query param into a column list.
 *
 * Absent means the default set. Anything present is checked against the
 * allowlist: unknown names and an empty selection are rejected rather than
 * dropped, so the caller never writes an empty or surprising file. Order is
 * the order requested; duplicates are collapsed.
 */
export function parseColumns(raw: string | null): ParsedColumns {
  if (raw === null) return { ok: true, columns: [...DEFAULT_EXPORT_COLUMNS] }

  const requested = raw
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean)
  if (requested.length === 0) {
    return { ok: false, error: "Select at least one column to export." }
  }

  const columns: ExportColumn[] = []
  for (const name of requested) {
    if (!(EXPORT_COLUMNS as readonly string[]).includes(name)) {
      return { ok: false, error: "Unknown export column requested." }
    }
    if (!columns.includes(name as ExportColumn)) columns.push(name as ExportColumn)
  }
  return { ok: true, columns }
}

function escapeCell(value: string): string {
  if (/[",\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`
  return value
}

function cell(payment: Payment, column: ExportColumn): string {
  switch (column) {
    case "id":
      return payment.id
    case "created_at":
      return payment.createdAt
    case "merchant":
      return merchantById(payment.merchantId)?.name ?? payment.merchantId
    case "description":
      return payment.description
    case "status":
      return payment.status
    case "method":
      return payment.method
    case "card_brand":
      return payment.cardBrand ?? ""
    case "last4":
      return payment.last4 ?? ""
    case "amount":
      return formatMoney(payment.amount, payment.currency)
    case "currency":
      return payment.currency
  }
}

/**
 * Serializes rows with the columns given.
 *
 * With no column list this writes every column, including the card last four,
 * because the existing header test pins that. Anything that sends a file to a
 * person must pass the result of `parseColumns` instead of relying on it.
 */
export function toCsv(
  payments: Payment[],
  columns: readonly ExportColumn[] = EXPORT_COLUMNS,
): string {
  const header = columns.join(",")
  const rows = payments.map((payment) =>
    columns.map((column) => escapeCell(cell(payment, column))).join(","),
  )
  return [header, ...rows].join("\n")
}

/**
 * The scope label for the filename. Only allowlisted status values reach it,
 * never client text. A status plus any other filter is `<status>-filtered`, so
 * a narrowed file is never named like the full set.
 */
export function exportLabel(
  scope: "filter" | "all",
  filters: Pick<PaymentFilters, "status" | "merchantId" | "search" | "from" | "to">,
): string {
  if (scope === "all") return "all"
  const status = filters.status && filters.status !== "all" ? filters.status : null
  const hasOther = Boolean(
    filters.merchantId || filters.search || filters.from || filters.to,
  )
  if (status && hasOther) return `${status}-filtered`
  if (status) return status
  return hasOther ? "filtered" : "all"
}

/**
 * `label` names the scope (a status, "all", "filtered"). Callers pass only
 * values they chose themselves, never client text, so the name stays safe.
 */
export function exportFilename(date = new Date(), label?: string): string {
  const day = date.toISOString().slice(0, 10)
  return label ? `payments-${label}-${day}.csv` : `payments-${day}.csv`
}
