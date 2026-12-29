// Server-side D1 loading for the ADMIN-ONLY stock book. Never import this from staff-facing routes.
import {
  computeAluzincInventory,
  computeGutterInventory,
  computeStoneInventory,
  findUnmatchedSales,
  summarizeStock,
  type AluzincInventoryRow,
  type AluzincStockInRow,
  type GutterInventoryRow,
  type GutterStockInRow,
  type StockSaleRow,
  type StoneInventoryRow,
  type StoneStockInRow,
} from './stock'

export async function loadStockBook(db: D1Database) {
  const [stoneInv, gutterInv, aluzincInv, stoneIn, gutterIn, aluzincIn, ledger, portal] = await Promise.all([
    db.prepare('SELECT * FROM stone_inventory ORDER BY rowid').all<StoneInventoryRow>(),
    db.prepare('SELECT * FROM gutter_inventory ORDER BY rowid').all<GutterInventoryRow>(),
    db.prepare('SELECT * FROM aluzinc_inventory ORDER BY rowid').all<AluzincInventoryRow>(),
    db.prepare('SELECT * FROM stone_stock_in ORDER BY entry_date DESC, created_at DESC').all<StoneStockInRow>(),
    db.prepare('SELECT * FROM gutter_stock_in ORDER BY entry_date DESC, created_at DESC').all<GutterStockInRow>(),
    db.prepare('SELECT * FROM aluzinc_stock_in ORDER BY entry_date DESC, created_at DESC').all<AluzincStockInRow>(),
    db
      .prepare(
        `SELECT id, category, sale_date, pi_number, customer_name, product_or_item, colour, grade, source, qty, is_voided
         FROM stock_ledger_sales WHERE is_voided = 0`
      )
      .all<StockSaleRow>(),
    // Sales recorded in the portal itself. Rows imported from the staff sales book (import_source set)
    // are already represented by the reconciled warehouse ledger above, so they are not deducted twice.
    // Aluminium sales are included only for AC-* accessories; crossCategoryGutterSales filters the rest.
    db
      .prepare(
        `SELECT id, category, sale_date, pi_number, customer_name, product_or_item, colour, grade, source, supplied, qty, is_voided
         FROM sales_records
         WHERE is_voided = 0 AND (supplied IS NULL OR supplied = 'Yes') AND import_source IS NULL AND category IN ('stone', 'gutter', 'aluzinc', 'aluminium')`
      )
      .all<StockSaleRow>(),
  ])

  const sales: StockSaleRow[] = [
    ...ledger.results.map((s) => ({ ...s, origin: 'warehouse' as const })),
    ...portal.results.map((s) => ({ ...s, origin: 'portal' as const })),
  ]
  const stoneInventory = computeStoneInventory(stoneInv.results, stoneIn.results, sales)
  const gutterInventory = computeGutterInventory(gutterInv.results, gutterIn.results, sales, {
    stone: stoneInv.results,
    aluzinc: aluzincInv.results,
  })
  const aluzincInventory = computeAluzincInventory(aluzincInv.results, aluzincIn.results, sales)
  const unmatchedSales = findUnmatchedSales(stoneInv.results, gutterInv.results, sales, aluzincInv.results)
  const summary = summarizeStock(stoneInventory, gutterInventory, aluzincInventory)
  return {
    stoneInventory,
    gutterInventory,
    aluzincInventory,
    stoneIn: stoneIn.results,
    gutterIn: gutterIn.results,
    aluzincIn: aluzincIn.results,
    unmatchedSales,
    summary,
    salesCounted: { warehouseLedger: ledger.results.length, portalEntered: portal.results.length },
  }
}

export function stockAuditStatement(
  db: D1Database,
  entityType: 'stone_sku' | 'gutter_sku' | 'aluzinc_sku' | 'stone_in' | 'gutter_in' | 'aluzinc_in' | 'ledger_sale',
  entityId: string,
  action: string,
  actor: string,
  changes: unknown
): D1PreparedStatement {
  return db
    .prepare(
      'INSERT INTO stock_audit_log (id, entity_type, entity_id, action, actor_username, changes_json) VALUES (?, ?, ?, ?, ?, ?)'
    )
    .bind(crypto.randomUUID(), entityType, entityId, action, actor, changes === undefined ? null : JSON.stringify(changes))
}
