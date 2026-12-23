import { useState, type ReactNode } from 'react';
import {
  BarChart3,
  Bell,
  Boxes,
  IndianRupee,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareText,
  Receipt,
  Settings,
  Smartphone,
  Store,
  Truck,
  Users,
  X,
} from 'lucide-react';
import { LANGUAGE_LABELS, NAV_LABELS } from '../lib/i18n.ts';
import type { AuthUser, LanguageCode, NavSection, ShopProfile } from '../lib/types.ts';

interface LayoutProps {
  user: AuthUser;
  shop: ShopProfile;
  active: NavSection;
  language: LanguageCode;
  unreadCount: number;
  onNavigate: (section: NavSection) => void;
  onChangeLanguage: (lang: LanguageCode) => void;
  onLogout: () => void;
  children: ReactNode;
}

const NAV_ITEMS: Array<{ id: NavSection; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', icon: LayoutDashboard },
  { id: 'assistant', icon: MessageSquareText },
  { id: 'sales', icon: IndianRupee },
  { id: 'expenses', icon: Receipt },
  { id: 'customers', icon: Users },
  { id: 'inventory', icon: Boxes },
  { id: 'suppliers', icon: Truck },
  { id: 'payments', icon: Smartphone },
  { id: 'reports', icon: BarChart3 },
  { id: 'notifications', icon: Bell },
  { id: 'settings', icon: Settings },
];

export default function Layout({
  user,
  shop,
  active,
  language,
  unreadCount,
  onNavigate,
  onChangeLanguage,
  onLogout,
  children,
}: LayoutProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const labels = NAV_LABELS[language];

  const handleNav = (id: NavSection) => {
    onNavigate(id);
    setDrawerOpen(false);
  };

  const sidebarContent = (
    <div className="h-full flex flex-col bg-white border-r border-[#E2E0D8]">
      <div className="px-5 h-16 flex items-center justify-between border-b border-[#E2E0D8] shrink-0">
        <button
          type="button"
          onClick={() => handleNav('dashboard')}
          className="flex items-center gap-2.5 text-left"
        >
          <span className="w-8 h-8 rounded-lg bg-[#1A3A2F] text-white flex items-center justify-center shrink-0">
            <Store className="w-4 h-4" />
          </span>
          <span className="font-display text-[17px] font-semibold tracking-tight text-[#1E2421] whitespace-nowrap">
            Dukaan Dost
          </span>
        </button>
        <button
          type="button"
          aria-label="Close navigation"
          onClick={() => setDrawerOpen(false)}
          className="lg:hidden p-1.5 text-[#5A645E] hover:text-[#1E2421]"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="px-5 py-3.5 border-b border-[#EFECE4]">
        <p className="text-sm font-semibold text-[#1E2421] truncate">{shop.shopName}</p>
        <p className="text-xs text-[#5A645E] truncate mt-0.5">
          {shop.category}
          {shop.isDemo ? ' · DEMO' : ''}
        </p>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-0.5">
        {NAV_ITEMS.map(({ id, icon: Icon }) => {
          const isActive = active === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => handleNav(id)}
              className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg text-[13.5px] font-medium transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-[#1A3A2F] text-white'
                  : 'text-[#424B46] hover:bg-[#F2F0E9] hover:text-[#1E2421]'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon className="w-4 h-4 shrink-0 opacity-90" />
                <span className="truncate">{labels[id]}</span>
              </span>
              {id === 'notifications' && unreadCount > 0 && (
                <span
                  className={`text-[11px] font-mono-num px-1.5 py-0.5 rounded ${
                    isActive ? 'bg-[#2C5647] text-white' : 'bg-[#FEF3C7] text-[#92400E]'
                  }`}
                >
                  {unreadCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-3 border-t border-[#E2E0D8]">
        <div className="px-2 pb-2">
          <p className="text-xs font-medium text-[#1E2421] truncate">{user.fullName || user.email}</p>
          <p className="text-[11px] text-[#5A645E] truncate">{user.email}</p>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="w-full flex items-center gap-2 px-3 py-2 text-sm text-[#5A645E] hover:text-[#991B1B] hover:bg-[#FEF2F2] rounded-lg transition-colors"
        >
          <LogOut className="w-4 h-4" />
          <span>Sign out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F7F6F1] text-[#1E2421]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-[248px] shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-[268px] max-w-[82vw] h-full shadow-xl">{sidebarContent}</div>
          <button
            type="button"
            aria-label="Dismiss menu"
            className="flex-1 bg-black/35"
            onClick={() => setDrawerOpen(false)}
          />
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 bg-white border-b border-[#E2E0D8] px-4 lg:px-8 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open menu"
              onClick={() => setDrawerOpen(true)}
              className="lg:hidden p-2 -ml-2 text-[#1E2421] hover:bg-[#F2F0E9] rounded-lg"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-[#5A645E] whitespace-nowrap">{shop.shopName}</span>
              <span className="hidden sm:inline text-[#C8C5BA]" aria-hidden="true">
                /
              </span>
              <h1 className="font-display font-semibold text-[16px] text-[#1E2421] truncate">
                {labels[active]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <select
              aria-label="Select language"
              value={language}
              onChange={(e) => onChangeLanguage(e.target.value as LanguageCode)}
              className="px-2.5 py-1.5 text-xs font-medium bg-[#F7F6F1] border border-[#D8D5CC] rounded-lg text-[#1E2421] focus:outline-none focus:border-[#1A3A2F]"
            >
              {(Object.keys(LANGUAGE_LABELS) as LanguageCode[]).map((code) => (
                <option key={code} value={code}>
                  {LANGUAGE_LABELS[code]}
                </option>
              ))}
            </select>

            <button
              type="button"
              aria-label="Notifications"
              onClick={() => onNavigate('notifications')}
              className="relative p-2 text-[#424B46] hover:bg-[#F2F0E9] rounded-lg transition-colors"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 text-[10px] font-mono-num bg-[#B45309] text-white rounded flex items-center justify-center">
                  {unreadCount}
                </span>
              )}
            </button>

            {active !== 'assistant' && (
              <button
                type="button"
                onClick={() => onNavigate('assistant')}
                className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium bg-[#1A3A2F] hover:bg-[#132B23] text-white rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <MessageSquareText className="w-3.5 h-3.5" />
                <span>Ask Dost</span>
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1320px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
