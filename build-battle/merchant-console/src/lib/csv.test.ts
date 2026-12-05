import { describe, expect, it } from "vitest"
import { Payment } from "@/data/types"
import { exportFilename, exportLabel, parseColumns, toCsv } from "./csv"
import {
  DEFAULT_EXPORT_COLUMNS,
  EXPORT_COLUMN_LABELS,
  EXPORT_COLUMNS,
} from "./export-columns"

/**
 * The export is the file ops hands to a merchant, so a broken cell is a
 * support ticket rather than a stack trace. These tests pin the escaping and
 * the column contract; NWP-101 changes which columns ship, not how a cell is
 * written, and these should still pass afterwards.
 */

const payment: Payment = {
  id: "pay_0001",
  merchantId: "mch_01",
  amount: 25000,
  currency: "USD",
  status: "captured",
  method: "card",
  cardBrand: "visa",
  last4: "4242",
  createdAt: "2026-03-14T10:15:00.000Z",
  description: "Order 1180",
}

describe("toCsv", () => {
  it("writes a header row followed by one row per payment", () => {
    const lines = toCsv([payment]).split("\n")
    expect(lines).toHaveLength(2)
    expect(lines[0]).toBe(EXPORT_COLUMNS.join(","))
  })

  it("writes only the requested columns, in the order given", () => {
    expect(toCsv([payment], ["id", "amount"])).toBe(
      ["id,amount", "pay_0001,$250.00"].join("\n"),
    )
  })

  it("quotes cells containing a comma, so amounts do not split", () => {
    const large = { ...payment, amount: 123456789 }
    expect(toCsv([large], ["amount"])).toBe(['amount', '"$1,234,567.89"'].join("\n"))
  })

  it("doubles embedded quotes rather than dropping them", () => {
    const quoted = { ...payment, description: 'Order "rush"' }
    expect(toCsv([quoted], ["description"])).toBe(
      ["description", '"Order ""rush"""'].join("\n"),
    )
  })

  it("keeps a newline inside a description in one quoted cell", () => {
    const multiline = { ...payment, description: "Order 1180\nsecond line" }
    const body = toCsv([multiline], ["description"]).split("\n").slice(1).join("\n")
    expect(body).toBe('"Order 1180\nsecond line"')
  })

  it("resolves the merchant name, and falls back to the id when unknown", () => {
    expect(toCsv([payment], ["merchant"])).toContain("Lumen Coffee Roasters")
    const orphan = { ...payment, merchantId: "mch_missing" }
    expect(toCsv([orphan], ["merchant"])).toContain("mch_missing")
  })

  it("writes an empty cell for a payment with no card", () => {
    const bank: Payment = {
      ...payment,
      method: "bank_transfer",
      cardBrand: null,
      last4: null,
    }
    expect(toCsv([bank], ["card_brand", "last4"])).toBe(
      ["card_brand,last4", ","].join("\n"),
    )
  })

  it("emits a header even with no rows", () => {
    expect(toCsv([], ["id"])).toBe("id")
  })
})

describe("parseColumns", () => {
  it("returns a subset of columns in the order requested", () => {
    const parsed = parseColumns("amount,id,status")
    expect(parsed).toEqual({ ok: true, columns: ["amount", "id", "status"] })
    if (!parsed.ok) throw new Error("expected columns")
    expect(toCsv([payment], parsed.columns)).toBe(
      ["amount,id,status", "$250.00,pay_0001,captured"].join("\n"),
    )
  })

  it("leaves out the card last four by default", () => {
    const parsed = parseColumns(null)
    if (!parsed.ok) throw new Error("expected default columns")
    expect(parsed.columns).not.toContain("last4")
    expect(parsed.columns).toHaveLength(EXPORT_COLUMNS.length - 1)
    expect(toCsv([payment], parsed.columns)).not.toContain("4242")
  })

  it("includes the last four only when it is asked for", () => {
    const parsed = parseColumns("id,last4")
    if (!parsed.ok) throw new Error("expected columns")
    expect(toCsv([payment], parsed.columns)).toBe(
      ["id,last4", "pay_0001,4242"].join("\n"),
    )
  })

  it("rejects an empty selection instead of producing an empty file", () => {
    expect(parseColumns("").ok).toBe(false)
    expect(parseColumns(",").ok).toBe(false)
    expect(parseColumns(" , ").ok).toBe(false)
  })

  it("rejects a column that is not on the allowlist, even among valid ones", () => {
    expect(parseColumns("id,card_number").ok).toBe(false)
    expect(parseColumns("id; DROP TABLE payments").ok).toBe(false)
  })

  it("collapses a repeated column", () => {
    expect(parseColumns("id,amount,id")).toEqual({
      ok: true,
      columns: ["id", "amount"],
    })
  })
})

describe("exportLabel", () => {
  const none = { status: "all" as const }

  it("is `all` with no filters, and for scope all whatever the filters are", () => {
    expect(exportLabel("filter", none)).toBe("all")
    expect(exportLabel("all", { status: "disputed", merchantId: "mch_01" })).toBe("all")
  })

  it("names the status when it is the only filter", () => {
    expect(exportLabel("filter", { status: "disputed" })).toBe("disputed")
  })

  it("says `filtered` for filters other than status", () => {
    expect(exportLabel("filter", { ...none, search: "coffee" })).toBe("filtered")
    expect(exportLabel("filter", { ...none, merchantId: "mch_01" })).toBe("filtered")
    expect(exportLabel("filter", { ...none, from: "2026-08-01" })).toBe("filtered")
  })

  it("does not name a narrowed file like the full status set", () => {
    expect(exportLabel("filter", { status: "disputed", merchantId: "mch_01" })).toBe(
      "disputed-filtered",
    )
  })
})

describe("export column list", () => {
  it("has a label for every column and leaves last4 out of the defaults", () => {
    expect(Object.keys(EXPORT_COLUMN_LABELS).sort()).toEqual([...EXPORT_COLUMNS].sort())
    expect(DEFAULT_EXPORT_COLUMNS).not.toContain("last4")
    expect(DEFAULT_EXPORT_COLUMNS).toHaveLength(EXPORT_COLUMNS.length - 1)
  })
})

describe("exportFilename", () => {
  it("stamps the UTC date, so two exports on the same day collide by design", () => {
    expect(exportFilename(new Date("2026-03-14T23:00:00.000Z"))).toBe(
      "payments-2026-03-14.csv",
    )
  })

  it("puts the scope in the name when there is one", () => {
    expect(exportFilename(new Date("2026-08-13T09:00:00.000Z"), "disputed")).toBe(
      "payments-disputed-2026-08-13.csv",
    )
  })
})
