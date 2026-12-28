import React from 'react';
import { ArrowLeft, Bell, CheckCheck, Clock, Compass, MapPin, X } from 'lucide-react';
import { SmartNotificationItem } from '../types/masjid';

interface NotificationsDrawerProps {
  isOpen: boolean;
  notifications: SmartNotificationItem[];
  onClose: () => void;
  onMarkAllRead: () => void;
  onSelectMasjidById: (masjidId: string) => void;
}

export const NotificationsDrawer: React.FC<NotificationsDrawerProps> = ({
  isOpen,
  notifications,
  onClose,
  onMarkAllRead,
  onSelectMasjidById,
}) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[1100] flex justify-end bg-slate-900/45 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Smart Notifications"
      onClick={onClose}
    >
      <div
        className="safe-top safe-bottom flex h-full w-full max-w-sm flex-col bg-white dark:bg-slate-900 shadow-2xl border-l border-slate-200 dark:border-slate-800"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 px-4 py-3.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              aria-label="Back"
              className="inline-flex h-9 items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Back</span>
            </button>
            <Bell className="h-4.5 w-4.5 text-emerald-600" aria-hidden="true" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Smart Alerts
            </h3>
          </div>
          <div className="flex items-center gap-1">
            {notifications.length > 0 && (
              <button
                type="button"
                onClick={onMarkAllRead}
                className="inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 cursor-pointer"
              >
                <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Mark read</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close notifications"
              className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="h-4.5 w-4.5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
          {notifications.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <Bell className="mx-auto h-8 w-8 text-slate-300 dark:text-slate-700" />
              <p className="mt-3 text-sm font-semibold text-slate-800 dark:text-slate-100">
                No alerts yet
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                As you travel or approach mosques with Jamaat starting soon, deduplicated smart alerts appear here.
              </p>
            </div>
          ) : (
            notifications.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => {
                  onSelectMasjidById(n.masjidId);
                  onClose();
                }}
                className={`flex w-full items-start gap-3 px-4 py-3.5 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/70 cursor-pointer ${
                  n.isRead ? 'opacity-75' : 'bg-emerald-50/40 dark:bg-emerald-950/20'
                }`}
              >
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-400">
                  {n.type === 'approaching' ? (
                    <Compass className="h-4 w-4" />
                  ) : n.type === 'happening_now' || n.type === 'starting_soon' ? (
                    <Clock className="h-4 w-4" />
                  ) : (
                    <MapPin className="h-4 w-4" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-xs font-bold text-slate-900 dark:text-white">
                      {n.title}
                    </p>
                    <span className="font-mono-tabular text-[10px] text-slate-400 shrink-0">
                      {n.timestamp}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300 leading-snug">
                    {n.body}
                  </p>
                </div>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
