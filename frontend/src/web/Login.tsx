import { useState } from 'react';
import { signIn } from './httpApi';

export function Login({ server, onDone }: { server: string; onDone: () => void }) {
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [working, setWorking] = useState(false);
  return (
    <main className="login">
      <form
        className="card"
        onSubmit={(event) => {
          event.preventDefault();
          setWorking(true);
          setMessage('');
          void signIn(server, password).then((problem) => {
            setWorking(false);
            if (problem) setMessage(problem);
            else onDone();
          });
        }}
      >
        <h1>Gmail Office Assistant</h1>
        <p className="quiet">Demo with sample mail. No real mailbox is connected.</p>
        <label>
          Password{' '}
          <input
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(event) => {
              setPassword(event.target.value);
            }}
          />
        </label>
        <button type="submit" className="primary" disabled={working}>
          {working ? 'Signing in…' : 'Sign in'}
        </button>
        {working && <p className="quiet">The first sign-in can take a minute while the server starts.</p>}
        <p role="alert">{message}</p>
      </form>
    </main>
  );
}
