import { useRef, useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { post, useStarterFetch } from '../../lib/api.js';
import { currentSessionGeneration } from '../../core/session-generation.js';

const prefix = '/api/starter/sandbox';
export function SandboxPanel() {
  const status = useStarterFetch<{ enabled: boolean }>(prefix);
  const cache = useQueryClient();
  const [outcome, setOutcome] = useState('paid');
  const [prompt, setPrompt] = useState('Summarize this sample application request.');
  const pending = useRef<{ key: string; outcome: string } | undefined>(undefined);
  const subscription = useMutation({
    mutationFn: async () => {
      if (pending.current?.outcome !== outcome)
        pending.current = { key: crypto.randomUUID(), outcome };
      return post<Record<string, unknown>>(prefix + '/subscription', pending.current);
    },
    onSuccess: () => {
      pending.current = undefined;
    },
  });
  const checkoutKey = useRef<string | undefined>(undefined);
  const checkout = useMutation({
    mutationFn: () => {
      checkoutKey.current ??= crypto.randomUUID();
      return post<Record<string, unknown>>(prefix + '/checkout', {
        key: checkoutKey.current,
        amountMinor: 1200,
      });
    },
    onSuccess: () => {
      checkoutKey.current = undefined;
    },
  });
  const ai = useMutation({
    mutationFn: () =>
      post<{ text: string; inputTokens: number; outputTokens: number }>(prefix + '/ai', {
        model: 'mock-extractive',
        prompt,
        maxOutputTokens: 16,
        key: crypto.randomUUID(),
      }),
    onMutate: () => currentSessionGeneration(),
    onSuccess: (_result, _input, generation) => {
      if (generation === currentSessionGeneration())
        void cache.invalidateQueries({ queryKey: ['starter', prefix + '/ai'] });
    },
  });
  if (!status.data?.enabled) return null;
  return (
    <section className="capability-card">
      <h2>Provider sandbox</h2>
      <p>Simulated payments and AI. No real charges or external model calls.</p>
      <label>
        Payment outcome
        <select
          value={outcome}
          onChange={(event) => setOutcome(event.target.value)}
          disabled={subscription.isPending}
        >
          <option value="paid">Paid</option>
          <option value="declined">Declined</option>
          <option value="requires_action">Requires action</option>
          <option value="pending">Pending</option>
        </select>
      </label>
      <Button disabled={subscription.isPending} onClick={() => subscription.mutate()}>
        Simulate subscription
      </Button>
      {subscription.isError && <p role="alert">Simulation failed. Retry with the same outcome.</p>}
      {subscription.data && <pre>{JSON.stringify(subscription.data, null, 2)}</pre>}
      <Button disabled={checkout.isPending} onClick={() => checkout.mutate()}>
        Create mock checkout
      </Button>
      {checkout.isError && <p role="alert">Checkout failed.</p>}
      {checkout.data && <pre>{JSON.stringify(checkout.data, null, 2)}</pre>}
      <label>
        Mock AI prompt
        <textarea
          value={prompt}
          maxLength={1000}
          onChange={(event) => setPrompt(event.target.value)}
        />
      </label>
      <Button disabled={ai.isPending || !prompt.trim()} onClick={() => ai.mutate()}>
        Generate mock response
      </Button>
      {ai.isError && <p role="alert">Mock generation failed or budget exceeded.</p>}
      {ai.data && (
        <p>
          {ai.data.text} ({ai.data.outputTokens} simulated output tokens)
        </p>
      )}
    </section>
  );
}
