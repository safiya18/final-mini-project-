import { useEffect, useState } from 'react';
import { CheckCheck } from 'lucide-react';
import { apiFetch, formatDate } from '../lib/api.ts';
import type { NotificationRecord } from '../lib/types.ts';

interface NotificationsViewProps {
  onDataChanged: () => void;
}

export default function NotificationsView({ onDataChanged }: NotificationsViewProps) {
  const [items, setItems] = useState<NotificationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function load() {
    setLoading(true);
    try {
      const data = await apiFetch<{ notifications: NotificationRecord[] }>('/api/notifications');
      setItems(data.notifications);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load notifications.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function markOne(id: number) {
    await apiFetch(`/api/notifications/${id}/read`, { method: 'POST' });
    setItems((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
    onDataChanged();
  }

  async function markAll() {
    await apiFetch('/api/notifications/read-all', { method: 'POST' });
    setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
    onDataChanged();
  }

  const unread = items.filter((n) => !n.isRead).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold text-[#1E2421]">Notifications</h2>
          <p className="text-sm text-[#5A645E]">
            {unread} unread · Low-stock alerts, transactions, and payment updates.
          </p>
        </div>
        {unread > 0 && (
          <button
            type="button"
            onClick={markAll}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white hover:bg-[#F2F0E9] border border-[#D8D5CC] rounded-lg self-start"
          >
            <CheckCheck className="w-4 h-4" />
            <span>Mark all as read</span>
          </button>
        )}
      </div>

      {error && (
        <div className="px-4 py-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-sm text-[#991B1B]">
          {error}
        </div>
      )}

      <div className="bg-white border border-[#E2E0D8] rounded-xl divide-y divide-[#EFECE4]">
        {loading ? (
          <p className="p-6 text-sm text-[#5A645E]">Loading alerts...</p>
        ) : items.length === 0 ? (
          <p className="p-8 text-sm text-center text-[#5A645E]">You are all caught up.</p>
        ) : (
          items.map((n) => (
            <div
              key={n.id}
              className={`px-5 py-4 flex items-start justify-between gap-4 ${
                n.isRead ? 'bg-white' : 'bg-[#FBFDFB]'
              }`}
            >
              <div className="min-w-0">
                <p className="text-sm font-medium text-[#1E2421]">
                  {n.title}
                  {!n.isRead && (
                    <span className="ml-2 text-[11px] font-semibold text-[#1A3A2F]">New</span>
                  )}
                </p>
                <p className="mt-0.5 text-xs text-[#5A645E] leading-relaxed">{n.message}</p>
                <p className="mt-1 text-[11px] text-[#7A837E]">
                  {n.type.replace('_', ' ')} · {formatDate(n.createdAt)}
                </p>
              </div>
              {!n.isRead && (
                <button
                  type="button"
                  onClick={() => markOne(n.id)}
                  className="text-xs font-medium text-[#1A3A2F] hover:underline shrink-0"
                >
                  Mark read
                </button>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
