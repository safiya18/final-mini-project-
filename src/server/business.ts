import { and, desc, eq, gte, ilike, lte, or, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  auditLogs,
  creditTransactions,
  customerRepayments,
  customers,
  expenses,
  inventoryMovements,
  notifications,
  paymentWebhookEvents,
  products,
  saleItems,
  sales,
  supplierPayments,
  suppliers,
  upiPayments,
} from '../db/schema.ts';
import { daysAgoISO, money, todayISO, toNum } from '../lib/security.ts';

export const EXPENSE_CATEGORIES = [
  'Transport',
  'Electricity',
  'Rent',
  'Staff Salary',
  'Maintenance',
  'Others',
] as const;

export const PAYMENT_METHODS = ['cash', 'upi', 'card', 'credit'] as const;

function nextInvoiceNumber(shopId: number): string {
  const datePart = todayISO().replace(/-/g, '').slice(2);
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `DD-${shopId}-${datePart}-${rand}`;
}

export interface SaleItemInput {
  productId?: number | null;
  productName: string;
  quantity: number;
  unitPrice: number;
}

export interface CreateSaleInput {
  shopId: number;
  userId?: number | null;
  customerId?: number | null;
  customerName?: string;
  saleDate?: string;
  discount?: number;
  paymentMethod: 'cash' | 'upi' | 'card' | 'credit';
  source?: 'manual' | 'ai_assistant' | 'payment_sync';
  notes?: string;
  items?: SaleItemInput[];
  quickAmount?: number;
  isDemo?: boolean;
}

export async function recordSaleTx(input: CreateSaleInput) {
  return db.transaction(async (tx) => {
    const saleDate = input.saleDate && /^\d{4}-\d{2}-\d{2}$/.test(input.saleDate)
      ? input.saleDate
      : todayISO();
    const discount = Math.max(0, input.discount ?? 0);

    let resolvedCustomerId: number | null = input.customerId ?? null;
    if (resolvedCustomerId) {
      const [cust] = await tx
        .select()
        .from(customers)
        .where(and(eq(customers.id, resolvedCustomerId), eq(customers.shopId, input.shopId)))
        .limit(1);
      if (!cust) throw new Error('Selected customer was not found in your shop.');
    } else if (input.customerName && input.customerName.trim()) {
      const matched = await tx
        .select()
        .from(customers)
        .where(
          and(
            eq(customers.shopId, input.shopId),
            ilike(customers.name, input.customerName.trim()),
          ),
        )
        .limit(1);
      if (matched[0]) {
        resolvedCustomerId = matched[0].id;
      } else if (input.paymentMethod === 'credit') {
        const [newCust] = await tx
          .insert(customers)
          .values({
            shopId: input.shopId,
            name: input.customerName.trim(),
            currentBalance: '0.00',
            isDemo: input.isDemo ?? false,
          })
          .returning();
        resolvedCustomerId = newCust.id;
      }
    }

    if (input.paymentMethod === 'credit' && !resolvedCustomerId) {
      throw new Error('Please select or specify a customer for credit sales.');
    }

    const lineItems: Array<{
      productId: number | null;
      productName: string;
      quantity: number;
      unitPrice: number;
      purchasePrice: number;
      lineTotal: number;
    }> = [];

    if (input.items && input.items.length > 0) {
      for (const item of input.items) {
        const qty = Number(item.quantity);
        if (!Number.isFinite(qty) || qty <= 0) {
          throw new Error(`Invalid quantity for "${item.productName}".`);
        }

        let prodRecord: typeof products.$inferSelect | undefined;
        if (item.productId) {
          const rows = await tx
            .select()
            .from(products)
            .where(and(eq(products.id, item.productId), eq(products.shopId, input.shopId)))
            .limit(1);
          prodRecord = rows[0];
          if (!prodRecord) {
            throw new Error(`Product "${item.productName}" not found in your inventory.`);
          }
        }

        const unitPrice = prodRecord
          ? Number.isFinite(item.unitPrice) && item.unitPrice > 0
            ? item.unitPrice
            : toNum(prodRecord.sellingPrice)
          : Number(item.unitPrice);

        if (!Number.isFinite(unitPrice) || unitPrice < 0) {
          throw new Error(`Invalid price for "${item.productName}".`);
        }

        const purchasePrice = prodRecord ? toNum(prodRecord.purchasePrice) : unitPrice * 0.78;
        lineItems.push({
          productId: prodRecord ? prodRecord.id : null,
          productName: prodRecord ? prodRecord.name : item.productName.trim() || 'General Item',
          quantity: qty,
          unitPrice,
          purchasePrice,
          lineTotal: Math.round(qty * unitPrice * 100) / 100,
        });
      }
    } else if (input.quickAmount && input.quickAmount > 0) {
      lineItems.push({
        productId: null,
        productName: input.notes?.trim() ? input.notes.trim() : 'General Store Sale',
        quantity: 1,
        unitPrice: input.quickAmount,
        purchasePrice: Math.round(input.quickAmount * 0.78 * 100) / 100,
        lineTotal: input.quickAmount,
      });
    } else {
      throw new Error('Add at least one product or enter a sale amount.');
    }

    const subtotal = lineItems.reduce((acc, i) => acc + i.lineTotal, 0);
    const totalAmount = Math.max(0, subtotal - discount);
    if (totalAmount <= 0) {
      throw new Error('Total sale amount must be greater than zero.');
    }

    const invoiceNumber = nextInvoiceNumber(input.shopId);
    const paymentStatus = input.paymentMethod === 'credit' ? 'pending' : 'paid';

    const [createdSale] = await tx
      .insert(sales)
      .values({
        shopId: input.shopId,
        customerId: resolvedCustomerId,
        invoiceNumber,
        saleDate,
        subtotal: money(subtotal),
        discount: money(discount),
        totalAmount: money(totalAmount),
        paymentMethod: input.paymentMethod,
        paymentStatus,
        source: input.source ?? 'manual',
        notes: input.notes?.trim() ?? '',
        isDemo: input.isDemo ?? false,
        createdBy: input.userId ?? null,
      })
      .returning();

    const lowStockTriggered: Array<{ id: number; name: string; stock: number; min: number; unit: string }> = [];

    for (const item of lineItems) {
      await tx.insert(saleItems).values({
        shopId: input.shopId,
        saleId: createdSale.id,
        productId: item.productId,
        productName: item.productName,
        quantity: money(item.quantity),
        unitPrice: money(item.unitPrice),
        purchasePrice: money(item.purchasePrice),
        lineTotal: money(item.lineTotal),
      });

      if (item.productId) {
        const [prod] = await tx
          .select()
          .from(products)
          .where(and(eq(products.id, item.productId), eq(products.shopId, input.shopId)))
          .limit(1);

        if (prod) {
          const before = toNum(prod.stockQuantity);
          const after = Math.max(0, before - item.quantity);
          await tx
            .update(products)
            .set({ stockQuantity: money(after), updatedAt: new Date() })
            .where(eq(products.id, prod.id));

          await tx.insert(inventoryMovements).values({
            shopId: input.shopId,
            productId: prod.id,
            movementType: 'sale',
            quantityChange: money(-item.quantity),
            quantityBefore: money(before),
            quantityAfter: money(after),
            unitCost: prod.purchasePrice,
            referenceType: 'sale',
            referenceId: String(createdSale.id),
            notes: `Sold via invoice ${invoiceNumber}`,
            isDemo: input.isDemo ?? false,
          });

          if (after <= toNum(prod.minStockLevel)) {
            lowStockTriggered.push({
              id: prod.id,
              name: prod.name,
              stock: after,
              min: toNum(prod.minStockLevel),
              unit: prod.unit,
            });
          }
        }
      }
    }

    if (input.paymentMethod === 'credit' && resolvedCustomerId) {
      const [cust] = await tx
        .select()
        .from(customers)
        .where(eq(customers.id, resolvedCustomerId))
        .limit(1);
      if (cust) {
        const nextBalance = toNum(cust.currentBalance) + totalAmount;
        await tx
          .update(customers)
          .set({ currentBalance: money(nextBalance), updatedAt: new Date() })
          .where(eq(customers.id, cust.id));

        await tx.insert(creditTransactions).values({
          shopId: input.shopId,
          customerId: cust.id,
          saleId: createdSale.id,
          transactionType: 'credit_given',
          amount: money(totalAmount),
          balanceAfter: money(nextBalance),
          description: `Credit sale ${invoiceNumber}`,
          transactionDate: saleDate,
          source: input.source ?? 'manual',
          isDemo: input.isDemo ?? false,
        });
      }
    }

    await tx.insert(notifications).values({
      shopId: input.shopId,
      type: 'sale',
      severity: 'success',
      title: `Sale recorded: ₹${totalAmount.toLocaleString('en-IN')}`,
      message: `Invoice ${invoiceNumber} (${input.paymentMethod.toUpperCase()}) saved${input.isDemo ? ' [DEMO]' : ''}.`,
      referenceType: 'sale',
      referenceId: String(createdSale.id),
    });

    for (const ls of lowStockTriggered) {
      await tx.insert(notifications).values({
        shopId: input.shopId,
        type: 'low_stock',
        severity: 'warning',
        title: `Low stock: ${ls.name}`,
        message: `Only ${ls.stock} ${ls.unit} remaining (minimum level: ${ls.min} ${ls.unit}).`,
        referenceType: 'product',
        referenceId: String(ls.id),
      });
    }

    await tx.insert(auditLogs).values({
      shopId: input.shopId,
      userId: input.userId ?? null,
      action: 'SALE_CREATED',
      entityType: 'sale',
      entityId: String(createdSale.id),
      summary: `Recorded ${input.paymentMethod} sale of ₹${totalAmount.toFixed(2)} (${invoiceNumber})`,
      metadata: { source: input.source ?? 'manual', itemCount: lineItems.length, isDemo: input.isDemo ?? false },
    });

    return createdSale;
  });
}

export async function recordExpenseTx(input: {
  shopId: number;
  userId?: number | null;
  title: string;
  category: string;
  amount: number;
  expenseDate?: string;
  paymentMethod?: string;
  notes?: string;
  source?: 'manual' | 'ai_assistant';
  isDemo?: boolean;
}) {
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    throw new Error('Expense amount must be greater than zero.');
  }
  const normalizedCategory = EXPENSE_CATEGORIES.includes(
    input.category as (typeof EXPENSE_CATEGORIES)[number],
  )
    ? input.category
    : 'Others';
  const expenseDate =
    input.expenseDate && /^\d{4}-\d{2}-\d{2}$/.test(input.expenseDate)
      ? input.expenseDate
      : todayISO();

  return db.transaction(async (tx) => {
    const [created] = await tx
      .insert(expenses)
      .values({
        shopId: input.shopId,
        title: input.title.trim() || `${normalizedCategory} expense`,
        category: normalizedCategory,
        amount: money(input.amount),
        expenseDate,
        paymentMethod: input.paymentMethod ?? 'cash',
        notes: input.notes?.trim() ?? '',
        source: input.source ?? 'manual',
        isDemo: input.isDemo ?? false,
        createdBy: input.userId ?? null,
      })
      .returning();

    await tx.insert(notifications).values({
      shopId: input.shopId,
      type: 'expense',
      severity: 'info',
      title: `Expense recorded: ₹${input.amount.toLocaleString('en-IN')}`,
      message: `${created.title} under ${normalizedCategory} on ${expenseDate}.`,
      referenceType: 'expense',
      referenceId: String(created.id),
    });

    await tx.insert(auditLogs).values({
      shopId: input.shopId,
      userId: input.userId ?? null,
      action: 'EXPENSE_CREATED',
      entityType: 'expense',
      entityId: String(created.id),
      summary: `Added ₹${input.amount.toFixed(2)} expense (${normalizedCategory}): ${created.title}`,
      metadata: { source: input.source ?? 'manual' },
    });

    return created;
  });
}

export async function recordCustomerCreditTx(input: {
  shopId: number;
  userId?: number | null;
  customerId: number;
  amount: number;
  description?: string;
  transactionDate?: string;
  source?: string;
  isDemo?: boolean;
}) {
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    throw new Error('Credit amount must be greater than zero.');
  }
  const txDate =
    input.transactionDate && /^\d{4}-\d{2}-\d{2}$/.test(input.transactionDate)
      ? input.transactionDate
      : todayISO();

  return db.transaction(async (tx) => {
    const [cust] = await tx
      .select()
      .from(customers)
      .where(and(eq(customers.id, input.customerId), eq(customers.shopId, input.shopId)))
      .limit(1);
    if (!cust) throw new Error('Customer not found.');

    const nextBalance = toNum(cust.currentBalance) + input.amount;
    const [updatedCustomer] = await tx
      .update(customers)
      .set({ currentBalance: money(nextBalance), updatedAt: new Date() })
      .where(eq(customers.id, cust.id))
      .returning();

    const [entry] = await tx
      .insert(creditTransactions)
      .values({
        shopId: input.shopId,
        customerId: cust.id,
        transactionType: 'credit_given',
        amount: money(input.amount),
        balanceAfter: money(nextBalance),
        description: input.description?.trim() || 'Credit given',
        transactionDate: txDate,
        source: input.source ?? 'manual',
        isDemo: input.isDemo ?? false,
      })
      .returning();

    await tx.insert(notifications).values({
      shopId: input.shopId,
      type: 'credit',
      severity: 'info',
      title: `Credit given to ${cust.name}`,
      message: `₹${input.amount.toLocaleString('en-IN')} added. Balance is now ₹${nextBalance.toLocaleString('en-IN')}.`,
      referenceType: 'customer',
      referenceId: String(cust.id),
    });

    await tx.insert(auditLogs).values({
      shopId: input.shopId,
      userId: input.userId ?? null,
      action: 'CREDIT_GIVEN',
      entityType: 'customer',
      entityId: String(cust.id),
      summary: `Gave ₹${input.amount.toFixed(2)} credit to ${cust.name}. New balance ₹${nextBalance.toFixed(2)}`,
    });

    return { customer: updatedCustomer, transaction: entry };
  });
}

export async function recordCustomerRepaymentTx(input: {
  shopId: number;
  userId?: number | null;
  customerId: number;
  amount: number;
  paymentMethod?: string;
  repaymentDate?: string;
  referenceNo?: string;
  notes?: string;
  source?: string;
  isDemo?: boolean;
}) {
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    throw new Error('Repayment amount must be greater than zero.');
  }
  const repDate =
    input.repaymentDate && /^\d{4}-\d{2}-\d{2}$/.test(input.repaymentDate)
      ? input.repaymentDate
      : todayISO();

  return db.transaction(async (tx) => {
    const [cust] = await tx
      .select()
      .from(customers)
      .where(and(eq(customers.id, input.customerId), eq(customers.shopId, input.shopId)))
      .limit(1);
    if (!cust) throw new Error('Customer not found.');

    const currentBalance = toNum(cust.currentBalance);
    if (input.amount > currentBalance && currentBalance > 0) {
      throw new Error(
        `Repayment (₹${input.amount}) exceeds ${cust.name}'s pending balance (₹${currentBalance.toFixed(2)}).`,
      );
    }

    const nextBalance = Math.max(0, currentBalance - input.amount);
    const [updatedCustomer] = await tx
      .update(customers)
      .set({ currentBalance: money(nextBalance), updatedAt: new Date() })
      .where(eq(customers.id, cust.id))
      .returning();

    const [creditTx] = await tx
      .insert(creditTransactions)
      .values({
        shopId: input.shopId,
        customerId: cust.id,
        transactionType: 'repayment',
        amount: money(input.amount),
        balanceAfter: money(nextBalance),
        description: input.notes?.trim() || `Repayment received (${input.paymentMethod ?? 'cash'})`,
        transactionDate: repDate,
        source: input.source ?? 'manual',
        isDemo: input.isDemo ?? false,
      })
      .returning();

    const [repayment] = await tx
      .insert(customerRepayments)
      .values({
        shopId: input.shopId,
        customerId: cust.id,
        creditTransactionId: creditTx.id,
        amount: money(input.amount),
        paymentMethod: input.paymentMethod ?? 'cash',
        repaymentDate: repDate,
        referenceNo: input.referenceNo?.trim() ?? '',
        notes: input.notes?.trim() ?? '',
        source: input.source ?? 'manual',
        isDemo: input.isDemo ?? false,
      })
      .returning();

    await tx.insert(notifications).values({
      shopId: input.shopId,
      type: 'credit',
      severity: 'success',
      title: `Repayment from ${cust.name}`,
      message: `Received ₹${input.amount.toLocaleString('en-IN')}. Remaining balance: ₹${nextBalance.toLocaleString('en-IN')}.`,
      referenceType: 'customer',
      referenceId: String(cust.id),
    });

    await tx.insert(auditLogs).values({
      shopId: input.shopId,
      userId: input.userId ?? null,
      action: 'REPAYMENT_RECORDED',
      entityType: 'customer',
      entityId: String(cust.id),
      summary: `Recorded ₹${input.amount.toFixed(2)} repayment from ${cust.name}. Balance ₹${nextBalance.toFixed(2)}`,
    });

    return { customer: updatedCustomer, repayment, transaction: creditTx };
  });
}

export async function adjustProductStockTx(input: {
  shopId: number;
  userId?: number | null;
  productId: number;
  movementType: 'purchase' | 'adjustment' | 'return';
  quantityChange: number;
  unitCost?: number;
  notes?: string;
}) {
  if (!Number.isFinite(input.quantityChange) || input.quantityChange === 0) {
    throw new Error('Stock adjustment quantity cannot be zero.');
  }

  return db.transaction(async (tx) => {
    const [prod] = await tx
      .select()
      .from(products)
      .where(and(eq(products.id, input.productId), eq(products.shopId, input.shopId)))
      .limit(1);
    if (!prod) throw new Error('Product not found.');

    const before = toNum(prod.stockQuantity);
    const after = Math.max(0, before + input.quantityChange);
    const actualDelta = after - before;

    const [updated] = await tx
      .update(products)
      .set({
        stockQuantity: money(after),
        purchasePrice:
          input.unitCost && input.unitCost > 0 ? money(input.unitCost) : prod.purchasePrice,
        updatedAt: new Date(),
      })
      .where(eq(products.id, prod.id))
      .returning();

    const [movement] = await tx
      .insert(inventoryMovements)
      .values({
        shopId: input.shopId,
        productId: prod.id,
        movementType: input.movementType,
        quantityChange: money(actualDelta),
        quantityBefore: money(before),
        quantityAfter: money(after),
        unitCost: input.unitCost ? money(input.unitCost) : prod.purchasePrice,
        referenceType: input.movementType,
        notes: input.notes?.trim() || `Manual ${input.movementType}`,
      })
      .returning();

    if (after <= toNum(prod.minStockLevel)) {
      await tx.insert(notifications).values({
        shopId: input.shopId,
        type: 'low_stock',
        severity: 'warning',
        title: `Low stock: ${prod.name}`,
        message: `Available stock is ${after} ${prod.unit} (minimum: ${toNum(prod.minStockLevel)} ${prod.unit}).`,
        referenceType: 'product',
        referenceId: String(prod.id),
      });
    }

    await tx.insert(auditLogs).values({
      shopId: input.shopId,
      userId: input.userId ?? null,
      action: 'STOCK_UPDATED',
      entityType: 'product',
      entityId: String(prod.id),
      summary: `${prod.name} stock updated from ${before} to ${after} ${prod.unit} (${input.movementType})`,
    });

    return { product: updated, movement };
  });
}

export async function recordSupplierTransactionTx(input: {
  shopId: number;
  userId?: number | null;
  supplierId: number;
  entryType: 'purchase' | 'payment';
  amount: number;
  paymentMethod?: string;
  paymentDate?: string;
  referenceNo?: string;
  notes?: string;
  isDemo?: boolean;
}) {
  if (!Number.isFinite(input.amount) || input.amount <= 0) {
    throw new Error('Amount must be greater than zero.');
  }
  const pDate =
    input.paymentDate && /^\d{4}-\d{2}-\d{2}$/.test(input.paymentDate)
      ? input.paymentDate
      : todayISO();

  return db.transaction(async (tx) => {
    const [sup] = await tx
      .select()
      .from(suppliers)
      .where(and(eq(suppliers.id, input.supplierId), eq(suppliers.shopId, input.shopId)))
      .limit(1);
    if (!sup) throw new Error('Supplier not found.');

    const prevPurchased = toNum(sup.totalPurchased);
    const prevPaid = toNum(sup.totalPaid);
    const nextPurchased =
      input.entryType === 'purchase' ? prevPurchased + input.amount : prevPurchased;
    const nextPaid = input.entryType === 'payment' ? prevPaid + input.amount : prevPaid;
    const nextPending = Math.max(0, nextPurchased - nextPaid);

    const [updatedSupplier] = await tx
      .update(suppliers)
      .set({
        totalPurchased: money(nextPurchased),
        totalPaid: money(nextPaid),
        pendingBalance: money(nextPending),
        updatedAt: new Date(),
      })
      .where(eq(suppliers.id, sup.id))
      .returning();

    const [entry] = await tx
      .insert(supplierPayments)
      .values({
        shopId: input.shopId,
        supplierId: sup.id,
        entryType: input.entryType,
        amount: money(input.amount),
        paymentMethod: input.paymentMethod ?? (input.entryType === 'purchase' ? 'credit' : 'upi'),
        paymentDate: pDate,
        referenceNo: input.referenceNo?.trim() ?? '',
        notes: input.notes?.trim() ?? '',
        balanceAfter: money(nextPending),
        isDemo: input.isDemo ?? false,
      })
      .returning();

    await tx.insert(notifications).values({
      shopId: input.shopId,
      type: 'payment',
      severity: input.entryType === 'payment' ? 'success' : 'info',
      title:
        input.entryType === 'payment'
          ? `Supplier payment: ₹${input.amount.toLocaleString('en-IN')}`
          : `Supplier bill: ₹${input.amount.toLocaleString('en-IN')}`,
      message: `${sup.name} pending balance is now ₹${nextPending.toLocaleString('en-IN')}.`,
      referenceType: 'supplier',
      referenceId: String(sup.id),
    });

    await tx.insert(auditLogs).values({
      shopId: input.shopId,
      userId: input.userId ?? null,
      action: input.entryType === 'payment' ? 'SUPPLIER_PAYMENT' : 'SUPPLIER_PURCHASE',
      entityType: 'supplier',
      entityId: String(sup.id),
      summary: `${input.entryType === 'payment' ? 'Paid' : 'Recorded bill of'} ₹${input.amount.toFixed(2)} for ${sup.name}`,
    });

    return { supplier: updatedSupplier, transaction: entry };
  });
}

export async function processPaymentNotificationTx(input: {
  shopId: number;
  userId?: number | null;
  eventId: string;
  externalTxnId: string;
  orderId?: string;
  payerName?: string;
  payerVpa?: string;
  amount: number;
  status: 'success' | 'pending' | 'failed';
  provider: string;
  mode: 'live' | 'demo';
  signatureValid: boolean;
  payloadSummary: string;
}) {
  return db.transaction(async (tx) => {
    const existingEvent = await tx
      .select()
      .from(paymentWebhookEvents)
      .where(eq(paymentWebhookEvents.eventId, input.eventId))
      .limit(1);

    if (existingEvent.length > 0) {
      return { outcome: 'duplicate' as const, message: 'Payment event already processed.' };
    }

    const existingTxn = await tx
      .select()
      .from(upiPayments)
      .where(
        and(
          eq(upiPayments.shopId, input.shopId),
          eq(upiPayments.externalTxnId, input.externalTxnId),
        ),
      )
      .limit(1);

    if (existingTxn.length > 0) {
      await tx.insert(paymentWebhookEvents).values({
        shopId: input.shopId,
        eventId: input.eventId,
        provider: input.provider,
        signatureValid: input.signatureValid,
        status: 'duplicate',
        mode: input.mode,
        payloadSummary: input.payloadSummary,
        errorMessage: 'Duplicate transaction ID ignored.',
      });
      return { outcome: 'duplicate' as const, message: 'Duplicate transaction ID ignored.' };
    }

    if (!input.signatureValid && input.mode === 'live') {
      await tx.insert(paymentWebhookEvents).values({
        shopId: input.shopId,
        eventId: input.eventId,
        provider: input.provider,
        signatureValid: false,
        status: 'rejected',
        mode: 'live',
        payloadSummary: input.payloadSummary,
        errorMessage: 'Invalid webhook signature.',
      });
      return { outcome: 'rejected' as const, message: 'Webhook signature verification failed.' };
    }

    let createdSaleId: number | null = null;
    if (input.status === 'success' && input.amount > 0) {
      const invoiceNumber = nextInvoiceNumber(input.shopId);
      const [sale] = await tx
        .insert(sales)
        .values({
          shopId: input.shopId,
          invoiceNumber,
          saleDate: todayISO(),
          subtotal: money(input.amount),
          discount: '0.00',
          totalAmount: money(input.amount),
          paymentMethod: 'upi',
          paymentStatus: 'paid',
          source: 'payment_sync',
          notes: `${input.mode === 'demo' ? '[DEMO] ' : ''}UPI from ${input.payerName || 'Customer'} (${input.externalTxnId})`,
          isDemo: input.mode === 'demo',
          createdBy: input.userId ?? null,
        })
        .returning();
      createdSaleId = sale.id;

      await tx.insert(saleItems).values({
        shopId: input.shopId,
        saleId: sale.id,
        productId: null,
        productName: `${input.mode === 'demo' ? '[DEMO] ' : ''}UPI Collection — ${input.payerName || 'Customer'}`,
        quantity: '1.00',
        unitPrice: money(input.amount),
        purchasePrice: money(input.amount * 0.78),
        lineTotal: money(input.amount),
      });
    }

    const [upiRecord] = await tx
      .insert(upiPayments)
      .values({
        shopId: input.shopId,
        saleId: createdSaleId,
        externalTxnId: input.externalTxnId,
        orderId: input.orderId ?? '',
        payerName: input.payerName ?? 'Walk-in Customer',
        payerVpa: input.payerVpa ?? '',
        amount: money(input.amount),
        status: input.status,
        provider: input.provider,
        mode: input.mode,
        rawSummary: input.payloadSummary,
      })
      .returning();

    await tx.insert(paymentWebhookEvents).values({
      shopId: input.shopId,
      eventId: input.eventId,
      provider: input.provider,
      signatureValid: input.signatureValid,
      status: input.status === 'success' ? 'processed' : 'ignored',
      mode: input.mode,
      payloadSummary: input.payloadSummary,
      errorMessage:
        input.status === 'success' ? '' : `Payment status is ${input.status}; not recorded as a sale.`,
    });

    await tx.insert(notifications).values({
      shopId: input.shopId,
      type: 'payment',
      severity: input.status === 'success' ? 'success' : input.status === 'failed' ? 'alert' : 'warning',
      title:
        input.status === 'success'
          ? `${input.mode === 'demo' ? 'DEMO ' : ''}UPI received: ₹${input.amount.toLocaleString('en-IN')}`
          : `${input.mode === 'demo' ? 'DEMO ' : ''}UPI ${input.status}: ₹${input.amount.toLocaleString('en-IN')}`,
      message: `${input.payerName || 'Customer'} · Txn ${input.externalTxnId}${input.status === 'success' ? ' (added to sales)' : ' (not added to sales)'}`,
      referenceType: 'upi_payment',
      referenceId: String(upiRecord.id),
    });

    await tx.insert(auditLogs).values({
      shopId: input.shopId,
      userId: input.userId ?? null,
      action: input.mode === 'demo' ? 'DEMO_PAYMENT_SYNC' : 'LIVE_PAYMENT_WEBHOOK',
      entityType: 'upi_payment',
      entityId: String(upiRecord.id),
      summary: `${input.mode.toUpperCase()} UPI ${input.status} ₹${input.amount.toFixed(2)} (${input.externalTxnId})`,
    });

    return { outcome: input.status === 'success' ? ('processed' as const) : ('ignored' as const), payment: upiRecord, saleId: createdSaleId };
  });
}

export async function getDashboardSummary(shopId: number) {
  const today = todayISO();
  const weekStart = daysAgoISO(6);
  const monthStart = today.slice(0, 7) + '-01';

  const [
    todaySalesRows,
    weekSalesRows,
    monthSalesRows,
    todayExpensesRows,
    weekExpensesRows,
    monthExpensesRows,
    allProducts,
    allCustomers,
    allSuppliers,
    recentSales,
    recentExpenses,
    recentRepayments,
    unreadNotifs,
  ] = await Promise.all([
    db
      .select({ total: sql<string>`COALESCE(SUM(${sales.totalAmount}), 0)`, count: sql<string>`COUNT(*)` })
      .from(sales)
      .where(and(eq(sales.shopId, shopId), eq(sales.saleDate, today))),
    db
      .select({ saleDate: sales.saleDate, total: sql<string>`COALESCE(SUM(${sales.totalAmount}), 0)` })
      .from(sales)
      .where(and(eq(sales.shopId, shopId), gte(sales.saleDate, weekStart), lte(sales.saleDate, today)))
      .groupBy(sales.saleDate),
    db
      .select({ total: sql<string>`COALESCE(SUM(${sales.totalAmount}), 0)`, count: sql<string>`COUNT(*)` })
      .from(sales)
      .where(and(eq(sales.shopId, shopId), gte(sales.saleDate, monthStart))),
    db
      .select({ total: sql<string>`COALESCE(SUM(${expenses.amount}), 0)`, count: sql<string>`COUNT(*)` })
      .from(expenses)
      .where(and(eq(expenses.shopId, shopId), eq(expenses.expenseDate, today))),
    db
      .select({ expenseDate: expenses.expenseDate, total: sql<string>`COALESCE(SUM(${expenses.amount}), 0)` })
      .from(expenses)
      .where(
        and(eq(expenses.shopId, shopId), gte(expenses.expenseDate, weekStart), lte(expenses.expenseDate, today)),
      )
      .groupBy(expenses.expenseDate),
    db
      .select({ total: sql<string>`COALESCE(SUM(${expenses.amount}), 0)` })
      .from(expenses)
      .where(and(eq(expenses.shopId, shopId), gte(expenses.expenseDate, monthStart))),
    db.select().from(products).where(eq(products.shopId, shopId)),
    db.select().from(customers).where(eq(customers.shopId, shopId)),
    db.select().from(suppliers).where(eq(suppliers.shopId, shopId)),
    db
      .select()
      .from(sales)
      .where(eq(sales.shopId, shopId))
      .orderBy(desc(sales.createdAt))
      .limit(8),
    db
      .select()
      .from(expenses)
      .where(eq(expenses.shopId, shopId))
      .orderBy(desc(expenses.createdAt))
      .limit(6),
    db
      .select()
      .from(customerRepayments)
      .where(eq(customerRepayments.shopId, shopId))
      .orderBy(desc(customerRepayments.createdAt))
      .limit(5),
    db
      .select({ count: sql<string>`COUNT(*)` })
      .from(notifications)
      .where(and(eq(notifications.shopId, shopId), eq(notifications.isRead, false))),
  ]);

  const lowStockItems = allProducts
    .filter((p) => toNum(p.stockQuantity) <= toNum(p.minStockLevel))
    .map((p) => ({
      id: p.id,
      name: p.name,
      category: p.category,
      stockQuantity: toNum(p.stockQuantity),
      minStockLevel: toNum(p.minStockLevel),
      unit: p.unit,
      sellingPrice: toNum(p.sellingPrice),
    }));

  const inventoryValue = allProducts.reduce(
    (sum, p) => sum + toNum(p.stockQuantity) * toNum(p.purchasePrice),
    0,
  );
  const totalCustomerCredit = allCustomers.reduce((sum, c) => sum + toNum(c.currentBalance), 0);
  const customersWithBalance = allCustomers.filter((c) => toNum(c.currentBalance) > 0).length;
  const totalSupplierPending = allSuppliers.reduce((sum, s) => sum + toNum(s.pendingBalance), 0);

  const salesByDate = new Map(weekSalesRows.map((r) => [r.saleDate, toNum(r.total)]));
  const expensesByDate = new Map(weekExpensesRows.map((r) => [r.expenseDate, toNum(r.total)]));
  const dailyTrend: Array<{ date: string; label: string; sales: number; expenses: number }> = [];
  for (let i = 6; i >= 0; i--) {
    const d = daysAgoISO(i);
    const dt = new Date(`${d}T00:00:00Z`);
    const label = dt.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', timeZone: 'UTC' });
    dailyTrend.push({
      date: d,
      label,
      sales: salesByDate.get(d) ?? 0,
      expenses: expensesByDate.get(d) ?? 0,
    });
  }

  const customerNameMap = new Map(allCustomers.map((c) => [c.id, c.name]));

  const recentActivity = [
    ...recentSales.map((s) => ({
      id: `sale-${s.id}`,
      kind: 'sale' as const,
      title: s.notes && s.source === 'payment_sync' ? s.notes : `Sale ${s.invoiceNumber}`,
      subtitle: `${s.paymentMethod.toUpperCase()}${s.customerId ? ` · ${customerNameMap.get(s.customerId) ?? 'Customer'}` : ''}`,
      amount: toNum(s.totalAmount),
      date: s.saleDate,
      isDemo: s.isDemo,
      createdAt: s.createdAt.toISOString(),
    })),
    ...recentExpenses.map((e) => ({
      id: `exp-${e.id}`,
      kind: 'expense' as const,
      title: e.title,
      subtitle: e.category,
      amount: toNum(e.amount),
      date: e.expenseDate,
      isDemo: e.isDemo,
      createdAt: e.createdAt.toISOString(),
    })),
    ...recentRepayments.map((r) => ({
      id: `rep-${r.id}`,
      kind: 'repayment' as const,
      title: `Repayment · ${customerNameMap.get(r.customerId) ?? 'Customer'}`,
      subtitle: r.paymentMethod.toUpperCase(),
      amount: toNum(r.amount),
      date: r.repaymentDate,
      isDemo: r.isDemo,
      createdAt: r.createdAt.toISOString(),
    })),
  ]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 10);

  return {
    today,
    kpis: {
      todaySales: toNum(todaySalesRows[0]?.total),
      todaySalesCount: Number(todaySalesRows[0]?.count ?? 0),
      todayExpenses: toNum(todayExpensesRows[0]?.total),
      todayExpensesCount: Number(todayExpensesRows[0]?.count ?? 0),
      monthSales: toNum(monthSalesRows[0]?.total),
      monthExpenses: toNum(monthExpensesRows[0]?.total),
      totalProducts: allProducts.length,
      inventoryValue: Math.round(inventoryValue * 100) / 100,
      lowStockCount: lowStockItems.length,
      pendingCustomerCredit: Math.round(totalCustomerCredit * 100) / 100,
      customersWithBalance,
      pendingSupplierBalance: Math.round(totalSupplierPending * 100) / 100,
      supplierCount: allSuppliers.length,
      unreadNotifications: Number(unreadNotifs[0]?.count ?? 0),
    },
    dailyTrend,
    lowStockItems: lowStockItems.slice(0, 6),
    recentActivity,
    topCreditCustomers: allCustomers
      .filter((c) => toNum(c.currentBalance) > 0)
      .sort((a, b) => toNum(b.currentBalance) - toNum(a.currentBalance))
      .slice(0, 5)
      .map((c) => ({
        id: c.id,
        name: c.name,
        phone: c.phone,
        currentBalance: toNum(c.currentBalance),
      })),
  };
}

export async function getBusinessReports(shopId: number, rangeDays = 30) {
  const today = todayISO();
  const weekStart = daysAgoISO(6);
  const monthStart = today.slice(0, 7) + '-01';
  const rangeStart = daysAgoISO(Math.max(1, Math.min(365, rangeDays)) - 1);

  const [allSales, allItems, allExpenses, allProducts, allCustomers, allSuppliers] =
    await Promise.all([
      db
        .select()
        .from(sales)
        .where(and(eq(sales.shopId, shopId), gte(sales.saleDate, rangeStart)))
        .orderBy(desc(sales.saleDate)),
      db.select().from(saleItems).where(eq(saleItems.shopId, shopId)),
      db
        .select()
        .from(expenses)
        .where(and(eq(expenses.shopId, shopId), gte(expenses.expenseDate, rangeStart)))
        .orderBy(desc(expenses.expenseDate)),
      db.select().from(products).where(eq(products.shopId, shopId)),
      db.select().from(customers).where(eq(customers.shopId, shopId)),
      db.select().from(suppliers).where(eq(suppliers.shopId, shopId)),
    ]);

  const saleIdsInRange = new Set(allSales.map((s) => s.id));
  const itemsInRange = allItems.filter((i) => saleIdsInRange.has(i.saleId));

  const dailySalesTotal = allSales
    .filter((s) => s.saleDate === today)
    .reduce((sum, s) => sum + toNum(s.totalAmount), 0);
  const weeklySalesTotal = allSales
    .filter((s) => s.saleDate >= weekStart)
    .reduce((sum, s) => sum + toNum(s.totalAmount), 0);
  const monthlySalesTotal = allSales
    .filter((s) => s.saleDate >= monthStart)
    .reduce((sum, s) => sum + toNum(s.totalAmount), 0);
  const rangeSalesTotal = allSales.reduce((sum, s) => sum + toNum(s.totalAmount), 0);

  const totalCostOfGoods = itemsInRange.reduce(
    (sum, i) => sum + toNum(i.purchasePrice) * toNum(i.quantity),
    0,
  );
  const rangeExpensesTotal = allExpenses.reduce((sum, e) => sum + toNum(e.amount), 0);
  const grossProfit = rangeSalesTotal - totalCostOfGoods;
  const netProfit = grossProfit - rangeExpensesTotal;

  const byMethodMap = new Map<string, number>();
  for (const s of allSales) {
    byMethodMap.set(s.paymentMethod, (byMethodMap.get(s.paymentMethod) ?? 0) + toNum(s.totalAmount));
  }
  const salesByPaymentMethod = Array.from(byMethodMap.entries()).map(([method, total]) => ({
    method: method.toUpperCase(),
    total: Math.round(total * 100) / 100,
  }));

  const byCategoryMap = new Map<string, number>();
  for (const e of allExpenses) {
    byCategoryMap.set(e.category, (byCategoryMap.get(e.category) ?? 0) + toNum(e.amount));
  }
  const expensesByCategory = Array.from(byCategoryMap.entries())
    .map(([category, total]) => ({ category, total: Math.round(total * 100) / 100 }))
    .sort((a, b) => b.total - a.total);

  const dateMap = new Map<string, { sales: number; expenses: number }>();
  for (const s of allSales) {
    const prev = dateMap.get(s.saleDate) ?? { sales: 0, expenses: 0 };
    prev.sales += toNum(s.totalAmount);
    dateMap.set(s.saleDate, prev);
  }
  for (const e of allExpenses) {
    const prev = dateMap.get(e.expenseDate) ?? { sales: 0, expenses: 0 };
    prev.expenses += toNum(e.amount);
    dateMap.set(e.expenseDate, prev);
  }
  const dailyBreakdown = Array.from(dateMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, vals]) => ({
      date,
      sales: Math.round(vals.sales * 100) / 100,
      expenses: Math.round(vals.expenses * 100) / 100,
      net: Math.round((vals.sales - vals.expenses) * 100) / 100,
    }));

  return {
    rangeDays,
    salesSummary: {
      daily: Math.round(dailySalesTotal * 100) / 100,
      weekly: Math.round(weeklySalesTotal * 100) / 100,
      monthly: Math.round(monthlySalesTotal * 100) / 100,
      rangeTotal: Math.round(rangeSalesTotal * 100) / 100,
      transactionCount: allSales.length,
    },
    profitSummary: {
      revenue: Math.round(rangeSalesTotal * 100) / 100,
      estimatedCogs: Math.round(totalCostOfGoods * 100) / 100,
      grossProfit: Math.round(grossProfit * 100) / 100,
      expenses: Math.round(rangeExpensesTotal * 100) / 100,
      netProfit: Math.round(netProfit * 100) / 100,
    },
    salesByPaymentMethod,
    expensesByCategory,
    dailyBreakdown,
    creditReport: {
      totalOutstanding: Math.round(
        allCustomers.reduce((sum, c) => sum + toNum(c.currentBalance), 0) * 100,
      ) / 100,
      customers: allCustomers
        .map((c) => ({
          id: c.id,
          name: c.name,
          phone: c.phone,
          currentBalance: toNum(c.currentBalance),
          creditLimit: toNum(c.creditLimit),
        }))
        .sort((a, b) => b.currentBalance - a.currentBalance),
    },
    inventoryReport: {
      totalSkus: allProducts.length,
      totalPurchaseValue: Math.round(
        allProducts.reduce((sum, p) => sum + toNum(p.stockQuantity) * toNum(p.purchasePrice), 0) * 100,
      ) / 100,
      totalRetailValue: Math.round(
        allProducts.reduce((sum, p) => sum + toNum(p.stockQuantity) * toNum(p.sellingPrice), 0) * 100,
      ) / 100,
      lowStockCount: allProducts.filter((p) => toNum(p.stockQuantity) <= toNum(p.minStockLevel)).length,
      products: allProducts.map((p) => ({
        id: p.id,
        name: p.name,
        category: p.category,
        stockQuantity: toNum(p.stockQuantity),
        minStockLevel: toNum(p.minStockLevel),
        unit: p.unit,
        purchasePrice: toNum(p.purchasePrice),
        sellingPrice: toNum(p.sellingPrice),
        stockValue: Math.round(toNum(p.stockQuantity) * toNum(p.purchasePrice) * 100) / 100,
        isLowStock: toNum(p.stockQuantity) <= toNum(p.minStockLevel),
      })),
    },
    supplierReport: {
      totalPurchased: Math.round(
        allSuppliers.reduce((sum, s) => sum + toNum(s.totalPurchased), 0) * 100,
      ) / 100,
      totalPaid: Math.round(allSuppliers.reduce((sum, s) => sum + toNum(s.totalPaid), 0) * 100) / 100,
      totalPending: Math.round(
        allSuppliers.reduce((sum, s) => sum + toNum(s.pendingBalance), 0) * 100,
      ) / 100,
      suppliers: allSuppliers.map((s) => ({
        id: s.id,
        name: s.name,
        category: s.category,
        phone: s.phone,
        totalPurchased: toNum(s.totalPurchased),
        totalPaid: toNum(s.totalPaid),
        pendingBalance: toNum(s.pendingBalance),
      })),
    },
  };
}
