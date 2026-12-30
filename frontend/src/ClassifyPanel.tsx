import { useCallback, useEffect, useState } from 'react';
import type {
  ClassifyProblem,
  ClassifyStatus,
  EvaluationResult,
  LabelCandidate,
  LabelLevel,
} from '../../shared/api';

const problems: Record<ClassifyProblem, string> = {
  ollama_unreachable: 'Ollama is not running. Start it, and ranking will continue.',
  no_model: 'No local model is installed in Ollama.',
  model_failed: 'The model keeps failing. It will be tried again shortly.',
  mail_unavailable: 'Gmail cannot be read right now. Ranking will continue later.',
};
const LABELS: LabelLevel[] = ['critical', 'high', 'normal', 'low'];
const percent = (value: number | null): string => (value === null ? '–' : `${String(Math.round(value * 100))}%`);

export function ClassifyPanel() {
  const [status, setStatus] = useState<ClassifyStatus>();

  const refresh = useCallback(() => {
    window.assistant.classifyStatus().then(setStatus, () => {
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
    <section className="card" aria-labelledby="rank-heading">
      <h3 id="rank-heading">Ranking</h3>
      {status.models.length > 0 && (
        <label>
          Model{' '}
          <select
            value={status.model ?? ''}
            onChange={(event) => void window.assistant.classifyModel(event.target.value).then(refresh)}
          >
            {status.models.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
      )}
      <p>
        {status.waiting} waiting. {status.running && status.waiting > 0 ? 'Ranking…' : ''}
      </p>
      {status.problem && <p className="banner">{problems[status.problem]}</p>}
      {status.exposed && (
        <p className="banner">Warning: Ollama can be reached from your network and has no password. Turn off network access in Ollama.</p>
      )}
      <Labelling />
    </section>
  );
}

function Labelling() {
  const [candidate, setCandidate] = useState<LabelCandidate>();
  const [results, setResults] = useState<EvaluationResult[]>([]);

  const next = useCallback(() => {
    void window.assistant.labelNext().then(setCandidate);
    void window.assistant.labelResults().then(setResults);
  }, []);
  const message = candidate?.message;

  return (
    <details
      onToggle={(event) => {
        if (event.currentTarget.open) next();
      }}
    >
      <summary>Check the model’s accuracy</summary>
      <p>Choose the level you would give. The model’s answer is hidden so it does not sway you.</p>
      <p>{candidate?.labelled ?? 0} labelled. Aim for 100.</p>
      <progress max={100} value={candidate?.labelled ?? 0} aria-label="Labelled messages" />
      {message && (
        <>
          <p>
            <strong>{message.subject || '(no subject)'}</strong>
            <br />
            {message.sender}, {new Date(message.receivedAt).toLocaleString()}
          </p>
          {LABELS.map((level) => (
            <button
              key={level}
              type="button"
              onClick={() => void window.assistant.labelSave(message.id, level).then(next)}
            >
              {level}
            </button>
          ))}{' '}
          <button type="button" onClick={next}>
            Skip
          </button>
        </>
      )}
      {results.map((result) => (
        <div key={`${result.model} ${result.prompt}`}>
          <h3>{result.model}</h3>
          <p>
            {result.correct} of {result.count} match. Critical false alarms: {result.criticalFalseAlarms}.
          </p>
          <p>
            {result.levels
              .map((l) => `${l.level}: precision ${percent(l.precision)}, recall ${percent(l.recall)}`)
              .join('; ')}
          </p>
        </div>
      ))}
    </details>
  );
}
