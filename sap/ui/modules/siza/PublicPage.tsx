import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Button, Field, Notice, Panel } from '../../components/primitives.tsx';

interface Publication { name: string; feature: string; revision: number; content: string | string[] }
export default function PublicPage() {
  const { tenant, feature, id } = useParams();
  const [publication, setPublication] = useState<Publication | null>(null);
  const [answers, setAnswers] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const path = '/api/public/siza/' + [tenant, feature, id].map(x => encodeURIComponent(x ?? '')).join('/');
  useEffect(() => {
    const controller = new AbortController();
    setPublication(null); setError(''); setSent(false);
    void fetch(path, { signal: controller.signal }).then(async res => {
      if (!res.ok) throw Error('Publication unavailable');
      const item = await res.json() as Publication;
      setPublication(item);
      setAnswers(Array.isArray(item.content) ? item.content.map(() => '') : []);
    }).catch(e => { if (!controller.signal.aborted) setError(e.message); });
    return () => controller.abort();
  }, [path]);
  if (!publication) return <Notice error={!!error}>{error || 'Loading publication…'}</Notice>;
  return <main className="main"><Panel title={publication.name}>
    {publication.feature === 'forma' && Array.isArray(publication.content) ?
      sent ? <Notice>Response submitted.</Notice> : <form onSubmit={async e => {
        e.preventDefault(); setBusy(true); setError('');
        try {
          const response = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ answers, revision: publication.revision }) });
          if (!response.ok) throw Error('Submission unavailable. Reload and try again.');
          setSent(true);
        } catch (e) { setError(e instanceof Error ? e.message : 'Submission failed'); } finally { setBusy(false); }
      }}>
        {publication.content.map((question, i) => <Field key={i} label={question}><input required maxLength={2000} value={answers[i] ?? ''} onChange={e => setAnswers(old => old.map((x, j) => j === i ? e.target.value : x))} /></Field>)}
        <Button disabled={busy}>Submit response</Button>
      </form> :
      <div>{Array.isArray(publication.content) ? publication.content.map((block, i) => <p key={i}>{block}</p>) : <p style={{ whiteSpace: 'pre-wrap' }}>{publication.content}</p>}</div>}
    {error && <Notice error>{error}</Notice>}
  </Panel></main>;
}
