import { useCallback, useEffect, useState } from 'react';
import type { ClassifyStatus, GmailStatus, Item, SettingsView, SyncStatus } from '../../shared/api';
import { Detail } from './Detail';
import { shortTime } from './format';
import { Icon, Toasts } from './ui';
import { active, Mail, NO_FILTERS, Preparation, Today, type Filters } from './Views';
import { Settings } from './Settings';
import { isDemo } from './web/demo';

const TABS = [
  ['Today', 'today'],
  ['Mail', 'mail'],
  ['Preparation', 'prepare'],
  ['Settings', 'settings'],
] as const;
type Tab = (typeof TABS)[number][0];

export interface Status {
  gmail?: GmailStatus;
  sync?: SyncStatus;
  ranking?: ClassifyStatus;
  settings?: SettingsView;
}

/** Moves through the visible list, opening each message in the reading pane. */
function step(offset: number): void {
  const rows = [...document.querySelectorAll<HTMLButtonElement>('.row')];
  const at = rows.findIndex((row) => row.getAttribute('aria-current') === 'true');
  const next = rows[at < 0 ? 0 : Math.min(rows.length - 1, Math.max(0, at + offset))];
  next?.focus();
  next?.click();
}

export function App() {
  const [version, setVersion] = useState<string>();
  const [failed, setFailed] = useState(false);
  const [tab, setTab] = useState<Tab>();
  const [items, setItems] = useState<Item[]>();
  const [open, setOpen] = useState<string>();
  const [status, setStatus] = useState<Status>({});
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);

  const refresh = useCallback(() => {
    void window.assistant.itemsList().then(setItems);
    void Promise.all([
      window.assistant.gmailStatus(),
      window.assistant.syncStatus(),
      window.assistant.classifyStatus(),
      window.assistant.settingsGet(),
    ]).then(([gmail, sync, ranking, settings]) => {
      setStatus({ gmail, sync, ranking, settings });
      // A new user lands on the page where Gmail is connected.
      setTab((current) => current ?? (gmail.state === 'connected' ? 'Today' : 'Settings'));
    });
  }, []);

  const go = useCallback((name: Tab) => {
    setTab(name);
    setOpen(undefined);
  }, []);
  const close = useCallback(() => {
    setOpen(undefined);
  }, []);

  useEffect(() => {
    window.assistant.appVersion().then(setVersion, () => {
      setFailed(true);
    });
    refresh();
    const timer = setInterval(refresh, 3000);
    // An alert opens its message beside the mail list.
    const stop = window.assistant.onShowItem((id) => {
      setTab((current) => (current === undefined || current === 'Settings' ? 'Mail' : current));
      setOpen(id);
    });
    return () => {
      clearInterval(timer);
      stop();
    };
  }, [refresh]);

  useEffect(() => {
    const press = (event: KeyboardEvent): void => {
      const { target } = event;
      if (event.ctrlKey || event.altKey || event.metaKey) return;
      if (target instanceof HTMLInputElement || target instanceof HTMLSelectElement) return;
      if (event.key === 'j') step(1);
      else if (event.key === 'k') step(-1);
      else if (event.key === 'Escape') close();
      else if (event.key === '/') {
        event.preventDefault();
        go('Mail');
        requestAnimationFrame(() => document.getElementById('search')?.focus());
      }
    };
    window.addEventListener('keydown', press);
    return () => {
      window.removeEventListener('keydown', press);
    };
  }, [close, go]);

  const waiting = (items ?? []).filter(active);
  const counts: Partial<Record<Tab, number>> = {
    Today: waiting.filter((item) => item.level === 'critical' || item.level === 'high').length,
    Preparation: (items ?? []).filter((item) => item.deliverable && !item.handledAt).length,
  };
  const { gmail, sync, ranking, settings } = status;
  const connected = gmail?.state === 'connected';
  const reading = tab !== 'Settings' && open !== undefined;

  return (
    <Toasts>
      <div className="app">
        <aside className="sidebar">
          <h1>Gmail Office Assistant</h1>
          <nav aria-label="Screens">
            {TABS.map(([name, icon]) => (
              <button
                key={name}
                type="button"
                aria-label={name}
                aria-current={tab === name ? 'page' : undefined}
                onClick={() => {
                  go(name);
                }}
              >
                <Icon name={icon} />
                <span>{name}</span>
                {!!counts[name] && <span className="count">{counts[name]}</span>}
              </button>
            ))}
          </nav>
          <div className="health">
            <p className={connected ? 'dot good' : 'dot bad'}>{isDemo ? 'Demo: sample mail' : connected ? 'Gmail connected' : 'Gmail not connected'}</p>
            {connected && (
              <p>{sync?.lastSyncAt ? `Mail checked ${shortTime(sync.lastSyncAt)}` : 'Mail not checked yet'}</p>
            )}
            {ranking && ranking.waiting > 0 && <p>{ranking.waiting} waiting to be ranked</p>}
            {ranking?.problem && <p className="warn">Ranking is paused. See Settings.</p>}
            {sync?.problem && <p className="warn">Gmail cannot be read right now.</p>}
            {settings?.alertsFailed && <p className="warn">The last alert was not shown.</p>}
            <p role="status">
              {failed ? 'Could not read the app version.' : version ? `Version ${version}` : 'Loading…'}
            </p>
          </div>
        </aside>
        <main className={reading ? 'reading' : undefined}>
          <div className="page" key={tab}>
            {gmail && !connected && tab !== 'Settings' && (
              <p className="banner">
                Gmail is not connected, so no new mail will arrive.{' '}
                <button type="button" onClick={() => { go('Settings'); }}>
                  Connect in Settings
                </button>
              </p>
            )}
            {settings?.alertsFailed && tab === 'Today' && (
              <p className="banner">Windows did not show the last alert. Check notification settings.</p>
            )}
            {!tab || !items ? (
              <div className="skeleton" aria-label="Loading">
                <i />
                <i />
                <i />
              </div>
            ) : (
              <>
                {tab === 'Today' && (
                  <Today
                    items={items}
                    selected={open}
                    onOpen={setOpen}
                    onChange={refresh}
                    onLevel={(level) => {
                      setFilters({ ...NO_FILTERS, level });
                      go('Mail');
                    }}
                  />
                )}
                {tab === 'Mail' && (
                  <Mail
                    items={items}
                    selected={open}
                    onOpen={setOpen}
                    onChange={refresh}
                    filters={filters}
                    onFilters={setFilters}
                  />
                )}
                {tab === 'Preparation' && (
                  <Preparation items={items} selected={open} onOpen={setOpen} onChange={refresh} />
                )}
                {tab === 'Settings' && <Settings />}
              </>
            )}
          </div>
          {reading && (
            <div className="pane">
              <Detail key={open} id={open} onBack={close} onChange={refresh} />
            </div>
          )}
        </main>
      </div>
    </Toasts>
  );
}
