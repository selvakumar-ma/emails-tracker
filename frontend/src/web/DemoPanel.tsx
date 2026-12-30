import { resetDemo, signOut } from './httpApi';

export function DemoPanel() {
  return (
    <section className="card" aria-labelledby="demo-heading">
      <h3 id="demo-heading">Demo mailbox</h3>
      <p>
        This web version shows invented mail with prepared rankings. The desktop app connects to Gmail and ranks mail
        with a model on your own PC.
      </p>
      <p>Everyone signed in to this demo shares the same data.</p>
      <button type="button" onClick={() => void resetDemo(import.meta.env.VITE_API_URL ?? '')}>
        Reset demo
      </button>{' '}
      <button type="button" onClick={signOut}>
        Sign out
      </button>
    </section>
  );
}
