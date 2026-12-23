import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  assistantMessages,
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
  shops,
  supplierPayments,
  suppliers,
  upiPayments,
  users,
} from '../db/schema.ts';
import { daysAgoISO, hashPassword, money, todayISO } from '../lib/security.ts';

export const DEMO_EMAIL = 'demo@dukaandost.in';
export const DEMO_PASSWORD = process.env['DEMO_ACCOUNT_PASSWORD']?.trim() || 'Dukaan@2026';

export async function seedShopDemoData(shopId: number, ownerUserId: number | null) {
  const existingProducts = await db
    .select({ id: products.id })
    .from(products)
    .where(eq(products.shopId, shopId))
    .limit(1);

  if (existingProducts.length > 0) {
    return { seeded: false, message: 'Shop already contains data.' };
  }

  const today = todayISO();
  const d1 = daysAgoISO(1);
  const d2 = daysAgoISO(2);
  const d3 = daysAgoISO(3);
  const d4 = daysAgoISO(4);
  const d5 = daysAgoISO(5);

  const insertedProducts = await db
    .insert(products)
    .values([
      {
        shopId,
        name: 'Sona Masoori Rice (5 kg)',
        sku: 'GR-RICE-5',
        category: 'Grains & Staples',
        unit: 'bag',
        purchasePrice: '275.00',
        sellingPrice: '315.00',
        stockQuantity: '18.00',
        minStockLevel: '6.00',
        isDemo: true,
      },
      {
        shopId,
        name: 'Aashirvaad Atta (5 kg)',
        sku: 'GR-ATTA-5',
        category: 'Grains & Staples',
        unit: 'bag',
        purchasePrice: '232.00',
        sellingPrice: '268.00',
        stockQuantity: '4.00',
        minStockLevel: '6.00',
        isDemo: true,
      },
      {
        shopId,
        name: 'Toor Dal (1 kg)',
        sku: 'PL-TOOR-1',
        category: 'Pulses & Dals',
        unit: 'kg',
        purchasePrice: '138.00',
        sellingPrice: '165.00',
        stockQuantity: '3.00',
        minStockLevel: '8.00',
        isDemo: true,
      },
      {
        shopId,
        name: 'Sunflower Cooking Oil (1 L)',
        sku: 'OL-SUN-1L',
        category: 'Cooking Oil',
        unit: 'pouch',
        purchasePrice: '118.00',
        sellingPrice: '135.00',
        stockQuantity: '24.00',
        minStockLevel: '10.00',
        isDemo: true,
      },
      {
        shopId,
        name: 'Nandini GoodLife Milk (500 ml)',
        sku: 'DR-MLK-500',
        category: 'Dairy',
        unit: 'pack',
        purchasePrice: '27.00',
        sellingPrice: '32.00',
        stockQuantity: '32.00',
        minStockLevel: '12.00',
        isDemo: true,
      },
      {
        shopId,
        name: 'Tata Tea Gold (250 g)',
        sku: 'BV-TEA-250',
        category: 'Beverages',
        unit: 'pack',
        purchasePrice: '142.00',
        sellingPrice: '168.00',
        stockQuantity: '11.00',
        minStockLevel: '5.00',
        isDemo: true,
      },
      {
        shopId,
        name: 'Refined Sugar (1 kg)',
        sku: 'GR-SUG-1',
        category: 'Grains & Staples',
        unit: 'kg',
        purchasePrice: '42.00',
        sellingPrice: '48.00',
        stockQuantity: '5.00',
        minStockLevel: '10.00',
        isDemo: true,
      },
      {
        shopId,
        name: 'Parle-G Biscuits (Family)',
        sku: 'SN-PRG-F',
        category: 'Snacks',
        unit: 'pack',
        purchasePrice: '34.00',
        sellingPrice: '40.00',
        stockQuantity: '26.00',
        minStockLevel: '8.00',
        isDemo: true,
      },
    ])
    .returning();

  const pMap = new Map(insertedProducts.map((p) => [p.sku, p]));

  await db.insert(inventoryMovements).values(
    insertedProducts.map((p) => ({
      shopId,
      productId: p.id,
      movementType: 'purchase',
      quantityChange: p.stockQuantity,
      quantityBefore: '0.00',
      quantityAfter: p.stockQuantity,
      unitCost: p.purchasePrice,
      referenceType: 'opening_stock',
      notes: 'DEMO opening inventory',
      isDemo: true,
    })),
  );

  const insertedCustomers = await db
    .insert(customers)
    .values([
      {
        shopId,
        name: 'Ravi Kumar',
        phone: '9845012345',
        address: 'Mallathahalli 2nd Stage',
        creditLimit: '5000.00',
        currentBalance: '1250.00',
        isDemo: true,
      },
      {
        shopId,
        name: 'Lakshmi Devi',
        phone: '9900223344',
        address: 'Nagarbhavi Main Road',
        creditLimit: '4000.00',
        currentBalance: '840.00',
        isDemo: true,
      },
      {
        shopId,
        name: 'Suresh Gowda',
        phone: '9740112233',
        address: 'Annapoorneshwari Nagar',
        creditLimit: '6000.00',
        currentBalance: '2100.00',
        isDemo: true,
      },
      {
        shopId,
        name: 'Meena Sharma',
        phone: '9880556677',
        address: 'Kengeri Satellite Town',
        creditLimit: '3000.00',
        currentBalance: '0.00',
        isDemo: true,
      },
    ])
    .returning();

  const [ravi, lakshmi, suresh] = insertedCustomers;

  // Credit ledger history matching balances
  await db.insert(creditTransactions).values([
    {
      shopId,
      customerId: ravi.id,
      transactionType: 'credit_given',
      amount: '1750.00',
      balanceAfter: '1750.00',
      description: 'Monthly ration & groceries (DEMO)',
      transactionDate: d5,
      source: 'manual',
      isDemo: true,
    },
    {
      shopId,
      customerId: ravi.id,
      transactionType: 'repayment',
      amount: '500.00',
      balanceAfter: '1250.00',
      description: 'Partial cash repayment (DEMO)',
      transactionDate: d2,
      source: 'manual',
      isDemo: true,
    },
    {
      shopId,
      customerId: lakshmi.id,
      transactionType: 'credit_given',
      amount: '840.00',
      balanceAfter: '840.00',
      description: 'Oil, dal and sugar (DEMO)',
      transactionDate: d3,
      source: 'manual',
      isDemo: true,
    },
    {
      shopId,
      customerId: suresh.id,
      transactionType: 'credit_given',
      amount: '2100.00',
      balanceAfter: '2100.00',
      description: 'Bulk rice & staples (DEMO)',
      transactionDate: d1,
      source: 'manual',
      isDemo: true,
    },
  ]);

  await db.insert(customerRepayments).values({
    shopId,
    customerId: ravi.id,
    amount: '500.00',
    paymentMethod: 'cash',
    repaymentDate: d2,
    notes: 'Partial cash repayment (DEMO)',
    source: 'manual',
    isDemo: true,
  });

  // Suppliers
  const insertedSuppliers = await db
    .insert(suppliers)
    .values([
      {
        shopId,
        name: 'Karnataka Grain Traders',
        contactPerson: 'Manjunath Hegde',
        phone: '9845110099',
        email: 'orders@kgtraders.example',
        address: 'APMC Yard, Yeshwanthpur',
        category: 'Grains & Pulses',
        totalPurchased: '48500.00',
        totalPaid: '36000.00',
        pendingBalance: '12500.00',
        isDemo: true,
      },
      {
        shopId,
        name: 'Sri Balaji FMCG Distributors',
        contactPerson: 'Prakash Rao',
        phone: '9980445566',
        email: 'dispatch@balajifmcg.example',
        address: 'Peenya Industrial Area',
        category: 'Packaged Goods & Oil',
        totalPurchased: '31200.00',
        totalPaid: '25000.00',
        pendingBalance: '6200.00',
        isDemo: true,
      },
    ])
    .returning();

  const [kgTraders, balaji] = insertedSuppliers;
  await db.insert(supplierPayments).values([
    {
      shopId,
      supplierId: kgTraders.id,
      entryType: 'purchase',
      amount: '48500.00',
      paymentMethod: 'credit',
      paymentDate: d5,
      referenceNo: 'INV-KGT-402',
      notes: 'Rice, atta and dal lot (DEMO)',
      balanceAfter: '48500.00',
      isDemo: true,
    },
    {
      shopId,
      supplierId: kgTraders.id,
      entryType: 'payment',
      amount: '36000.00',
      paymentMethod: 'bank_transfer',
      paymentDate: d3,
      referenceNo: 'UTR-DEMO-9012',
      notes: 'NEFT part payment (DEMO)',
      balanceAfter: '12500.00',
      isDemo: true,
    },
    {
      shopId,
      supplierId: balaji.id,
      entryType: 'purchase',
      amount: '31200.00',
      paymentMethod: 'credit',
      paymentDate: d4,
      referenceNo: 'INV-BLJ-118',
      notes: 'Sunflower oil & tea stock (DEMO)',
      balanceAfter: '31200.00',
      isDemo: true,
    },
    {
      shopId,
      supplierId: balaji.id,
      entryType: 'payment',
      amount: '25000.00',
      paymentMethod: 'upi',
      paymentDate: d1,
      referenceNo: 'UPI-DEMO-7741',
      notes: 'Distributor payment (DEMO)',
      balanceAfter: '6200.00',
      isDemo: true,
    },
  ]);

  // Seed realistic sales over the past 6 days
  const sampleSales = [
    { date: d5, method: 'cash', amount: 1850, customerId: null, note: 'Morning counter sales (DEMO)', source: 'manual', items: [{ sku: 'GR-RICE-5', qty: 4 }, { sku: 'OL-SUN-1L', qty: 4 }] },
    { date: d4, method: 'upi', amount: 2340, customerId: null, note: 'UPI walk-in billing (DEMO)', source: 'manual', items: [{ sku: 'GR-ATTA-5', qty: 4 }, { sku: 'BV-TEA-250', qty: 5 }, { sku: 'SN-PRG-F', qty: 10 }] },
    { date: d3, method: 'credit', amount: 840, customerId: lakshmi.id, note: 'Credit bill — Lakshmi Devi (DEMO)', source: 'manual', items: [{ sku: 'OL-SUN-1L', qty: 4 }, { sku: 'PL-TOOR-1', qty: 2 }] },
    { date: d2, method: 'cash', amount: 2960, customerId: null, note: 'Evening grocery sales (DEMO)', source: 'manual', items: [{ sku: 'GR-RICE-5', qty: 6 }, { sku: 'DR-MLK-500', qty: 15 }, { sku: 'GR-SUG-1', qty: 12 }] },
    { date: d1, method: 'credit', amount: 2100, customerId: suresh.id, note: 'Bulk ration — Suresh Gowda (DEMO)', source: 'manual', items: [{ sku: 'GR-RICE-5', qty: 5 }, { sku: 'PL-TOOR-1', qty: 3 }] },
    { date: today, method: 'upi', amount: 645, customerId: null, note: '[DEMO] UPI from Ananya S (DEMO-TXN-1001)', source: 'payment_sync', items: [{ sku: 'GR-RICE-5', qty: 1 }, { sku: 'PL-TOOR-1', qty: 2 }] },
    { date: today, method: 'cash', amount: 1420, customerId: null, note: 'Counter cash sales (DEMO)', source: 'manual', items: [{ sku: 'OL-SUN-1L', qty: 6 }, { sku: 'BV-TEA-250', qty: 2 }, { sku: 'GR-SUG-1', qty: 5 }] },
  ];

  let demoSaleIdForUpi: number | null = null;
  for (let idx = 0; idx < sampleSales.length; idx++) {
    const s = sampleSales[idx];
    const [sale] = await db
      .insert(sales)
      .values({
        shopId,
        customerId: s.customerId,
        invoiceNumber: `DD-${shopId}-DEMO-${100 + idx}`,
        saleDate: s.date,
        subtotal: money(s.amount),
        discount: '0.00',
        totalAmount: money(s.amount),
        paymentMethod: s.method,
        paymentStatus: s.method === 'credit' ? 'pending' : 'paid',
        source: s.source,
        notes: s.note,
        isDemo: true,
        createdBy: ownerUserId,
      })
      .returning();

    if (s.source === 'payment_sync') demoSaleIdForUpi = sale.id;

    for (const item of s.items) {
      const prod = pMap.get(item.sku);
      if (!prod) continue;
      const unitP = Number(prod.sellingPrice);
      await db.insert(saleItems).values({
        shopId,
        saleId: sale.id,
        productId: prod.id,
        productName: prod.name,
        quantity: money(item.qty),
        unitPrice: prod.sellingPrice,
        purchasePrice: prod.purchasePrice,
        lineTotal: money(unitP * item.qty),
      });
    }
  }

  // Expenses
  await db.insert(expenses).values([
    { shopId, title: 'Auto delivery from APMC Yard', category: 'Transport', amount: '350.00', expenseDate: today, paymentMethod: 'cash', notes: 'DEMO entry', source: 'manual', isDemo: true, createdBy: ownerUserId },
    { shopId, title: 'Shop electricity bill (BESCOM)', category: 'Electricity', amount: '1680.00', expenseDate: d2, paymentMethod: 'upi', notes: 'DEMO entry', source: 'manual', isDemo: true, createdBy: ownerUserId },
    { shopId, title: 'Helper daily wages', category: 'Staff Salary', amount: '900.00', expenseDate: d3, paymentMethod: 'cash', notes: 'DEMO entry', source: 'manual', isDemo: true, createdBy: ownerUserId },
    { shopId, title: 'Weighing scale calibration', category: 'Maintenance', amount: '250.00', expenseDate: d4, paymentMethod: 'cash', notes: 'DEMO entry', source: 'manual', isDemo: true, createdBy: ownerUserId },
  ]);

  // One clearly labelled DEMO UPI payment
  await db.insert(upiPayments).values({
    shopId,
    saleId: demoSaleIdForUpi,
    externalTxnId: `DEMO-TXN-${shopId}-1001`,
    orderId: `DEMO-ORD-${shopId}-1001`,
    payerName: 'Ananya S',
    payerVpa: 'ananya@ybl',
    amount: '645.00',
    status: 'success',
    provider: 'paytm_merchant',
    mode: 'demo',
    rawSummary: 'DEMO simulated UPI payment notification',
  });

  await db.insert(paymentWebhookEvents).values({
    shopId,
    eventId: `DEMO-EVT-${shopId}-1001`,
    provider: 'paytm_merchant',
    signatureValid: true,
    status: 'processed',
    mode: 'demo',
    payloadSummary: 'DEMO ₹645.00 SUCCESS (Ananya S)',
  });

  // Notifications
  await db.insert(notifications).values([
    {
      shopId,
      type: 'low_stock',
      severity: 'warning',
      title: 'Low stock: Aashirvaad Atta (5 kg)',
      message: 'Only 4 bags remaining (minimum stock level: 6 bags).',
      referenceType: 'product',
      referenceId: String(pMap.get('GR-ATTA-5')?.id ?? ''),
    },
    {
      shopId,
      type: 'low_stock',
      severity: 'warning',
      title: 'Low stock: Toor Dal (1 kg)',
      message: 'Only 3 kg remaining (minimum stock level: 8 kg).',
      referenceType: 'product',
      referenceId: String(pMap.get('PL-TOOR-1')?.id ?? ''),
    },
    {
      shopId,
      type: 'payment',
      severity: 'info',
      title: 'DEMO Smart Payment Sync active',
      message: 'Simulated payment notifications are clearly labelled DEMO until merchant credentials are configured.',
    },
  ]);

  await db.insert(assistantMessages).values({
    shopId,
    userId: ownerUserId,
    role: 'assistant',
    content:
      'Namaste! I am Dukaan Dost, your business assistant. You can type or speak commands like "Record today\'s sales as 2,000 rupees", "Add an expense of 300 rupees for transport", "Ravi repaid 500 rupees", or ask "Which products are running low?". I always show a preview for your confirmation before saving any money entry.',
    language: 'en',
    intent: 'greeting',
    confirmationStatus: 'none',
  });

  await db.insert(auditLogs).values({
    shopId,
    userId: ownerUserId,
    action: 'DEMO_DATA_SEEDED',
    entityType: 'shop',
    entityId: String(shopId),
    summary: 'Loaded clearly labelled DEMO kirana store dataset',
  });

  return { seeded: true, message: 'Sample demo data loaded.' };
}

export async function ensureDemoAccount() {
  const existing = await db.select().from(users).where(eq(users.email, DEMO_EMAIL)).limit(1);
  let demoUser = existing[0];
  if (!demoUser) {
    const [created] = await db
      .insert(users)
      .values({
        uid: 'demo:dukaan-dost-owner',
        email: DEMO_EMAIL,
        fullName: 'Ramesh Shetty (Demo)',
        passwordHash: hashPassword(DEMO_PASSWORD),
        authProvider: 'local',
        role: 'owner',
        isActive: true,
      })
      .onConflictDoNothing()
      .returning();
    demoUser =
      created || (await db.select().from(users).where(eq(users.email, DEMO_EMAIL)).limit(1))[0];
  }

  let shopRows = await db.select().from(shops).where(eq(shops.ownerUserId, demoUser.id)).limit(1);
  let demoShop = shopRows[0];
  if (!demoShop) {
    const [createdShop] = await db
      .insert(shops)
      .values({
        ownerUserId: demoUser.id,
        shopName: 'Sri Lakshmi Kirana Store',
        category: 'Kirana & Grocery',
        phone: '9845000011',
        address: 'Mallathahalli Main Road, Bengaluru - 560056',
        preferredLanguage: 'en',
        currency: 'INR',
        isDemo: true,
      })
      .returning();
    demoShop = createdShop;
  }

  await seedShopDemoData(demoShop.id, demoUser.id);
  return { user: demoUser, shop: demoShop };
}
