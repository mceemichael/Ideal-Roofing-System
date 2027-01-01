import { getCloudflareContext } from '@opennextjs/cloudflare'

export interface StaffUserRow {
  id: string
  username: string
  display_name: string
  role: 'admin' | 'staff'
  password_hash: string
  password_salt: string
  active: number
  created_at: string
  updated_at: string
}

export interface SafeStaffUser {
  id: string
  username: string
  displayName: string
  role: 'admin' | 'staff'
  active: boolean
  createdAt: string
}

export interface CategoryRow {
  key: string
  label: string
  next_number: number
  default_service: string
  default_gauge: string
  default_specs: string
  default_colour: string
  turnaround_hours: number
}

export interface PriceItemRow {
  id: string
  category_key: string
  name: string
  unit: string
  unit_price: number
  active: number
  sort_order: number
  updated_at: string
}

export interface InvoiceRow {
  id: string
  invoice_number: number
  category_key: string
  issue_date: string
  customer_name: string
  customer_location: string
  customer_state: string
  customer_phone: string
  service_desc: string
  gauge: string
  further_specs: string
  colour: string
  prepared_by: string
  created_by_user_id: string
  subtotal: number
  discount_type: 'none' | 'fixed' | 'percent'
  discount_value: number
  discount_amount: number
  total_cost: number
  status: 'active' | 'void'
  void_reason: string | null
  voided_at: string | null
  created_at: string
  /** Unguessable token for the public QR verification page (null only for un-backfilled rows). */
  verify_token?: string | null
}

export interface InvoiceItemRow {
  id: string
  invoice_id: string
  sort_order: number
  price_item_id: string | null
  item_name: string
  quantity: number
  unit: string
  unit_price: number
  amount: number
  is_custom: number
  /** Master list price when the invoice was issued (null for custom lines / pre-migration rows). */
  list_unit_price?: number | null
}

export interface DepositRow {
  id: string
  deposit_date: string
  client_name: string
  invoice_id: string | null
  invoice_number_text: string
  total_cost: number
  amount_paid: number
  balance_amount: number
  delivery_status: 'Delivered' | 'Not Delivered'
  notes: string
  created_by_user_id: string
  created_at: string
  updated_at: string
  /** Set when this deposit row mirrors an e-receipt recorded against the PI. */
  receipt_id?: string | null
  source?: string | null
  /** Set when this deposit row came from an unsupplied sale line or carries line-item detail. */
  sale_category?: string | null
  product_or_item?: string | null
  colour?: string | null
  grade?: string | null
  qty?: number | null
  unit_price?: number | null
  customer_phone?: string | null
  sold_by?: string | null
  supply_status?: 'Pending' | 'Supplied' | string | null
  linked_sale_id?: string | null
}

export async function getStaffDb(): Promise<D1Database> {
  const { env } = await getCloudflareContext({ async: true })
  if (!env.STAFF_INVOICES_DB) {
    throw new Error(
      'STAFF_INVOICES_DB D1 binding is not configured. Provision the D1 database and bind STAFF_INVOICES_DB in wrangler.jsonc.'
    )
  }
  return env.STAFF_INVOICES_DB
}

export async function getSetupToken(): Promise<string | undefined> {
  try {
    const { env } = await getCloudflareContext({ async: true })
    if (env.STAFF_SETUP_TOKEN) return env.STAFF_SETUP_TOKEN
  } catch {
    // Fallback to process.env outside Worker runtime
  }
  return process.env.STAFF_SETUP_TOKEN
}

/**
 * Atomically allocates and returns the next 5-digit sequential invoice number
 * for a category. Concurrent calls never collide or skip numbers.
 */
export async function allocateNextInvoiceNumber(
  db: D1Database,
  categoryKey: string
): Promise<number> {
  const row = await db
    .prepare(
      'UPDATE categories SET next_number = next_number + 1 WHERE key = ? RETURNING next_number - 1 AS assigned_number'
    )
    .bind(categoryKey)
    .first<{ assigned_number: number }>()

  if (!row || typeof row.assigned_number !== 'number') {
    throw new Error(`Unknown invoice category: ${categoryKey}`)
  }
  return row.assigned_number
}

export function toSafeUser(row: StaffUserRow): SafeStaffUser {
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    role: row.role,
    active: row.active === 1,
    createdAt: row.created_at,
  }
}
