import {OperationsWorkspace} from './OperationsWorkspace.tsx';
import {AnalyticsWorkspace} from './AnalyticsWorkspace.tsx';
import {ProfilesWorkspace} from './ProfilesWorkspace.tsx';
import {FlagsWorkspace} from './FlagsWorkspace.tsx';
import { permits } from '../../../shared/identity.ts';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { useApi } from '../../app/api.ts';
import { useSession } from '../../app/session.tsx';
import { Button, Field, Notice, Panel, Result } from '../../components/primitives.tsx';
import { eventInput } from '../../../shared/validation.ts';
import { environments } from '../../../shared/contracts.ts';
import type { Environment, EventList, EventReceipt } from '../../../shared/contracts.ts';

export default function PulsePage() {
  const { token, principal } = useSession();
  const canWrite = principal && permits(principal.role, 'write');
  const { run, busy, error } = useApi();
  const [projectId, setProject] = useState('demo');
  const [environment, setEnvironment] = useState<Environment>('development');
  const [event, setEvent] = useState('');
  const [distinctId, setIdentity] = useState('');
  const [eventId, setEventId] = useState('');
  const [result, setResult] = useState<EventList | EventReceipt | null>(null);
  const [validation, setValidation] = useState('');
  useEffect(() => { setResult(null); }, [token]);
  async function record(e: FormEvent) {
    e.preventDefault(); setValidation(''); setResult(null);
    const id = eventId || crypto.randomUUID();
    const input = eventInput({ projectId, environment, event, distinctId, eventId: id });
    if (!input) { setValidation('Check the project, event, identity and environment.'); return; }
    setEventId(id);
    const receipt = await run<EventReceipt>('/pulse/events', input);
    if (receipt) { setResult(receipt); setEventId(''); }
  }
  async function list() {
    setValidation('');
    setResult(await run<EventList>('/pulse/events?' + new URLSearchParams({ projectId, environment })) ?? null);
  }
  return <><Panel title="Product events">
    {!token && <Notice>Sign in to use this module.</Notice>}
    <form onSubmit={record}>
      <Field label="Project"><input required value={projectId} onChange={(e) => setProject(e.target.value)} /></Field>
      <Field label="Environment"><select value={environment} onChange={(e) => setEnvironment(e.target.value as Environment)}>{environments.map((value) => <option key={value}>{value}</option>)}</select></Field>
      <Field label="Event"><input required value={event} onChange={(e) => setEvent(e.target.value)} /></Field>
      <Field label="Distinct ID"><input required value={distinctId} onChange={(e) => setIdentity(e.target.value)} /></Field>
      <Field label="Event ID (optional)"><input value={eventId} onChange={(e) => setEventId(e.target.value)} /></Field>
      <div className="actions"><Button disabled={busy || !canWrite}>Record event</Button>
      <Button type="button" disabled={busy || !token} onClick={list}>List events</Button></div>
    </form>
    {busy && <Notice>Working…</Notice>}{(validation || error) && <Notice error>{validation || error}</Notice>}<Result value={result} />
  </Panel><FlagsWorkspace key={projectId+':'+environment} scope={{projectId,environment}}/><AnalyticsWorkspace key={'analytics:'+projectId+':'+environment} scope={{projectId,environment}}/><ProfilesWorkspace key={'profiles:'+projectId+':'+environment} scope={{projectId,environment}}/><OperationsWorkspace key={'ops:'+projectId+':'+environment} scope={{projectId,environment}}/></>;
}
