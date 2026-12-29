import { useCallback, useEffect, useState } from 'react';
import type { Item } from '../shared/api';
import { Detail } from './Detail';
import { Mail, Preparation, Today } from './Views';
import { Settings } from './Settings';

const TABS = ['Today', 'Mail', 'Preparation', 'Settings'] as const;
type Tab = (typeof TABS)[number];

export function App() {
  const [version, setVersion] = useState<string>();
  const [failed, setFailed] = useState(false);
  const [tab, setTab] = useState<Tab>();
  const [items, setItems] = useState<Item[]>([]);
  const [open, setOpen] = useState<string>();
  const [connection, setConnection] = useState('');

  const refresh = useCallback(() => {
    void window.assistant.itemsList().then(setItems);
    void window.assistant.gmailStatus().then((gmail) => {
      setConnection(gmail.state === 'connected' ? '' : 'Gmail is not connected. Open Settings.');
      // A new user lands on the page where Gmail is connected.
      setTab((current) => current ?? (gmail.state === 'connected' ? 'Today' : 'Settings'));
    });
  }, []);

  useEffect(() => {
    window.assistant.appVersion().then(setVersion, () => {
      setFailed(true);
    });
    refresh();
    const timer = setInterval(refresh, 3000);
    const stop = window.assistant.onShowItem(setOpen);
    return () => {
      clearInterval(timer);
      stop();
    };
  }, [refresh]);

  return (
    <main>
      <h1>Gmail Office Assistant</h1>
      <nav>
        {TABS.map((name) => (
          <button
            key={name}
            type="button"
            aria-current={tab === name && !open ? 'page' : undefined}
            onClick={() => {
              setTab(name);
              setOpen(undefined);
            }}
          >
            {name}
          </button>
        ))}
      </nav>
      {connection && tab !== 'Settings' && <p>{connection}</p>}
      {open ? (
        <Detail
          key={open}
          id={open}
          onBack={() => {
            setOpen(undefined);
          }}
          onChange={refresh}
        />
      ) : (
        <>
          {tab === 'Today' && <Today items={items} onOpen={setOpen} />}
          {tab === 'Mail' && <Mail items={items} onOpen={setOpen} />}
          {tab === 'Preparation' && <Preparation items={items} onOpen={setOpen} onChange={refresh} />}
          {tab === 'Settings' && <Settings />}
        </>
      )}
      <p role="status">
        {failed ? 'Could not read the app version.' : version ? `Version ${version}` : 'Loading…'}
      </p>
    </main>
  );
}
