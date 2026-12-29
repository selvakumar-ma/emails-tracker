import { useCallback, useEffect, useState } from 'react';
import type { ItemAction, ItemDetail } from '../shared/api';
import { Badge } from './Views';

type Simple = Exclude<ItemAction['type'], 'snooze'>;

const CORRECTIONS: [Simple, string][] = [
  ['useful', 'Useful'],
  ['wrong', 'Wrong'],
  ['more_important', 'More important (+)'],
  ['less_important', 'Less important (-)'],
  ['sender_important', 'Sender is usually important'],
  ['sender_low', 'Sender is usually unimportant'],
  ['sender_critical', 'Sender is always critical'],
];
const KEYS: Record<string, Simple> = { '+': 'more_important', '-': 'less_important', h: 'handled' };

export function Detail({ id, onBack, onChange }: { id: string; onBack: () => void; onChange: () => void }) {
  const [detail, setDetail] = useState<ItemDetail>();
  const [message, setMessage] = useState('');
  const [until, setUntil] = useState('');

  const load = useCallback(() => {
    void window.assistant.itemDetail(id).then(setDetail);
  }, [id]);
  useEffect(load, [load]);

  const act = useCallback(
    (action: ItemAction) => {
      void window.assistant.itemAct(id, action).then(() => {
        setMessage('Saved.');
        load();
        onChange();
      });
    },
    [id, load, onChange],
  );

  const snooze = useCallback(
    (time: number) => {
      if (time > Date.now()) act({ type: 'snooze', until: time });
    },
    [act],
  );

  useEffect(() => {
    const press = (event: KeyboardEvent): void => {
      if (event.ctrlKey || event.altKey || event.metaKey || event.target instanceof HTMLInputElement) return;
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
  return (
    <section>
      <button type="button" onClick={onBack}>
        Back
      </button>
      {!detail || !item ? (
        <p>This message is no longer stored.</p>
      ) : (
        <>
          <h2>{item.subject || '(no subject)'}</h2>
          <p>
            {item.senderName} &lt;{item.sender}&gt; · {new Date(item.receivedAt).toLocaleString()}
          </p>
          <p>
            <Badge level={item.level} />{' '}
            {item.userLevel ? 'You set this level.' : `The assistant ranked this with ${item.confidence} confidence.`}
          </p>
          <h3>Why</h3>
          <p>{item.rationale}</p>
          {item.evidence && <blockquote>{item.evidence}</blockquote>}
          {item.dueDate && (
            <p>
              Due {item.dueDate} ({item.dueBasis}).
            </p>
          )}
          {item.deliverable && (
            <p>
              Prepare: {item.deliverable}. {item.prepSummary} Next step: {item.nextStep}.
            </p>
          )}
          <p>
            <a href={detail.url} target="_blank" rel="noreferrer">
              Open in Gmail
            </a>
          </p>
          <h3>Correct it</h3>
          {CORRECTIONS.map(([type, label]) => (
            <button key={type} type="button" onClick={() => { act({ type }); }}>
              {label}
            </button>
          ))}
          {item.deliverable && (
            <button type="button" onClick={() => { act({ type: 'not_a_task' }); }}>
              Not a task
            </button>
          )}
          <h3>Later</h3>
          <button type="button" onClick={() => { act({ type: item.handledAt ? 'reopen' : 'handled' }); }}>
            {item.handledAt ? 'Reopen' : 'Mark handled (h)'}
          </button>
          <button type="button" onClick={() => { snooze(Date.now() + 3_600_000); }}>
            Snooze 1 hour (s)
          </button>
          <button
            type="button"
            onClick={() => void window.assistant.settingsGet().then((view) => { snooze(view.tomorrow); })}
          >
            Until tomorrow morning
          </button>
          <label>
            Until <input type="datetime-local" value={until} onChange={(e) => { setUntil(e.target.value); }} />
          </label>
          <button type="button" disabled={!until} onClick={() => { snooze(new Date(until).getTime()); }}>
            Snooze
          </button>
          {item.snoozedUntil && item.snoozedUntil > Date.now() && (
            <p>Snoozed until {new Date(item.snoozedUntil).toLocaleString()}.</p>
          )}
          <p aria-live="polite">{message}</p>
          <details>
            <summary>History</summary>
            <ul>
              {detail.events.map((event, index) => (
                <li key={index}>
                  {new Date(event.time).toLocaleString()}: {event.type}
                  {event.reason && ` (${event.reason})`}
                </li>
              ))}
            </ul>
          </details>
        </>
      )}
    </section>
  );
}
