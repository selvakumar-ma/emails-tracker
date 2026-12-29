import { useEffect, useState } from 'react';
import type { ClassifyStatus, Item, Level, SyncStatus } from '../shared/api';

const LEVELS: Level[] = ['critical', 'high', 'uncertain', 'normal', 'low'];
const PAGE = 100;

export function Badge({ level }: { level: Level }) {
  return <span className={`badge ${level}`}>{level.toUpperCase()}</span>;
}

type Open = (id: string) => void;
/** Not handled, and not waiting out a snooze. */
const active = (item: Item): boolean => !item.handledAt && (item.snoozedUntil ?? 0) <= Date.now();

function List({ items, onOpen }: { items: Item[]; onOpen: Open }) {
  if (items.length === 0) return <p>Nothing here.</p>;
  return (
    <ul className="items">
      {items.map((item) => (
        <li key={item.id}>
          <button
            type="button"
            className="row"
            onClick={() => {
              onOpen(item.id);
            }}
          >
            <Badge level={item.level} /> <strong>{item.subject || '(no subject)'}</strong>
            <br />
            {item.senderName ?? item.sender} · {new Date(item.receivedAt).toLocaleString()}
            {item.dueDate && ` · due ${item.dueDate} (${item.dueBasis})`}
            <br />
            {item.rationale}
          </button>
        </li>
      ))}
    </ul>
  );
}

/** What needs attention now. It also serves as the daily digest. */
export function Today({ items, onOpen }: { items: Item[]; onOpen: Open }) {
  const [sync, setSync] = useState<SyncStatus>();
  const [ranking, setRanking] = useState<ClassifyStatus>();
  const [alertsFailed, setAlertsFailed] = useState(false);
  useEffect(() => {
    void window.assistant.syncStatus().then(setSync);
    void window.assistant.classifyStatus().then(setRanking);
    void window.assistant.settingsGet().then((view) => {
      setAlertsFailed(view.alertsFailed);
    });
  }, [items]);

  const open = items.filter(active);
  const of = (level: Level): Item[] => open.filter((item) => item.level === level);
  const urgent = [...of('critical'), ...of('high')].slice(0, 25);
  const tasks = open.filter((item) => item.deliverable);
  return (
    <section aria-labelledby="today-heading">
      <h2 id="today-heading">Today</h2>
      {alertsFailed && <p className="banner">Windows did not show the last alert. Check notification settings.</p>}
      <p>
        {of('critical').length} critical · {of('high').length} high · {tasks.length} to prepare ·{' '}
        {of('uncertain').length} to check · {of('normal').length} normal · {of('low').length} low
      </p>
      <p>
        {sync?.lastSyncAt ? `Mail checked ${new Date(sync.lastSyncAt).toLocaleString()}.` : 'Mail not checked yet.'}{' '}
        {ranking && ranking.waiting > 0 ? `${String(ranking.waiting)} waiting to be ranked.` : ''}
        {ranking?.problem ? ' Ranking is paused: see Settings.' : ''}
        {sync?.problem ? ' Gmail cannot be read right now.' : ''}
      </p>
      <h3>Needs attention</h3>
      <List items={urgent} onOpen={onOpen} />
      <h3>To check</h3>
      <List items={of('uncertain').slice(0, 10)} onOpen={onOpen} />
    </section>
  );
}

export function Mail({ items, onOpen }: { items: Item[]; onOpen: Open }) {
  const [level, setLevel] = useState('');
  const [text, setText] = useState('');
  const [from, setFrom] = useState('');
  const [type, setType] = useState('');
  const [handled, setHandled] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const wanted = text.trim().toLowerCase();
  const found = items.filter(
    (item) =>
      (handled || !item.handledAt) &&
      (!level || item.level === level) &&
      (!type || item.deliverable === type) &&
      (!from || item.receivedAt >= new Date(`${from}T00:00`).getTime()) &&
      (!wanted || `${item.sender} ${item.senderName ?? ''} ${item.subject}`.toLowerCase().includes(wanted)),
  );
  return (
    <section aria-labelledby="mail-heading">
      <h2 id="mail-heading">Mail</h2>
      <div className="filters">
        <label>
          Level{' '}
          <select value={level} onChange={(e) => { setLevel(e.target.value); }}>
            <option value="">all</option>
            {LEVELS.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
        <label>
          Sender or subject <input value={text} onChange={(e) => { setText(e.target.value); }} />
        </label>
        <label>
          Since <input type="date" value={from} onChange={(e) => { setFrom(e.target.value); }} />
        </label>
        <label>
          Deliverable{' '}
          <select value={type} onChange={(e) => { setType(e.target.value); }}>
            <option value="">any</option>
            {['document', 'spreadsheet', 'presentation', 'other'].map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
        <label>
          <input type="checkbox" checked={handled} onChange={(e) => { setHandled(e.target.checked); }} /> Show handled
        </label>
      </div>
      <p>{found.length} messages.</p>
      <List items={found.slice(0, shown)} onOpen={onOpen} />
      {found.length > shown && (
        <button type="button" onClick={() => { setShown(shown + PAGE); }}>
          Show more
        </button>
      )}
    </section>
  );
}

export function Preparation({ items, onOpen, onChange }: { items: Item[]; onOpen: Open; onChange: () => void }) {
  const tasks = items
    .filter((item) => item.deliverable && !item.handledAt)
    .sort((a, b) => (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999'));
  return (
    <section aria-labelledby="prep-heading">
      <h2 id="prep-heading">Preparation</h2>
      {tasks.length === 0 && <p>Nothing to prepare.</p>}
      {tasks.map((item) => (
        <article key={item.id}>
          <h3>{item.subject || '(no subject)'}</h3>
          <p>
            {item.deliverable} · {item.dueDate ? `due ${item.dueDate} (${item.dueBasis})` : 'no deadline stated'} ·{' '}
            {item.senderName ?? item.sender}
          </p>
          <p>{item.prepSummary}</p>
          <blockquote>{item.prepExcerpt}</blockquote>
          <p>Next step: {item.nextStep}</p>
          <button type="button" onClick={() => { onOpen(item.id); }}>
            Details
          </button>{' '}
          <button
            type="button"
            onClick={() => void window.assistant.itemAct(item.id, { type: 'not_a_task' }).then(onChange)}
          >
            Not a task
          </button>
        </article>
      ))}
    </section>
  );
}
