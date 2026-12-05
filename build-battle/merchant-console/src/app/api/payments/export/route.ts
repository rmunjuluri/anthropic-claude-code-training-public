import { filterPayments, parseFilters, sortPayments } from "@/data/queries"
import { exportFilename, parseColumns, toCsv } from "@/lib/csv"
import { NextRequest, NextResponse } from "next/server"

/**
 * Exports payments as CSV (NWP-101).
 *
 * Query params:
 * - `columns`: comma-separated export columns, in output order. Absent means
 *   the default set (no card last four). Empty or unknown names are a 400.
 * - `scope`: `filter` (default) honors the filter params; `all` ignores them.
 *
 * Both go through the one query builder, so the export is never limited to
 * the page the user was looking at.
 */
export function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams

  const parsed = parseColumns(params.get("columns"))
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 })
  }

  const scope = params.get("scope") ?? "filter"
  if (scope !== "filter" && scope !== "all") {
    return NextResponse.json({ error: "Unknown export scope." }, { status: 400 })
  }

  // scope=all runs the same builder with no filters applied.
  const filters = parseFilters(scope === "all" ? new URLSearchParams() : params)
  const rows = sortPayments(
    filterPayments(filters),
    filters.sort,
    filters.direction,
  )

  // Both values below come from the allowlist in parseFilters, not the client.
  const hasOtherFilters = Boolean(
    filters.merchantId || filters.search || filters.from || filters.to,
  )
  const label =
    scope === "all"
      ? "all"
      : filters.status && filters.status !== "all"
        ? filters.status
        : hasOtherFilters
          ? "filtered"
          : "all"

  return new Response(toCsv(rows, parsed.columns), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${exportFilename(new Date(), label)}"`,
    },
  })
}
