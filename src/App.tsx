import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import AssistantView from './components/AssistantView.tsx';
import AuthScreen from './components/AuthScreen.tsx';
import CustomersView from './components/CustomersView.tsx';
import DashboardView from './components/DashboardView.tsx';
import ExpensesView from './components/ExpensesView.tsx';
import InventoryView from './components/InventoryView.tsx';
import Layout from './components/Layout.tsx';
import NotificationsView from './components/NotificationsView.tsx';
import PaymentSyncView from './components/PaymentSyncView.tsx';
import ReportsView from './components/ReportsView.tsx';
import SalesView from './components/SalesView.tsx';
import SettingsView from './components/SettingsView.tsx';
import SuppliersView from './components/SuppliersView.tsx';
import { apiFetch, setSessionToken } from './lib/api.ts';
import { auth, signOutFirebase } from './lib/firebase.ts';
import type {
  AuthUser,
  DashboardSummary,
  LanguageCode,
  NavSection,
  ShopProfile,
} from './lib/types.ts';

export default function App() {
  const [booting, setBooting] = useState(true);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [shop, setShop] = useState<ShopProfile | null>(null);
  const [active, setActive] = useState<NavSection>('dashboard');
  const [language, setLanguage] = useState<LanguageCode>('en');

  const [dashboard, setDashboard] = useState<DashboardSummary | null>(null);
  const [dashLoading, setDashLoading] = useState(false);
  const [dashError, setDashError] = useState('');

  const loadSession = useCallback(async () => {
    try {
      const me = await apiFetch<{ user: AuthUser; shop: ShopProfile | null }>('/api/auth/me');
      setUser(me.user);
      setShop(me.shop);
      if (me.shop?.preferredLanguage) {
        setLanguage(me.shop.preferredLanguage);
      }
    } catch {
      setUser(null);
      setShop(null);
    } finally {
      setBooting(false);
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, () => {
      void loadSession();
    });
    return () => unsub();
  }, [loadSession]);

  const refreshDashboard = useCallback(async () => {
    if (!shop) return;
    setDashLoading(true);
    setDashError('');
    try {
      const summary = await apiFetch<DashboardSummary>('/api/dashboard');
      setDashboard(summary);
    } catch (err) {
      setDashError(err instanceof Error ? err.message : 'Could not load dashboard.');
    } finally {
      setDashLoading(false);
    }
  }, [shop]);

  useEffect(() => {
    if (shop) {
      void refreshDashboard();
    }
  }, [shop, refreshDashboard]);

  function handleAuthenticated(nextUser: AuthUser, nextShop: ShopProfile) {
    setUser(nextUser);
    setShop(nextShop);
    setLanguage(nextShop.preferredLanguage || 'en');
    setActive('dashboard');
  }

  async function handleLogout() {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore network error on logout
    }
    try {
      await signOutFirebase();
    } catch {
      // Ignore if signed in via local session
    }
    setSessionToken(null);
    setUser(null);
    setShop(null);
    setDashboard(null);
    setActive('dashboard');
  }

  async function handleLanguageChange(nextLang: LanguageCode) {
    setLanguage(nextLang);
    if (shop) {
      try {
        const res = await apiFetch<{ shop: ShopProfile }>('/api/shop', {
          method: 'PUT',
          body: JSON.stringify({ preferredLanguage: nextLang }),
        });
        setShop(res.shop);
      } catch {
        // Keep local preference active even if update fails
      }
    }
  }

  if (booting) {
    return (
      <div className="min-h-screen bg-[#F7F6F1] flex items-center justify-center">
        <p className="font-display text-sm font-medium text-[#5A645E]">Loading Dukaan Dost...</p>
      </div>
    );
  }

  if (!user || !shop) {
    return (
      <AuthScreen
        existingUser={user && !shop ? user : null}
        onAuthenticated={handleAuthenticated}
        onSignOut={handleLogout}
      />
    );
  }

  return (
    <Layout
      user={user}
      shop={shop}
      active={active}
      language={language}
      unreadCount={dashboard?.kpis.unreadNotifications ?? 0}
      onNavigate={setActive}
      onChangeLanguage={handleLanguageChange}
      onLogout={handleLogout}
    >
      {active === 'dashboard' && (
        <DashboardView
          data={dashboard}
          loading={dashLoading && !dashboard}
          error={dashError}
          language={language}
          isDemoShop={shop.isDemo}
          onNavigate={setActive}
          onRetry={refreshDashboard}
        />
      )}
      {active === 'assistant' && (
        <AssistantView language={language} onDataChanged={refreshDashboard} />
      )}
      {active === 'sales' && <SalesView onDataChanged={refreshDashboard} />}
      {active === 'expenses' && <ExpensesView onDataChanged={refreshDashboard} />}
      {active === 'customers' && <CustomersView onDataChanged={refreshDashboard} />}
      {active === 'inventory' && <InventoryView onDataChanged={refreshDashboard} />}
      {active === 'suppliers' && <SuppliersView onDataChanged={refreshDashboard} />}
      {active === 'payments' && <PaymentSyncView onDataChanged={refreshDashboard} />}
      {active === 'reports' && <ReportsView />}
      {active === 'notifications' && <NotificationsView onDataChanged={refreshDashboard} />}
      {active === 'settings' && (
        <SettingsView
          user={user}
          shop={shop}
          onShopUpdated={(updated) => {
            setShop(updated);
            setLanguage(updated.preferredLanguage);
          }}
          onDataChanged={refreshDashboard}
          onLogout={handleLogout}
        />
      )}
    </Layout>
  );
}
