import { useCallback, useEffect, useState } from 'react';
import type { ActionResult, GmailStatus } from '../../shared/api';

const problems: Partial<Record<ActionResult, string>> = {
  busy: 'Another Gmail action is still running.',
  not_configured: 'Add your Google client details first.',
  other_account: 'Only one account can be connected. Disconnect the current one first.',
  scope_denied: 'Read access to Gmail was not granted. Try again and leave the permission ticked.',
  denied: 'Sign-in was declined.',
  timeout: 'Sign-in took too long. Try again.',
  bad_client: 'Google rejected the client ID or secret. Check both in your .env file, then restart the app.',
  api_disabled: 'Sign-in worked, but Gmail refused access. Enable the Gmail API in your Google project, then try again.',
  failed: 'Google could not be reached or rejected the request. Try again.',
};

function describe(status: GmailStatus): string {
  switch (status.state) {
    case 'not_configured':
      return 'Gmail is not set up. Follow the Google setup steps in the README, then restart the app.';
    case 'disconnected':
      return 'Gmail is not connected yet.';
    case 'connected':
      return `Connected to ${status.email ?? ''}.`;
    case 'needs_reauth':
      return `Access to ${status.email ?? ''} has ended. Reconnect to continue.`;
    case 'scope_mismatch':
      return 'The app needs a permission you have not granted. Reconnect to continue.';
  }
}

export function GmailPanel() {
  const [status, setStatus] = useState<GmailStatus>();
  const [message, setMessage] = useState('');
  const [working, setWorking] = useState(false);

  const refresh = useCallback(() => {
    window.assistant.gmailStatus().then(setStatus, () => {
      setMessage('Could not read the Gmail status.');
    });
  }, []);
  useEffect(refresh, [refresh]);

  const run = (action: () => Promise<ActionResult>): void => {
    setWorking(true);
    setMessage('');
    action()
      .then(
        (result) => {
          setMessage(problems[result] ?? '');
        },
        () => {
          setMessage('Something went wrong.');
        },
      )
      .finally(() => {
        setWorking(false);
        refresh();
      });
  };

  if (!status) return <p>{message || 'Loading…'}</p>;
  const connectable = status.state !== 'not_configured' && status.state !== 'connected';
  const connected = status.state !== 'not_configured' && status.state !== 'disconnected';

  return (
    <section className="card" aria-labelledby="gmail-heading">
      <h3 id="gmail-heading">Gmail</h3>
      <p className={status.state === 'connected' ? 'dot good' : 'dot bad'}>{describe(status)}</p>
      {status.lastCheckedAt !== undefined && <p>Access last checked {new Date(status.lastCheckedAt).toLocaleString()}.</p>}
      {connectable && (
        <button type="button" className="primary" disabled={working} onClick={() => { run(window.assistant.gmailConnect); }}>
          {connected ? 'Reconnect' : 'Connect Gmail'}
        </button>
      )}{' '}
      {connected && (
        <button type="button" disabled={working} onClick={() => { run(window.assistant.gmailDisconnect); }}>
          Disconnect
        </button>
      )}
      {working && <p>Finish signing in using your browser…</p>}
      <p aria-live="polite">{message}</p>
    </section>
  );
}
