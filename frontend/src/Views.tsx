import { Fragment, useState } from 'react';
import type { Item, ItemAction, Level } from '../../shared/api';
import { dayLabel, dueGroup, dueText, initials, shortTime, type DueGroup } from './format';
import { Badge, Empty, Icon, LEVEL_NAMES, LEVELS, useToast } from './ui';

const PAGE = 100;

/** Not handled, and not waiting out a snooze. */
export const active = (item: Item): boolean => !item.handledAt && (item.snoozedUntil ?? 0) <= Date.now();

interface ListProps {
  selected: string | undefined;
  onOpen: (id: string) => void;
  onChange: () => void;
}

const nameOf = (item: Item): string => item.senderName || item.sender;

function Due({ item }: { item: Item }) {
  if (!item.dueDate) return null;
  return (
    <span className={`chip due-${dueGroup(item.dueDate)}`}>
      {dueText(item.dueDate)} ({item.dueBasis})
    </span>
  );
}

function Row({ item, selected, onOpen, onChange }: ListProps & { item: Item }) {
  const toast = useToast();
  const act = (action: ItemAction): Promise<void> => window.assistant.itemAct(item.id, action).then(onChange);
  return (
    <li className={`item ${item.level}${item.handledAt ? ' done' : ''}`}>
      <button
        type="button"
        className="row"
        aria-current={selected === item.id}
        onClick={() => {
          onOpen(item.id);
        }}
      >
        <span className="avatar" aria-hidden="true">
          {initials(nameOf(item))}
        </span>
        <span className="from">{nameOf(item)}</span>
        <time>{shortTime(item.receivedAt)}</time>
        <span className="subject">{item.subject || '(no subject)'}</span>
        <span className="why">{item.rationale}</span>
        <span className="tags">
          <Badge level={item.level} />
          <Due item={item} />
          {item.deliverable && <span className="chip">Prepare {item.deliverable}</span>}
        </span>
      </button>
      {!item.handledAt && (
        <span className="quick">
          <button
            type="button"
            title="Mark handled"
            aria-label={`Mark handled: ${item.subject}`}
            onClick={() =>
              void act({ type: 'handled' }).then(() => {
                toast({ text: 'Marked handled.', undo: () => void act({ type: 'reopen' }) });
              })
            }
          >
            <Icon name="check" />
          </button>
          <button
            type="button"
            title="Snooze 1 hour"
            aria-label={`Snooze 1 hour: ${item.subject}`}
            onClick={() =>
              void act({ type: 'snooze', until: Date.now() + 3_600_000 }).then(() => {
                toast({ text: 'Snoozed for 1 hour.' });
              })
            }
          >
            <Icon name="clock" />
          </button>
        </span>
      )}
    </li>
  );
}

function List({ items, ...props }: ListProps & { items: Item[] }) {
  return (
    <ul className="items">
      {items.map((item) => (
        <Row key={item.id} item={item} {...props} />
      ))}
    </ul>
  );
}

/** What needs attention now. It also serves as the daily digest. */
export function Today({ items, onLevel, ...props }: ListProps & { items: Item[]; onLevel: (level: Level) => void }) {
  const open = items.filter(active);
  const of = (level: Level): Item[] => open.filter((item) => item.level === level);
  const urgent = [...of('critical'), ...of('high')].slice(0, 25);
  const unsure = of('uncertain').slice(0, 10);
  const tasks = open.filter((item) => item.deliverable).length;
  const headline =
    urgent.length === 0
      ? 'Nothing urgent right now.'
      : urgent.length === 1
        ? '1 message needs you.'
        : `${String(urgent.length)} messages need you.`;
  return (
    <section aria-labelledby="today-heading">
      <header>
        <h2 id="today-heading">Today</h2>
        <p className="lead">{headline}</p>
      </header>
      {open.length > 0 && (
        <div className="priority">
          <div className="bar" aria-hidden="true">
            {LEVELS.map((level) => (
              <i key={level} className={level} style={{ flexGrow: of(level).length }} />
            ))}
          </div>
          <div className="legend">
            {LEVELS.map((level) => (
              <button
                key={level}
                type="button"
                className={level}
                onClick={() => {
                  onLevel(level);
                }}
              >
                <strong>{of(level).length}</strong> {LEVEL_NAMES[level]}
              </button>
            ))}
          </div>
          {tasks > 0 && <p className="quiet">{tasks} of these need something prepared.</p>}
        </div>
      )}
      {urgent.length > 0 && (
        <>
          <h3>Needs attention</h3>
          <List items={urgent} {...props} />
        </>
      )}
      {unsure.length > 0 && (
        <>
          <h3>To check</h3>
          <List items={unsure} {...props} />
        </>
      )}
      {urgent.length === 0 && unsure.length === 0 && (
        <Empty title="You are up to date">New mail that matters will show here.</Empty>
      )}
    </section>
  );
}

export interface Filters {
  level: Level | '';
  text: string;
  from: string;
  type: string;
  handled: boolean;
}
export const NO_FILTERS: Filters = { level: '', text: '', from: '', type: '', handled: false };

export function Mail({
  items,
  filters,
  onFilters,
  ...props
}: ListProps & { items: Item[]; filters: Filters; onFilters: (filters: Filters) => void }) {
  const [shown, setShown] = useState(PAGE);
  const { level, text, from, type, handled } = filters;
  const set = (change: Partial<Filters>): void => {
    onFilters({ ...filters, ...change });
    setShown(PAGE);
  };
  const wanted = text.trim().toLowerCase();
  const matching = items.filter(
    (item) =>
      (handled || !item.handledAt) &&
      (!type || item.deliverable === type) &&
      (!from || item.receivedAt >= new Date(`${from}T00:00`).getTime()) &&
      (!wanted || `${item.sender} ${item.senderName ?? ''} ${item.subject}`.toLowerCase().includes(wanted)),
  );
  const found = matching.filter((item) => !level || item.level === level);
  const page = found.slice(0, shown);
  const filtered = level || text || from || type;
  return (
    <section aria-labelledby="mail-heading">
      <header>
        <h2 id="mail-heading">Mail</h2>
        <p className="quiet">{found.length === 1 ? '1 message' : `${String(found.length)} messages`}</p>
      </header>
      <div className="search">
        <Icon name="search" />
        <input
          id="search"
          type="search"
          aria-label="Search sender or subject"
          placeholder="Search sender or subject"
          value={text}
          onChange={(e) => { set({ text: e.target.value }); }}
        />
      </div>
      <div className="chips" role="group" aria-label="Level">
        <button type="button" aria-pressed={!level} onClick={() => { set({ level: '' }); }}>
          All {matching.length}
        </button>
        {LEVELS.map((name) => (
          <button
            key={name}
            type="button"
            className={name}
            aria-pressed={level === name}
            onClick={() => { set({ level: level === name ? '' : name }); }}
          >
            {LEVEL_NAMES[name]} {matching.filter((item) => item.level === name).length}
          </button>
        ))}
      </div>
      <div className="filters">
        <label>
          Since <input type="date" value={from} onChange={(e) => { set({ from: e.target.value }); }} />
        </label>
        <label>
          Deliverable{' '}
          <select value={type} onChange={(e) => { set({ type: e.target.value }); }}>
            <option value="">any</option>
            {['document', 'spreadsheet', 'presentation', 'other'].map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
        <label>
          <input type="checkbox" checked={handled} onChange={(e) => { set({ handled: e.target.checked }); }} /> Show
          handled
        </label>
        {filtered && (
          <button type="button" className="link" onClick={() => { set({ ...NO_FILTERS, handled }); }}>
            Clear filters
          </button>
        )}
      </div>
      {page.length === 0 ? (
        <Empty title="No messages to show">
          {filtered ? 'Clear the filters to see everything.' : 'Mail appears here after it is checked and ranked.'}
        </Empty>
      ) : (
        <ul className="items">
          {page.map((item, index) => {
            const day = dayLabel(item.receivedAt);
            const before = page[index - 1];
            return (
              <Fragment key={item.id}>
                {(!before || dayLabel(before.receivedAt) !== day) && <li className="day">{day}</li>}
                <Row item={item} {...props} />
              </Fragment>
            );
          })}
        </ul>
      )}
      {found.length > shown && (
        <button type="button" onClick={() => { setShown(shown + PAGE); }}>
          Show more
        </button>
      )}
    </section>
  );
}

const GROUPS: [DueGroup, string][] = [
  ['overdue', 'Overdue'],
  ['soon', 'Next 7 days'],
  ['later', 'Later'],
  ['none', 'No deadline stated'],
];

export function Preparation({ items, selected, onOpen, onChange }: ListProps & { items: Item[] }) {
  const toast = useToast();
  const tasks = items
    .filter((item) => item.deliverable && !item.handledAt)
    .sort((a, b) => (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999'));
  return (
    <section aria-labelledby="prep-heading">
      <header>
        <h2 id="prep-heading">Preparation</h2>
        <p className="quiet">Work your mail asks you to produce, soonest first.</p>
      </header>
      {tasks.length === 0 && (
        <Empty title="Nothing to prepare">Requests for documents, spreadsheets and slides will show here.</Empty>
      )}
      {GROUPS.map(([group, title]) => {
        const within = tasks.filter((item) => dueGroup(item.dueDate) === group);
        if (within.length === 0) return null;
        return (
          <Fragment key={group}>
            <h3 className={`due-${group}`}>{title}</h3>
            {within.map((item) => (
              <article key={item.id} className={selected === item.id ? 'task current' : 'task'}>
                <p className="tags">
                  <span className="chip kind">{item.deliverable}</span>
                  <Due item={item} />
                </p>
                <h4>{item.subject || '(no subject)'}</h4>
                <p className="quiet">From {nameOf(item)}</p>
                <p>{item.prepSummary}</p>
                <blockquote>{item.prepExcerpt}</blockquote>
                <p>
                  <strong>Next step:</strong> {item.nextStep}
                </p>
                <p className="actions">
                  <button type="button" className="primary" onClick={() => { onOpen(item.id); }}>
                    Details
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void window.assistant.itemAct(item.id, { type: 'not_a_task' }).then(() => {
                        onChange();
                        toast({ text: 'Removed from preparation.' });
                      })
                    }
                  >
                    Not a task
                  </button>
                </p>
              </article>
            ))}
          </Fragment>
        );
      })}
    </section>
  );
}
