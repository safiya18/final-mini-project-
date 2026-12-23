import type { LanguageCode, NavSection } from './types.ts';

export const LANGUAGE_LABELS: Record<LanguageCode, string> = {
  en: 'English',
  kn: 'ಕನ್ನಡ',
  hi: 'हिन्दी',
};

export const SPEECH_LOCALES: Record<LanguageCode, string> = {
  en: 'en-IN',
  kn: 'kn-IN',
  hi: 'hi-IN',
};

export const NAV_LABELS: Record<LanguageCode, Record<NavSection, string>> = {
  en: {
    dashboard: 'Dashboard',
    assistant: 'AI Assistant',
    sales: 'Sales',
    expenses: 'Expenses',
    customers: 'Customers & Credit',
    inventory: 'Inventory',
    suppliers: 'Suppliers',
    payments: 'Payment Sync',
    reports: 'Reports',
    notifications: 'Notifications',
    settings: 'Settings',
  },
  kn: {
    dashboard: 'ಡ್ಯಾಶ್‌ಬೋರ್ಡ್',
    assistant: 'AI ಸಹಾಯಕ',
    sales: 'ಮಾರಾಟ',
    expenses: 'ಖರ್ಚುಗಳು',
    customers: 'ಗ್ರಾಹಕರು & ಸಾಲ',
    inventory: 'ಸ್ಟಾಕ್ / ದಾಸ್ತಾನು',
    suppliers: 'ಸರಬರಾಜುದಾರರು',
    payments: 'ಪಾವತಿ ಸಿಂಕ್',
    reports: 'ವರದಿಗಳು',
    notifications: 'ಸೂಚನೆಗಳು',
    settings: 'ಸೆಟ್ಟಿಂಗ್‌ಗಳು',
  },
  hi: {
    dashboard: 'डैशबोर्ड',
    assistant: 'AI सहायक',
    sales: 'बिक्री',
    expenses: 'खर्च',
    customers: 'ग्राहक व उधार',
    inventory: 'स्टॉक / इन्वेंटरी',
    suppliers: 'सप्लायर',
    payments: 'पेमेंट सिंक',
    reports: 'रिपोर्ट्स',
    notifications: 'सूचनाएँ',
    settings: 'सेटिंग्स',
  },
};

export const QUICK_PROMPTS: Record<LanguageCode, string[]> = {
  en: [
    "Record today's sales as 2,000 rupees",
    'Add an expense of 300 rupees for transport',
    'Ravi repaid 500 rupees',
    "Show today's total sales",
    'Which products are running low?',
    'How much did I spend this week?',
  ],
  kn: [
    'ಇಂದಿನ ಮಾರಾಟ 2,000 ರೂಪಾಯಿ ಎಂದು ದಾಖಲಿಸಿ',
    'ಟ್ರಾನ್ಸ್‌ಪೋರ್ಟ್‌ಗೆ 300 ರೂಪಾಯಿ ಖರ್ಚು ಸೇರಿಸಿ',
    'ರವಿ 500 ರೂಪಾಯಿ ವಾಪಸ್ ನೀಡಿದರು',
    'ಇಂದಿನ ಒಟ್ಟು ಮಾರಾಟ ತೋರಿಸಿ',
    'ಯಾವ ವಸ್ತುಗಳು ಕಡಿಮೆಯಾಗಿವೆ?',
    'ಈ ವಾರ ಎಷ್ಟು ಖರ್ಚು ಮಾಡಿದ್ದೇನೆ?',
  ],
  hi: [
    'आज की बिक्री 2,000 रुपये दर्ज करें',
    'ट्रांसपोर्ट के लिए 300 रुपये खर्च जोड़ें',
    'रवि ने 500 रुपये चुकाए',
    'आज की कुल बिक्री दिखाएं',
    'कौन सा सामान कम है?',
    'इस हफ्ते मैंने कितना खर्च किया?',
  ],
};

export const DASHBOARD_COPY: Record<
  LanguageCode,
  {
    todaySales: string;
    todayExpenses: string;
    pendingCredit: string;
    lowStockAlerts: string;
    inventoryValue: string;
    supplierPending: string;
    recentTransactions: string;
    askAssistant: string;
  }
> = {
  en: {
    todaySales: "Today's Sales",
    todayExpenses: "Today's Expenses",
    pendingCredit: 'Pending Customer Credit',
    lowStockAlerts: 'Low-Stock Items',
    inventoryValue: 'Available Inventory Value',
    supplierPending: 'Pending Supplier Payments',
    recentTransactions: 'Recent Transactions',
    askAssistant: 'Ask Dukaan Dost',
  },
  kn: {
    todaySales: 'ಇಂದಿನ ಮಾರಾಟ',
    todayExpenses: 'ಇಂದಿನ ಖರ್ಚು',
    pendingCredit: 'ಬಾಕಿ ಗ್ರಾಹಕ ಸಾಲ',
    lowStockAlerts: 'ಕಡಿಮೆ ಸ್ಟಾಕ್ ವಸ್ತುಗಳು',
    inventoryValue: 'ಲಭ್ಯ ಸ್ಟಾಕ್ ಮೌಲ್ಯ',
    supplierPending: 'ಸರಬರಾಜುದಾರ ಬಾಕಿ',
    recentTransactions: 'ಇತ್ತೀಚಿನ ವಹಿವಾಟುಗಳು',
    askAssistant: 'ದುಕಾನ್ ದೋಸ್ತ್ ಕೇಳಿ',
  },
  hi: {
    todaySales: 'आज की बिक्री',
    todayExpenses: 'आज का खर्च',
    pendingCredit: 'बकाया ग्राहक उधार',
    lowStockAlerts: 'कम स्टॉक सामान',
    inventoryValue: 'उपलब्ध स्टॉक मूल्य',
    supplierPending: 'सप्लायर बकाया भुगतान',
    recentTransactions: 'हाल के लेन-देन',
    askAssistant: 'दुकान दोस्त से पूछें',
  },
};
