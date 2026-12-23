export type LanguageCode = 'en' | 'kn' | 'hi';

export type NavSection =
  | 'dashboard'
  | 'assistant'
  | 'sales'
  | 'expenses'
  | 'customers'
  | 'inventory'
  | 'suppliers'
  | 'payments'
  | 'reports'
  | 'notifications'
  | 'settings';

export interface AuthUser {
  id: number;
  email: string;
  fullName: string;
  authProvider: string;
  role?: string;
}

export interface ShopProfile {
  id: number;
  ownerUserId: number;
  shopName: string;
  category: string;
  phone: string;
  address: string;
  gstNumber: string | null;
  preferredLanguage: LanguageCode;
  currency: string;
  isDemo: boolean;
}

export interface DashboardSummary {
  today: string;
  kpis: {
    todaySales: number;
    todaySalesCount: number;
    todayExpenses: number;
    todayExpensesCount: number;
    monthSales: number;
    monthExpenses: number;
    totalProducts: number;
    inventoryValue: number;
    lowStockCount: number;
    pendingCustomerCredit: number;
    customersWithBalance: number;
    pendingSupplierBalance: number;
    supplierCount: number;
    unreadNotifications: number;
  };
  dailyTrend: Array<{
    date: string;
    label: string;
    sales: number;
    expenses: number;
  }>;
  lowStockItems: Array<{
    id: number;
    name: string;
    category: string;
    stockQuantity: number;
    minStockLevel: number;
    unit: string;
    sellingPrice: number;
  }>;
  recentActivity: Array<{
    id: string;
    kind: 'sale' | 'expense' | 'repayment';
    title: string;
    subtitle: string;
    amount: number;
    date: string;
    isDemo: boolean;
    createdAt: string;
  }>;
  topCreditCustomers: Array<{
    id: number;
    name: string;
    phone: string;
    currentBalance: number;
  }>;
}

export interface ProductRecord {
  id: number;
  name: string;
  sku: string;
  category: string;
  unit: string;
  purchasePrice: number;
  sellingPrice: number;
  stockQuantity: number;
  minStockLevel: number;
  isLowStock: boolean;
  isDemo: boolean;
}

export interface CustomerRecord {
  id: number;
  name: string;
  phone: string;
  address: string;
  creditLimit: number;
  currentBalance: number;
  isDemo: boolean;
}

export interface CreditTransactionRecord {
  id: number;
  customerId: number;
  transactionType: 'credit_given' | 'repayment' | 'adjustment';
  amount: number;
  balanceAfter: number;
  description: string;
  transactionDate: string;
  source: string;
  isDemo: boolean;
}

export interface SaleItemRecord {
  id: number;
  productId: number | null;
  productName: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
}

export interface SaleRecord {
  id: number;
  customerId: number | null;
  customerName: string;
  invoiceNumber: string;
  saleDate: string;
  subtotal: number;
  discount: number;
  totalAmount: number;
  paymentMethod: 'cash' | 'upi' | 'card' | 'credit';
  paymentStatus: string;
  source: string;
  notes: string;
  isDemo: boolean;
  items: SaleItemRecord[];
  createdAt: string;
}

export interface ExpenseRecord {
  id: number;
  title: string;
  category: string;
  amount: number;
  expenseDate: string;
  paymentMethod: string;
  notes: string;
  source: string;
  isDemo: boolean;
  createdAt: string;
}

export interface SupplierRecord {
  id: number;
  name: string;
  contactPerson: string;
  phone: string;
  email: string;
  address: string;
  category: string;
  totalPurchased: number;
  totalPaid: number;
  pendingBalance: number;
  isDemo: boolean;
}

export interface SupplierTransactionRecord {
  id: number;
  supplierId: number;
  entryType: 'purchase' | 'payment';
  amount: number;
  paymentMethod: string;
  paymentDate: string;
  referenceNo: string;
  notes: string;
  balanceAfter: number;
  isDemo: boolean;
}

export interface UpiPaymentRecord {
  id: number;
  saleId: number | null;
  externalTxnId: string;
  orderId: string;
  payerName: string;
  payerVpa: string;
  amount: number;
  status: 'success' | 'pending' | 'failed';
  provider: string;
  mode: 'live' | 'demo';
  rawSummary: string;
  receivedAt: string;
}

export interface WebhookEventRecord {
  id: number;
  eventId: string;
  provider: string;
  signatureValid: boolean;
  status: 'processed' | 'duplicate' | 'rejected' | 'ignored';
  mode: 'live' | 'demo';
  payloadSummary: string;
  errorMessage: string;
  receivedAt: string;
}

export interface NotificationRecord {
  id: number;
  type: string;
  severity: 'info' | 'warning' | 'success' | 'alert';
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}

export interface AuditLogRecord {
  id: number;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  createdAt: string;
}

export interface AssistantExtractedPayload {
  intent?: 'record_sale' | 'add_expense' | 'customer_repayment' | 'give_credit';
  amount?: number;
  category?: string | null;
  title?: string | null;
  customerId?: number | null;
  customerName?: string | null;
  customerBalance?: number | null;
  productId?: number | null;
  productName?: string | null;
  quantity?: number | null;
  paymentMethod?: 'cash' | 'upi' | 'card' | 'credit';
  date?: string;
  notes?: string;
  savedSummary?: string;
  queryData?: Record<string, unknown>;
}

export interface AssistantMessageRecord {
  id: number;
  role: 'user' | 'assistant';
  content: string;
  language: string;
  intent: string;
  extractedPayload: AssistantExtractedPayload | null;
  confirmationStatus: 'none' | 'pending' | 'confirmed' | 'cancelled' | 'edited';
  createdAt: string;
}

export interface BusinessReports {
  rangeDays: number;
  salesSummary: {
    daily: number;
    weekly: number;
    monthly: number;
    rangeTotal: number;
    transactionCount: number;
  };
  profitSummary: {
    revenue: number;
    estimatedCogs: number;
    grossProfit: number;
    expenses: number;
    netProfit: number;
  };
  salesByPaymentMethod: Array<{ method: string; total: number }>;
  expensesByCategory: Array<{ category: string; total: number }>;
  dailyBreakdown: Array<{ date: string; sales: number; expenses: number; net: number }>;
  creditReport: {
    totalOutstanding: number;
    customers: Array<{
      id: number;
      name: string;
      phone: string;
      currentBalance: number;
      creditLimit: number;
    }>;
  };
  inventoryReport: {
    totalSkus: number;
    totalPurchaseValue: number;
    totalRetailValue: number;
    lowStockCount: number;
    products: Array<{
      id: number;
      name: string;
      category: string;
      stockQuantity: number;
      minStockLevel: number;
      unit: string;
      purchasePrice: number;
      sellingPrice: number;
      stockValue: number;
      isLowStock: boolean;
    }>;
  };
  supplierReport: {
    totalPurchased: number;
    totalPaid: number;
    totalPending: number;
    suppliers: Array<{
      id: number;
      name: string;
      category: string;
      phone: string;
      totalPurchased: number;
      totalPaid: number;
      pendingBalance: number;
    }>;
  };
}
