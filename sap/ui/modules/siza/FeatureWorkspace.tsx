import { useState } from 'react';
import { useSession } from '../../app/session.tsx';
import { useApi } from '../../app/api.ts';
import { Button, Field, Notice, Panel, Result } from '../../components/primitives.tsx';
import { features, featureInput, transitionAllowed } from '../../../shared/siza.ts';
import type { FeatureId, SizaRecord } from '../../../shared/siza.ts';
import { permits } from '../../../shared/identity.ts';

export function FeatureWorkspace() {
  const [selected, setSelected] = useState<FeatureId>('flags');
  return <section><h2>Siza applications</h2><div className="actions" aria-label="Siza applications">{features.map((f) =>
    <Button key={f.id} aria-pressed={selected === f.id} onClick={() => setSelected(f.id)}>{f.name}</Button>)}</div>
    <Feature key={selected} feature={selected} /></section>;
}
function Feature({ feature }: { feature: FeatureId }) {
  const definition = features.find((f) => f.id === feature)!;
  const { principal, token } = useSession();
  const { run, busy, error } = useApi();
  const [name, setName] = useState('');
  const [data, setData] = useState(JSON.stringify(definition.example, null, 2));
  const [items, setItems] = useState<SizaRecord[]>([]);
  const [message, setMessage] = useState('');
  const [result, setResult] = useState<unknown>(null);
  const [answers, setAnswers] = useState('[]');
  const [lesson, setLesson] = useState(0);
  const base = '/siza/features/' + feature;
  const writable = principal && permits(principal.role, 'write');
  async function refresh() { const value = await run<{ items: SizaRecord[] }>(base); if (value) setItems(value.items); }
  return <Panel title={definition.name}>
    <p>Native initial workflow · {definition.label}</p>
    <form onSubmit={async (e) => {
      e.preventDefault(); setMessage('');
      let input; try { input = featureInput(feature, { name, data: JSON.parse(data) }); } catch { input = null; }
      if (!input) { setMessage('Invalid name or feature data. Use the example format.'); return; }
      if (await run(base, input)) await refresh();
    }}>
      <Field label={definition.label + ' name'}><input required value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <Field label={definition.label + ' data'}><textarea value={data} onChange={(e) => setData(e.target.value)} /></Field>
      <div className="actions"><Button disabled={!writable || busy}>Create {definition.label.toLowerCase()}</Button>
      <Button type="button" disabled={!token || busy} onClick={refresh}>Refresh records</Button></div>
    </form>
    {feature === 'forma' && <Field label="Answers (JSON array)"><textarea value={answers} onChange={(e) => setAnswers(e.target.value)} /></Field>}
    {feature === 'lms' && <Field label="Lesson index (starts at 0)"><input type="number" min={0} value={lesson} onChange={(e) => setLesson(Number(e.target.value))} /></Field>}
    {items.map((item) => <article className="module-card" key={item.id}>
      <strong>{item.name}</strong><span>{item.state} · revision {item.revision}</span><Result value={item.data} />
      <div className="actions">{definition.states.filter((state) => transitionAllowed(feature, item.state, state)).map((state) =>
        <Button key={state} disabled={!writable || busy} onClick={async () => {
          if (await run(base + '/' + item.id + '/transition', { revision: item.revision, state })) await refresh();
        }}>{state}</Button>)}
      {feature === 'forma' && item.state === 'published' && <Button disabled={!token || busy} onClick={async () => {
        try { setResult(await run(base + '/' + item.id + '/submit', { answers: JSON.parse(answers) })); } catch { setMessage('Invalid answers JSON.'); }
      }}>Submit answers</Button>}
      {feature === 'forma' && writable && <Button disabled={busy} onClick={async () => setResult(await run(base + '/' + item.id + '/submissions'))}>View responses</Button>}
      {feature === 'lms' && item.state === 'published' && <Button disabled={!token || busy} onClick={async () => setResult(await run(base + '/' + item.id + '/learn', { lesson }))}>Complete lesson</Button>}</div>
    </article>)}
    {(message || error) && <Notice error>{message || error}</Notice>}<Result value={result} />
  </Panel>;
}
