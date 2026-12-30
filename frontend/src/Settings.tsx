import { useCallback, useEffect, useState } from 'react';
import type { Preferences, Proposal, RuleEffect, SenderRule, SettingsView } from '../../shared/api';
import { ClassifyPanel } from './ClassifyPanel';
import { GmailPanel } from './GmailPanel';
import { SyncPanel } from './SyncPanel';
import { useToast } from './ui';
import { isDemo } from './web/demo';
import { DemoPanel } from './web/DemoPanel';

const EFFECTS: Record<RuleEffect, string> = {
  at_least_high: 'at least High',
  at_most_low: 'Low',
  always_critical: 'always Critical',
};

export function Settings() {
  const toast = useToast();
  // A restore changes what the form and the rule list show, so they are reloaded.
  const [restored, setRestored] = useState(0);
  return (
    <section className="settings" aria-labelledby="settings-heading">
      <header>
        <h2 id="settings-heading">Settings</h2>
        <p className="quiet">The assistant can only read your mail. It cannot send, delete or change anything.</p>
      </header>
      {isDemo ? (
        <DemoPanel />
      ) : (
        <>
          <GmailPanel />
          <SyncPanel />
          <ClassifyPanel />
        </>
      )}
      <PreferenceForm key={`form-${String(restored)}`} />
      <Rules key={`rules-${String(restored)}`} />
      {!isDemo && (
        <section className="card" aria-labelledby="delete-heading">
          <h3 id="delete-heading">Your data</h3>
          <button type="button" onClick={() => void window.assistant.backupSave().then((text) => { toast({ text }); })}>
            Back up rules and settings
          </button>
          <button
            type="button"
            onClick={() =>
              void window.assistant.backupRestore().then((text) => {
                toast({ text });
                setRestored(restored + 1);
              })
            }
          >
            Restore from backup
          </button>
          <button type="button" className="danger" onClick={() => void window.assistant.dataDelete()}>
            Delete all data
          </button>
        </section>
      )}
    </section>
  );
}

const TOGGLES: [keyof Preferences, string][] = [
  ['alertCritical', 'Desktop alert for Critical'],
  ['alertHigh', 'Desktop alert for High'],
  ['criticalBreaksQuiet', 'Critical alerts may break quiet hours'],
  ['startAtLogin', 'Start when I sign in to Windows'],
];
const TIMES: [keyof Preferences, string][] = [
  ['quietStart', 'Quiet hours from'],
  ['quietEnd', 'Quiet hours to'],
  ['digestTime', 'Daily digest at'],
];
const NUMBERS: [keyof Preferences, string, number, number][] = [
  ['snippetLength', 'Preview characters in alerts (0 = subject only)', 0, 200],
  ['historyDays', 'Days of mail in a first scan', 0, 30],
  ['retentionDays', 'Keep mail data for (days)', 1, 365],
];

function PreferenceForm() {
  const [view, setView] = useState<SettingsView>();
  const toast = useToast();
  useEffect(() => {
    void window.assistant.settingsGet().then(setView);
  }, []);
  if (!view) return null;
  const { values } = view;
  const set = (key: keyof Preferences, value: string | number | boolean): void => {
    setView({ ...view, values: { ...values, [key]: value } });
  };
  return (
    <form
      className="card"
      aria-labelledby="alerts-heading"
      onSubmit={(event) => {
        event.preventDefault();
        void window.assistant.settingsSave(values).then((ok) => {
          toast({ text: ok ? 'Saved.' : 'Not saved. Check the values.' });
        });
      }}
    >
      <h3 id="alerts-heading">Alerts and storage</h3>
      <p>
        {isDemo
          ? 'Desktop alerts work only in the desktop app. Settings saved here change no alerts.'
          : 'Alerts appear while the app runs, including in the system tray. They show sender and subject, never the message body.'}
      </p>
      {TOGGLES.filter(([key]) => !isDemo || key !== 'startAtLogin').map(([key, label]) => (
        <label key={key} className="switch">
          {label}
          <input type="checkbox" checked={Boolean(values[key])} onChange={(e) => { set(key, e.target.checked); }} />
        </label>
      ))}
      {!isDemo && !view.installed && <p>Starting with Windows takes effect only in the installed app.</p>}
      {TIMES.map(([key, label]) => (
        <label key={key}>
          {label} <input type="time" value={String(values[key])} onChange={(e) => { set(key, e.target.value); }} />
        </label>
      ))}
      <label>
        Time zone <input value={values.timeZone} onChange={(e) => { set('timeZone', e.target.value); }} />
      </label>
      {NUMBERS.map(([key, label, min, max]) => (
        <label key={key}>
          {label}{' '}
          <input
            type="number"
            min={min}
            max={max}
            value={Number(values[key])}
            onChange={(e) => { set(key, Number(e.target.value)); }}
          />
        </label>
      ))}
      <button type="submit" className="primary">
        Save
      </button>
    </form>
  );
}

function Rules() {
  const [data, setData] = useState<{ rules: SenderRule[]; proposals: Proposal[] }>();
  const load = useCallback(() => {
    void window.assistant.rulesList().then(setData);
  }, []);
  useEffect(load, [load]);
  if (!data) return null;
  return (
    <section className="card" aria-labelledby="rules-heading">
      <h3 id="rules-heading">Sender rules</h3>
      {data.rules.length === 0 && <p>No rules yet. Add one from a message.</p>}
      <ul className="rules">
        {data.rules.map((rule) => (
          <li key={rule.id}>
            {rule.sender}: {EFFECTS[rule.effect]}. Added {new Date(rule.createdAt).toLocaleDateString()}, applied to{' '}
            {rule.affected} messages.{' '}
            <button type="button" onClick={() => void window.assistant.ruleRemove(rule.id).then(load)}>
              Remove
            </button>
          </li>
        ))}
      </ul>
      {data.proposals.map((proposal) => (
        <p key={proposal.sender}>
          You corrected {proposal.sender} {proposal.count} times. Make it {EFFECTS[proposal.effect]} from now on?{' '}
          <button
            type="button"
            onClick={() => void window.assistant.ruleSet(proposal.sender, proposal.effect).then(load)}
          >
            Yes
          </button>
        </p>
      ))}
      <button type="button" onClick={() => void window.assistant.rulesReset().then(load)}>
        Reset rules and corrections
      </button>
    </section>
  );
}
