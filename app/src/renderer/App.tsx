import { useEffect, useState } from 'react';
import { GmailPanel } from './GmailPanel';
import { SyncPanel } from './SyncPanel';

export function App() {
  const [version, setVersion] = useState<string>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    window.assistant.appVersion().then(setVersion, () => {
      setFailed(true);
    });
  }, []);

  return (
    <main>
      <h1>Gmail Office Assistant</h1>
      <GmailPanel />
      <SyncPanel />
      <p role="status">{failed ? 'Could not read the app version.' : version ? `Version ${version}` : 'Loading…'}</p>
    </main>
  );
}
