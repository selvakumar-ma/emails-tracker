import { useCallback, useEffect, useState } from 'react';
import type { SyncProblem, SyncStatus } from '../../shared/api';

const problems: Record<SyncProblem, string> = {
  rate_limited: 'Gmail asked the app to slow down. It will try again shortly.',
  unavailable: 'Gmail cannot be reached. The app will keep trying.',
  failed: 'The last check for mail failed. The app will try again.',
};

export function SyncPanel() {
  const [status, setStatus] = useState<SyncStatus>();

  const refresh = useCallback(() => {
    window.assistant.syncStatus().then(setStatus, () => {
      setStatus(undefined);
    });
  }, []);
  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 3000);
    return () => {
      clearInterval(timer);
    };
  }, [refresh]);

  if (!status) return null;
  return (
    <section className="card" aria-labelledby="sync-heading">
      <h3 id="sync-heading">Mail</h3>
      <p>
        {status.messages} messages stored.{' '}
        {status.lastSyncAt === undefined
          ? 'No check has finished yet.'
          : `Last checked ${new Date(status.lastSyncAt).toLocaleString()}.`}
      </p>
      <button type="button" disabled={status.running} onClick={() => void window.assistant.syncNow().then(refresh)}>
        {status.running ? 'Checking…' : 'Check now'}
      </button>
      {status.problem && <p className="banner">{problems[status.problem]}</p>}
      {status.lowDisk && <p className="banner">This disk has less than 1 GB free. Free some space so that mail can be saved.</p>}
    </section>
  );
}
