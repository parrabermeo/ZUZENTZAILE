import React from 'react';
import { CheckCircle2, Info, AlertTriangle, XCircle, X } from 'lucide-react';
import type { ToastMessage } from '../types';

interface ToastContainerProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

export const ToastContainer: React.FC<ToastContainerProps> = ({ toasts, onDismiss }) => {
  if (toasts.length === 0) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="no-print fixed bottom-20 md:bottom-5 right-4 sm:right-5 z-[60] flex flex-col gap-2.5 max-w-sm w-[calc(100vw-2rem)] pointer-events-none"
    >
      {toasts.map((toast) => {
        const style =
          toast.type === 'success'
            ? {
                icon: CheckCircle2,
                cls: 'bg-[#111A21]/95 text-white border-[#00D09C]/30',
                iconWrap: 'bg-[#00D09C]/20 text-[#00D09C]',
              }
            : toast.type === 'warning'
              ? {
                  icon: AlertTriangle,
                  cls: 'bg-[#111A21]/95 text-white border-amber-400/35',
                  iconWrap: 'bg-amber-400/20 text-amber-300',
                }
              : toast.type === 'error'
                ? {
                    icon: XCircle,
                    cls: 'bg-[#111A21]/95 text-white border-[#E55353]/40',
                    iconWrap: 'bg-[#E55353]/20 text-[#FF7B7B]',
                  }
                : {
                    icon: Info,
                    cls: 'bg-[#111A21]/95 text-white border-white/15',
                    iconWrap: 'bg-white/10 text-[#00D09C]',
                  };

        const Icon = style.icon;
        return (
          <div
            key={toast.id}
            className={`toast-enter pointer-events-auto flex items-center gap-3 rounded-2xl border px-3.5 py-3 text-xs font-semibold shadow-xl shadow-[#111A21]/25 backdrop-blur-md ${style.cls}`}
          >
            <span
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-xl ${style.iconWrap}`}
            >
              <Icon className="h-4 w-4" />
            </span>
            <span className="flex-1 leading-snug">{toast.message}</span>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Cerrar notificación"
              className="rounded-full p-1 text-slate-400 hover:bg-white/10 hover:text-white transition"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
