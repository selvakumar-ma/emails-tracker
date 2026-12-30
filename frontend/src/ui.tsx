import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Level } from '../../shared/api';

export const LEVELS: Level[] = ['critical', 'high', 'uncertain', 'normal', 'low'];
export const LEVEL_NAMES: Record<Level, string> = {
  critical: 'Critical',
  high: 'High',
  uncertain: 'To check',
  normal: 'Normal',
  low: 'Low',
};

export function Badge({ level }: { level: Level }) {
  return <span className={`badge ${level}`}>{LEVEL_NAMES[level]}</span>;
}

const PATHS = {
  today: 'M4 13h4l2 3h4l2-3h4M4 13 6.5 5h11L20 13v6H4z',
  mail: 'M3 6h18v12H3zM3 7l9 7 9-7',
  prepare: 'M7 4h10v3H7zM7 5H5v15h14V5h-2M9 13l2 2 4-4',
  settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4',
  check: 'M5 13l4 4L19 7',
  clock: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16M12 8v4l3 2',
  back: 'M15 5l-7 7 7 7',
  open: 'M14 5h5v5M19 5l-8 8M11 6H5v13h13v-6',
  search: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13M15.5 15.5 20 20',
  alert: 'M12 4 3 20h18zM12 10v4M12 17v.5',
};

export function Icon({ name }: { name: keyof typeof PATHS }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d={PATHS[name]} />
    </svg>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <strong>{title}</strong>
      {children && <p>{children}</p>}
    </div>
  );
}

export interface Notice {
  text: string;
  undo?: () => void;
}

const ToastContext = createContext<(notice: Notice) => void>(() => undefined);
export const useToast = (): ((notice: Notice) => void) => useContext(ToastContext);

/** One short message at the bottom of the window, with an undo where the action allows it. */
export function Toasts({ children }: { children: ReactNode }) {
  const [notice, setNotice] = useState<Notice>();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const show = useCallback((next: Notice) => {
    clearTimeout(timer.current);
    setNotice(next.text ? next : undefined);
    timer.current = setTimeout(
      () => {
        setNotice(undefined);
      },
      next.undo ? 8000 : 4000,
    );
  }, []);
  useEffect(() => () => {
    clearTimeout(timer.current);
  }, []);
  return (
    <ToastContext.Provider value={show}>
      {children}
      <div className="toasts" aria-live="polite">
        {notice && (
          <div className="toast">
            <span>{notice.text}</span>
            {notice.undo && (
              <button
                type="button"
                onClick={() => {
                  setNotice(undefined);
                  notice.undo?.();
                }}
              >
                Undo
              </button>
            )}
          </div>
        )}
      </div>
    </ToastContext.Provider>
  );
}
