import { useCallback, useEffect, useState } from 'react';
import type { ItemAction, ItemDetail } from '../../shared/api';
import { dueText, initials } from './format';
import { Badge, Icon, useToast } from './ui';

type Simple = Exclude<ItemAction['type'], 'snooze'>;

const CORRECTIONS: [Simple, string][] = [
  ['useful', 'Useful'],
  ['wrong', 'Wrong'],
  ['more_important', 'More important (+)'],
  ['less_important', 'Less important (-)'],
];
const SENDER: [Simple, string][] = [
  ['sender_important', 'Sender is usually important'],
  ['sender_low', 'Sender is usually unimportant'],
  ['sender_critical', 'Sender is always critical'],
];
const KEYS: Record<string, Simple> = { '+': 'more_important', '-': 'less_important', h: 'handled' };

export function Detail({ id, onBack, onChange }: { id: string; onBack: () => void; onChange: () => void }) {
  // Undefined while loading, null when the message is gone.
  const [detail, setDetail] = useState<ItemDetail | null>();
  const [until, setUntil] = useState('');
  const toast = useToast();

  const load = useCallback(() => {
    void window.assistant.itemDetail(id).then((found) => {
      setDetail(found ?? null);
    });
  }, [id]);
  useEffect(load, [load]);

  const act = useCallback(
    (action: ItemAction) => {
      void window.assistant.itemAct(id, action).then(() => {
        toast({ text: action.type === 'snooze' ? 'Snoozed.' : 'Saved.' });
        load();
        onChange();
      });
    },
    [id, load, onChange, toast],
  );

  const snooze = useCallback(
    (time: number) => {
      if (time > Date.now()) act({ type: 'snooze', until: time });
    },
    [act],
  );

  useEffect(() => {
    const press = (event: KeyboardEvent): void => {
      if (event.ctrlKey || event.altKey || event.metaKey) return;
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) return;
      const type = KEYS[event.key];
      if (type) act({ type });
      if (event.key === 's') snooze(Date.now() + 3_600_000);
    };
    window.addEventListener('keydown', press);
    return () => {
      window.removeEventListener('keydown', press);
    };
  }, [act, snooze]);

  const item = detail?.item;
  const back = (
    <button type="button" className="link back" onClick={onBack}>
      <Icon name="back" /> Back
    </button>
  );
  if (detail === undefined) return <section className="detail">{back}</section>;
  if (!detail || !item) {
    return (
      <section className="detail">
        {back}
        <p>This message is no longer stored.</p>
      </section>
    );
  }
  const name = item.senderName || item.sender;
  return (
    <section className="detail" aria-labelledby="detail-heading">
      {back}
      <h2 id="detail-heading">{item.subject || '(no subject)'}</h2>
      <div className="sender">
        <span className="avatar" aria-hidden="true">
          {initials(name)}
        </span>
        <p>
          <strong>{item.senderName}</strong> &lt;{item.sender}&gt;
          <br />
          <time className="quiet">{new Date(item.receivedAt).toLocaleString()}</time>
        </p>
      </div>
      <div className="actions">
        <button
          type="button"
          className="primary"
          onClick={() => { act({ type: item.handledAt ? 'reopen' : 'handled' }); }}
        >
          <Icon name="check" /> {item.handledAt ? 'Reopen' : 'Mark handled (h)'}
        </button>
        {detail.url && (
          <a className="button" href={detail.url} target="_blank" rel="noreferrer">
            <Icon name="open" /> Open in Gmail
          </a>
        )}
      </div>

      <div className={`verdict ${item.level}`}>
        <p className="tags">
          <Badge level={item.level} />
          <span className="quiet">
            {item.userLevel ? 'You set this level.' : `The assistant ranked this with ${item.confidence} confidence.`}
          </span>
        </p>
        <p>{item.rationale}</p>
        {item.evidence && <blockquote>{item.evidence}</blockquote>}
        {item.dueDate && (
          <p>
            <strong>{dueText(item.dueDate)}</strong> ({item.dueBasis})
          </p>
        )}
      </div>

      {item.deliverable && (
        <>
          <h3>Prepare a {item.deliverable}</h3>
          <p>{item.prepSummary}</p>
          <p>
            <strong>Next step:</strong> {item.nextStep}
          </p>
          <button type="button" onClick={() => { act({ type: 'not_a_task' }); }}>
            Not a task
          </button>
        </>
      )}

      <h3>Is the ranking right?</h3>
      <div className="actions">
        {CORRECTIONS.map(([type, label]) => (
          <button key={type} type="button" onClick={() => { act({ type }); }}>
            {label}
          </button>
        ))}
      </div>
      <div className="actions">
        {SENDER.map(([type, label]) => (
          <button key={type} type="button" onClick={() => { act({ type }); }}>
            {label}
          </button>
        ))}
      </div>

      <h3>Snooze</h3>
      <div className="actions">
        <button type="button" onClick={() => { snooze(Date.now() + 3_600_000); }}>
          1 hour (s)
        </button>
        <button
          type="button"
          onClick={() => void window.assistant.settingsGet().then((view) => { snooze(view.tomorrow); })}
        >
          Until tomorrow morning
        </button>
      </div>
      <div className="actions">
        <label>
          Until <input type="datetime-local" value={until} onChange={(e) => { setUntil(e.target.value); }} />
        </label>
        <button type="button" disabled={!until} onClick={() => { snooze(new Date(until).getTime()); }}>
          Snooze until then
        </button>
      </div>
      {item.snoozedUntil && item.snoozedUntil > Date.now() && (
        <p>Snoozed until {new Date(item.snoozedUntil).toLocaleString()}.</p>
      )}

      <details>
        <summary>History</summary>
        <ul className="history">
          {detail.events.map((event, index) => (
            <li key={index}>
              <time className="quiet">{new Date(event.time).toLocaleString()}</time> {event.type}
              {event.reason && ` (${event.reason})`}
            </li>
          ))}
        </ul>
      </details>
      <p className="quiet keys">
        Keys: <kbd>j</kbd> <kbd>k</kbd> next and previous, <kbd>/</kbd> search, <kbd>Esc</kbd> close.
      </p>
    </section>
  );
}
