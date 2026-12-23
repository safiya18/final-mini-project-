import {
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

// 1. Users
export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(), // Firebase UID or "local:<uuid>"
  email: text('email').notNull().unique(),
  fullName: text('full_name').notNull().default(''),
  passwordHash: text('password_hash'), // scrypt salt:hash for local email/password accounts
  authProvider: text('auth_provider').notNull().default('firebase'), // 'firebase' | 'local'
  role: text('role').notNull().default('owner'), // 'owner' | 'staff'
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 2. Shops
export const shops = pgTable(
  'shops',
  {
    id: serial('id').primaryKey(),
    ownerUserId: integer('owner_user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    shopName: text('shop_name').notNull(),
    category: text('category').notNull().default('Kirana & Grocery'),
    phone: text('phone').notNull().default(''),
    address: text('address').notNull().default(''),
    gstNumber: text('gst_number').default(''),
    preferredLanguage: text('preferred_language').notNull().default('en'), // 'en' | 'kn' | 'hi'
    currency: text('currency').notNull().default('INR'),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('shops_owner_idx').on(table.ownerUserId)],
);

// 3. Customers
export const customers = pgTable(
  'customers',
  {
    id: serial('id').primaryKey(),
    shopId: integer('shop_id')
      .references(() => shops.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    phone: text('phone').notNull().default(''),
    address: text('address').notNull().default(''),
    creditLimit: numeric('credit_limit', { precision: 12, scale: 2 }).notNull().default('10000.00'),
    currentBalance: numeric('current_balance', { precision: 12, scale: 2 }).notNull().default('0.00'),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('customers_shop_idx').on(table.shopId)],
);

// 4. Products
export const products = pgTable(
  'products',
  {
    id: serial('id').primaryKey(),
    shopId: integer('shop_id')
      .references(() => shops.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    sku: text('sku').notNull().default(''),
    category: text('category').notNull().default('Groceries'),
    unit: text('unit').notNull().default('pcs'),
    purchasePrice: numeric('purchase_price', { precision: 12, scale: 2 }).notNull().default('0.00'),
    sellingPrice: numeric('selling_price', { precision: 12, scale: 2 }).notNull().default('0.00'),
    stockQuantity: numeric('stock_quantity', { precision: 12, scale: 2 }).notNull().default('0.00'),
    minStockLevel: numeric('min_stock_level', { precision: 12, scale: 2 }).notNull().default('5.00'),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('products_shop_idx').on(table.shopId)],
);

// 5. Sales
export const sales = pgTable(
  'sales',
  {
    id: serial('id').primaryKey(),
    shopId: integer('shop_id')
      .references(() => shops.id, { onDelete: 'cascade' })
      .notNull(),
    customerId: integer('customer_id').references(() => customers.id, { onDelete: 'set null' }),
    invoiceNumber: text('invoice_number').notNull(),
    saleDate: text('sale_date').notNull(), // YYYY-MM-DD
    subtotal: numeric('subtotal', { precision: 12, scale: 2 }).notNull().default('0.00'),
    discount: numeric('discount', { precision: 12, scale: 2 }).notNull().default('0.00'),
    totalAmount: numeric('total_amount', { precision: 12, scale: 2 }).notNull().default('0.00'),
    paymentMethod: text('payment_method').notNull().default('cash'), // 'cash' | 'upi' | 'card' | 'credit'
    paymentStatus: text('payment_status').notNull().default('paid'), // 'paid' | 'pending' | 'partial'
    source: text('source').notNull().default('manual'), // 'manual' | 'ai_assistant' | 'payment_sync'
    notes: text('notes').notNull().default(''),
    isDemo: boolean('is_demo').notNull().default(false),
    createdBy: integer('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('sales_shop_date_idx').on(table.shopId, table.saleDate),
    index('sales_customer_idx').on(table.customerId),
  ],
);

// 6. Sale Items
export const saleItems = pgTable(
  'sale_items',
  {
    id: serial('id').primaryKey(),
    shopId: integer('shop_id')
      .references(() => shops.id, { onDelete: 'cascade' })
      .notNull(),
    saleId: integer('sale_id')
      .references(() => sales.id, { onDelete: 'cascade' })
      .notNull(),
    productId: integer('product_id').references(() => products.id, { onDelete: 'set null' }),
    productName: text('product_name').notNull(),
    quantity: numeric('quantity', { precision: 12, scale: 2 }).notNull(),
    unitPrice: numeric('unit_price', { precision: 12, scale: 2 }).notNull(),
    purchasePrice: numeric('purchase_price', { precision: 12, scale: 2 }).notNull().default('0.00'),
    lineTotal: numeric('line_total', { precision: 12, scale: 2 }).notNull(),
  },
  (table) => [index('sale_items_sale_idx').on(table.saleId)],
);

// 7. Expenses
export const expenses = pgTable(
  'expenses',
  {
    id: serial('id').primaryKey(),
    shopId: integer('shop_id')
      .references(() => shops.id, { onDelete: 'cascade' })
      .notNull(),
    title: text('title').notNull(),
    category: text('category').notNull().default('Others'), // 'Transport' | 'Electricity' | 'Rent' | 'Staff Salary' | 'Maintenance' | 'Others'
    amount: numeric('amount', { precision: 12, scale: 2 }).notNull(),
    expenseDate: text('expense_date').notNull(), // YYYY-MM-DD
    paymentMethod: text('payment_method').notNull().default('cash'),
    notes: text('notes').notNull().default(''),
    source: text('source').notNull().default('manual'), // 'manual' | 'ai_assistant'
    isDemo: boolean('is_demo').notNull().default(false),
    createdBy: integer('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('expenses_shop_date_idx').on(table.shopId, table.expenseDate)],
);

// 8. Credit Transactions
export const creditTransactions = pgTable(
  'credit_transactions',
  {
    id: serial('id').primaryKey(),
    shopId: integer('shop_id')
      .references(() => shops.id, { onDelete: 'cascade' })
      .notNull(),
    customerId: integer('customer_id')
      .references(() => customers.id, { onDelete: 'cascade' })
      .notNull(),
    saleId: integer('sale_id').references(() => sales.id, { onDelete: 'set null' }),
    transactionType: text('transaction_type').notNull(), // 'credit_given' | 'repayment' | 'adjustment'
    amount: numeric('amount', { precision: 12, scale: 2 }).notNull(),
    balanceAfter: numeric('balance_after', { precision: 12, scale: 2 }).notNull(),
    description: text('description').notNull().default(''),
    transactionDate: text('transaction_date').notNull(), // YYYY-MM-DD
    source: text('source').notNull().default('manual'),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('credit_tx_shop_customer_idx').on(table.shopId, table.customerId),
    index('credit_tx_date_idx').on(table.transactionDate),
  ],
);

// 9. Customer Repayments
export const customerRepayments = pgTable(
  'customer_repayments',
  {
    id: serial('id').primaryKey(),
    shopId: integer('shop_id')
      .references(() => shops.id, { onDelete: 'cascade' })
      .notNull(),
    customerId: integer('customer_id')
      .references(() => customers.id, { onDelete: 'cascade' })
      .notNull(),
    creditTransactionId: integer('credit_transaction_id').references(() => creditTransactions.id, {
      onDelete: 'set null',
    }),
    amount: numeric('amount', { precision: 12, scale: 2 }).notNull(),
    paymentMethod: text('payment_method').notNull().default('cash'),
    repaymentDate: text('repayment_date').notNull(), // YYYY-MM-DD
    referenceNo: text('reference_no').notNull().default(''),
    notes: text('notes').notNull().default(''),
    source: text('source').notNull().default('manual'),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('repayments_shop_customer_idx').on(table.shopId, table.customerId)],
);

// 10. Suppliers
export const suppliers = pgTable(
  'suppliers',
  {
    id: serial('id').primaryKey(),
    shopId: integer('shop_id')
      .references(() => shops.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    contactPerson: text('contact_person').notNull().default(''),
    phone: text('phone').notNull().default(''),
    email: text('email').notNull().default(''),
    address: text('address').notNull().default(''),
    category: text('category').notNull().default('Wholesale FMCG'),
    totalPurchased: numeric('total_purchased', { precision: 12, scale: 2 }).notNull().default('0.00'),
    totalPaid: numeric('total_paid', { precision: 12, scale: 2 }).notNull().default('0.00'),
    pendingBalance: numeric('pending_balance', { precision: 12, scale: 2 }).notNull().default('0.00'),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('suppliers_shop_idx').on(table.shopId)],
);

// 11. Supplier Payments
export const supplierPayments = pgTable(
  'supplier_payments',
  {
    id: serial('id').primaryKey(),
    shopId: integer('shop_id')
      .references(() => shops.id, { onDelete: 'cascade' })
      .notNull(),
    supplierId: integer('supplier_id')
      .references(() => suppliers.id, { onDelete: 'cascade' })
      .notNull(),
    entryType: text('entry_type').notNull().default('payment'), // 'purchase' | 'payment'
    amount: numeric('amount', { precision: 12, scale: 2 }).notNull(),
    paymentMethod: text('payment_method').notNull().default('bank_transfer'),
    paymentDate: text('payment_date').notNull(), // YYYY-MM-DD
    referenceNo: text('reference_no').notNull().default(''),
    notes: text('notes').notNull().default(''),
    balanceAfter: numeric('balance_after', { precision: 12, scale: 2 }).notNull().default('0.00'),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('supplier_payments_shop_idx').on(table.shopId, table.supplierId)],
);

// 12. Inventory Movements
export const inventoryMovements = pgTable(
  'inventory_movements',
  {
    id: serial('id').primaryKey(),
    shopId: integer('shop_id')
      .references(() => shops.id, { onDelete: 'cascade' })
      .notNull(),
    productId: integer('product_id')
      .references(() => products.id, { onDelete: 'cascade' })
      .notNull(),
    movementType: text('movement_type').notNull(), // 'purchase' | 'sale' | 'adjustment' | 'return'
    quantityChange: numeric('quantity_change', { precision: 12, scale: 2 }).notNull(),
    quantityBefore: numeric('quantity_before', { precision: 12, scale: 2 }).notNull(),
    quantityAfter: numeric('quantity_after', { precision: 12, scale: 2 }).notNull(),
    unitCost: numeric('unit_cost', { precision: 12, scale: 2 }).notNull().default('0.00'),
    referenceType: text('reference_type').notNull().default('manual'),
    referenceId: text('reference_id').notNull().default(''),
    notes: text('notes').notNull().default(''),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('inv_movements_shop_prod_idx').on(table.shopId, table.productId)],
);

// 13. UPI Payments
export const upiPayments = pgTable(
  'upi_payments',
  {
    id: serial('id').primaryKey(),
    shopId: integer('shop_id')
      .references(() => shops.id, { onDelete: 'cascade' })
      .notNull(),
    saleId: integer('sale_id').references(() => sales.id, { onDelete: 'set null' }),
    externalTxnId: text('external_txn_id').notNull(),
    orderId: text('order_id').notNull().default(''),
    payerName: text('payer_name').notNull().default('Walk-in Customer'),
    payerVpa: text('payer_vpa').notNull().default(''),
    amount: numeric('amount', { precision: 12, scale: 2 }).notNull(),
    status: text('status').notNull().default('success'), // 'success' | 'pending' | 'failed'
    provider: text('provider').notNull().default('paytm_merchant'),
    mode: text('mode').notNull().default('demo'), // 'live' | 'demo'
    rawSummary: text('raw_summary').notNull().default(''),
    receivedAt: timestamp('received_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('upi_payments_shop_txn_unique').on(table.shopId, table.externalTxnId)],
);

// 14. Payment Webhook Events (idempotency & signature audit)
export const paymentWebhookEvents = pgTable(
  'payment_webhook_events',
  {
    id: serial('id').primaryKey(),
    shopId: integer('shop_id')
      .references(() => shops.id, { onDelete: 'cascade' })
      .notNull(),
    eventId: text('event_id').notNull().unique(),
    provider: text('provider').notNull().default('paytm_merchant'),
    signatureValid: boolean('signature_valid').notNull().default(false),
    status: text('status').notNull().default('processed'), // 'processed' | 'duplicate' | 'rejected' | 'ignored'
    mode: text('mode').notNull().default('demo'), // 'live' | 'demo'
    payloadSummary: text('payload_summary').notNull().default(''),
    errorMessage: text('error_message').notNull().default(''),
    receivedAt: timestamp('received_at').defaultNow().notNull(),
  },
  (table) => [index('webhook_events_shop_idx').on(table.shopId)],
);

// 15. Notifications
export const notifications = pgTable(
  'notifications',
  {
    id: serial('id').primaryKey(),
    shopId: integer('shop_id')
      .references(() => shops.id, { onDelete: 'cascade' })
      .notNull(),
    type: text('type').notNull().default('system'), // 'low_stock' | 'sale' | 'expense' | 'credit' | 'payment' | 'system'
    severity: text('severity').notNull().default('info'), // 'info' | 'warning' | 'success' | 'alert'
    title: text('title').notNull(),
    message: text('message').notNull(),
    isRead: boolean('is_read').notNull().default(false),
    referenceType: text('reference_type').notNull().default(''),
    referenceId: text('reference_id').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('notifications_shop_idx').on(table.shopId, table.isRead)],
);

// 16. Audit Logs
export const auditLogs = pgTable(
  'audit_logs',
  {
    id: serial('id').primaryKey(),
    shopId: integer('shop_id')
      .references(() => shops.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').notNull().default(''),
    summary: text('summary').notNull(),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().default({}),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('audit_logs_shop_idx').on(table.shopId)],
);

// 17. Assistant Chat History (persists conversational AI Business Assistant interactions)
export const assistantMessages = pgTable(
  'assistant_messages',
  {
    id: serial('id').primaryKey(),
    shopId: integer('shop_id')
      .references(() => shops.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
    role: text('role').notNull(), // 'user' | 'assistant'
    content: text('content').notNull(),
    language: text('language').notNull().default('en'),
    intent: text('intent').notNull().default(''),
    extractedPayload: jsonb('extracted_payload').$type<Record<string, unknown> | null>(),
    confirmationStatus: text('confirmation_status').notNull().default('none'), // 'none' | 'pending' | 'confirmed' | 'cancelled' | 'edited'
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('assistant_messages_shop_idx').on(table.shopId)],
);
