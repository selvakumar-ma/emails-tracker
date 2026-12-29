import { useEffect, useState } from 'react';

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
      <p>Gmail is not connected yet.</p>
      <p role="status">{failed ? 'Could not read the app version.' : version ? `Version ${version}` : 'Loading…'}</p>
    </main>
  );
}
