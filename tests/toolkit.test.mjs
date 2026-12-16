import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createClient, ClientError } from '../packages/uikit/dist/client/index.js';
import {
  SaplingsProvider,
  usePermission,
  useFeatureFlag,
} from '../packages/uikit/dist/react/index.js';
import { createMockFetch, jsonResponse } from '../packages/testing/dist/index.js';
import { validateForm, SchemaForm } from '../packages/uikit/dist/forms/index.js';
import { createStore, subscribeSelector } from '../packages/uikit/dist/state/standard.js';
import { createTranslator, textDirection } from '../packages/uikit/dist/i18n/index.js';
import { DataGrid, paginate } from '../packages/data-grid/dist/index.js';
import { BarChart } from '../packages/charts/dist/index.js';
import { search } from '../packages/utils/dist/search/index.js';

test('client validates responses, origin, failures and request data using the isolated fetch fixture', async () => {
  const mock = createMockFetch((request) =>
    request.url.endsWith('/items') ? jsonResponse({ id: 'a' }) : jsonResponse({}, { status: 403 }),
  );
  const client = createClient({ baseUrl: 'https://example.test', fetch: mock.fetch });
  const endpoint = {
    method: 'POST',
    path: '/items',
    body: (input) => input,
    parse: (value) => {
      assert.equal(typeof value.id, 'string');
      return value;
    },
  };
  assert.deepEqual(await client.request(endpoint, { name: 'x' }), { id: 'a' });
  assert.equal(mock.calls[0].body, '{"name":"x"}');
  assert.equal(mock.calls[0].headers.get('content-type'), 'application/json');
  await assert.rejects(
    () => client.request({ ...endpoint, path: '//other.test' }, {}),
    /origin-relative/,
  );
  await assert.rejects(
    () => client.request({ ...endpoint, path: '/denied' }, {}),
    (error) => error instanceof ClientError && error.status === 403,
  );
  mock.reset();
  assert.equal(mock.calls.length, 0);
});

test('React session and flag bindings fail closed', () => {
  function Read() {
    return createElement(
      'p',
      null,
      String(usePermission('write')) + ':' + String(useFeatureFlag('reports')),
    );
  }
  const view = renderToStaticMarkup(
    createElement(SaplingsProvider, { value: { session: null, flags: {} } }, createElement(Read)),
  );
  assert.equal(view, '<p>false:false</p>');
  const permitted = renderToStaticMarkup(
    createElement(
      SaplingsProvider,
      {
        value: {
          session: { userId: 'u', tenantId: 't', permissions: ['write'] },
          flags: { reports: true },
        },
      },
      createElement(Read),
    ),
  );
  assert.equal(permitted, '<p>true:true</p>');
});

test('form validation and error associations are rendered', () => {
  const errors = validateForm(
    { email: '' },
    { email: (value) => (value ? undefined : 'Required') },
  );
  const html = renderToStaticMarkup(
    createElement(SchemaForm, {
      fields: [{ name: 'email', label: 'Email' }],
      values: { email: '' },
      errors,
      onChange() {},
      onSubmit() {},
    }),
  );
  assert.match(html, /aria-invalid="true"/);
  assert.match(html, /Required/);
});

test('selectors notify only on changes and unsubscribe', () => {
  const store = createStore({ count: 0, name: 'a' });
  const values = [];
  const unsubscribe = subscribeSelector(
    store,
    (s) => s.count,
    (v) => values.push(v),
  );
  store.setState({ count: 0, name: 'b' });
  store.setState((s) => ({ ...s, count: 1 }));
  unsubscribe();
  store.setState({ count: 2, name: 'b' });
  assert.deepEqual(values, [1]);
});

test('translation plural rules, fallback and direction', () => {
  const t = createTranslator(
    'en',
    { items: { one: '{count} item', other: '{count} items' } },
    { hello: 'Hello {name}' },
  );
  assert.equal(t('items', { count: 1 }), '1 item');
  assert.equal(t('items', { count: 2 }), '2 items');
  assert.equal(t('hello', { name: 'Ada' }), 'Hello Ada');
  assert.equal(t('missing'), 'missing');
  assert.equal(textDirection('ar'), 'rtl');
  assert.equal(textDirection('en'), 'ltr');
});

test('grid and chart expose semantic alternatives and validate boundaries', () => {
  assert.deepEqual(paginate([1, 2, 3], 1, 2), [3]);
  assert.throws(() => paginate([], -1, 2));
  const grid = renderToStaticMarkup(
    createElement(DataGrid, {
      caption: 'People',
      rows: [{ id: '1', name: 'Ada' }],
      rowKey: (row) => row.id,
      columns: [{ id: 'n', header: 'Name', render: (row) => row.name }],
    }),
  );
  assert.match(grid, /<caption>People<\/caption>/);
  assert.match(grid, /scope="col"/);
  const chart = renderToStaticMarkup(
    createElement(BarChart, { title: 'Count', data: [{ label: 'Team', value: 2 }] }),
  );
  assert.match(chart, /aria-label="Count"/);
  assert.match(chart, /Team: 2/);
  assert.throws(() =>
    renderToStaticMarkup(
      createElement(BarChart, { title: 'Bad', data: [{ label: 'x', value: -1 }] }),
    ),
  );
});

test('search requires every term, limits output and handles empty input', () => {
  const items = [{ name: 'Blue Ocean' }, { name: 'Blue Sky' }];
  assert.deepEqual(
    search(items, 'BLUE ocean', { fields: (v) => [v.name] }).map((v) => v.item),
    [items[0]],
  );
  assert.deepEqual(search(items, ' ', { fields: (v) => [v.name] }), []);
  assert.throws(() => search(items, 'blue', { fields: (v) => [v.name], limit: 0 }));
});

test('client combines caller cancellation with request timeout', async () => {
  const fetcher = async (_target, init) =>
    new Promise((_resolve, reject) => {
      if (init.signal.aborted) return reject(init.signal.reason);
      init.signal.addEventListener('abort', () => reject(init.signal.reason), { once: true });
    });
  const endpoint = { method: 'GET', path: '/', parse: (value) => value };
  const client = createClient({ baseUrl: 'https://example.test', fetch: fetcher, timeoutMs: 10 });
  await assert.rejects(
    () => client.request(endpoint, undefined),
    (error) => error.name === 'TimeoutError',
  );
  const controller = new AbortController();
  controller.abort(new Error('cancelled by caller'));
  await assert.rejects(
    () => client.request(endpoint, undefined, controller.signal),
    /cancelled by caller/,
  );
  assert.throws(
    () => createClient({ baseUrl: 'https://user:pass@example.test' }),
    /Invalid API base URL/,
  );
});

test('form instances have separate accessible error references', () => {
  const props = {
    fields: [{ name: 'name', label: 'Name' }],
    values: { name: '' },
    errors: { name: 'Required' },
    onChange() {},
    onSubmit() {},
  };
  const html = renderToStaticMarkup(
    createElement('div', null, createElement(SchemaForm, props), createElement(SchemaForm, props)),
  );
  const ids = [...html.matchAll(/aria-describedby="([^"]+)"/g)].map((match) => match[1]);
  assert.equal(ids.length, 2);
  assert.notEqual(ids[0], ids[1]);
  for (const id of ids) assert.ok(html.includes(`id="${id}"`));
});

test('forms validate with the Saplings schema package, including absent required fields and async rules', async () => {
  const { z } = await import('@saplings/uikit/validations');
  const { validateSchema, moveStep } = await import('../packages/uikit/dist/forms/index.js');
  const schema = z.object({
    email: z.string().email(),
    name: z
      .string()
      .min(2)
      .refine(async (value) => value !== 'no', 'Not allowed'),
  });
  const invalid = await validateSchema(schema, { name: 'no' });
  assert.equal(invalid.success, false);
  assert.ok(invalid.errors.email);
  assert.equal(invalid.errors.name, 'Not allowed');
  const valid = await validateSchema(schema, { email: 'a@example.test', name: 'yes' });
  assert.equal(valid.success, true);
  assert.equal(moveStep(1, 3, 1), 2);
  assert.equal(moveStep(2, 3, 1), 2);
  assert.throws(() => moveStep(3, 3, 1));
});

test('search facets filter and count unique values with shared debounce', async () => {
  const { filterFacets, facetCounts, debounce } =
    await import('../packages/utils/dist/search/index.js');
  const rows = [{ tags: ['a', 'a', 'b'] }, { tags: ['b'] }];
  assert.deepEqual(filterFacets(rows, [{ field: (v) => v.tags, selected: ['a'] }]), [rows[0]]);
  assert.equal(facetCounts(rows, (v) => v.tags).get('a'), 1);
  const calls = [];
  const update = debounce((v) => calls.push(v), 50);
  update('first');
  update('last');
  update.flush();
  assert.deepEqual(calls, ['last']);
  update('cancelled');
  update.cancel();
});

test('line and donut charts render data alternatives and reject invalid values', async () => {
  const { LineChart, DonutChart } = await import('../packages/charts/dist/index.js');
  const data = [
    { label: 'A', value: 2 },
    { label: 'B', value: 3 },
  ];
  assert.match(
    renderToStaticMarkup(createElement(LineChart, { title: 'Trend', data })),
    /polyline/,
  );
  const chart = renderToStaticMarkup(createElement(DonutChart, { title: 'Share', data }));
  assert.match(chart, /aria-label="Share"/);
  assert.match(chart, /B: 3/);
  assert.throws(() =>
    renderToStaticMarkup(
      createElement(DonutChart, { title: 'Bad', data: [{ label: 'x', value: -1 }] }),
    ),
  );
});

test('grid stable sorting and viewport window are bounded', async () => {
  const { sortRows, virtualWindow } = await import('../packages/data-grid/dist/index.js');
  const rows = [
    { v: 2, id: 'a' },
    { v: 1, id: 'b' },
    { v: 2, id: 'c' },
  ];
  assert.deepEqual(
    sortRows(rows, (a, b) => a.v - b.v).map((row) => row.id),
    ['b', 'a', 'c'],
  );
  assert.deepEqual(
    rows.map((row) => row.id),
    ['a', 'b', 'c'],
  );
  assert.deepEqual(virtualWindow([0, 1, 2, 3, 4], 20, 20, 10, 0), {
    rows: [2, 3],
    start: 2,
    offset: 20,
    totalHeight: 50,
  });
  assert.throws(() => virtualWindow([], 0, 1, 0));
});

test('state persistence validates hydration and can be disposed', async () => {
  const { persistStore } = await import('../packages/uikit/dist/state/standard.js');
  let value = '{"count":3}';
  const storage = {
    getItem: () => value,
    setItem: (_key, data) => {
      value = data;
    },
  };
  const store = createStore({ count: 0 });
  const persistence = persistStore(store, {
    storage,
    key: 'state',
    parse: (v) => {
      if (typeof v.count !== 'number') throw Error('bad data');
      return v;
    },
  });
  assert.equal(persistence.hydrate(), true);
  assert.equal(store.getState().count, 3);
  store.setState({ count: 4 });
  assert.equal(value, '{"count":4}');
  persistence.dispose();
  store.setState({ count: 5 });
  assert.equal(value, '{"count":4}');
});

test('locale resolution, query encoding, and mock routing', async () => {
  const { resolveLocale, formatNumber } = await import('../packages/uikit/dist/i18n/index.js');
  const { withQuery } = await import('../packages/uikit/dist/client/index.js');
  const { createMockRouter } = await import('../packages/testing/dist/index.js');
  assert.equal(resolveLocale(['fr-CA'], ['en', 'fr'], 'en'), 'fr');
  assert.equal(formatNumber(1000, 'en-US'), '1,000');
  assert.equal(withQuery('/items', { q: 'a & b', page: 0, skip: null }), '/items?q=a+%26+b&page=0');
  assert.throws(() => withQuery('//evil.test', {}));
  const router = createMockRouter([
    { method: 'GET', path: '/ok', handler: () => jsonResponse({ ok: true }) },
  ]);
  assert.equal((await router.fetch('https://example.test/ok')).status, 200);
  assert.equal((await router.fetch('https://example.test/missing')).status, 404);
});

test('async React resources ignore superseded requests and abort on unmount', async () => {
  const { create, act } = await import('react-test-renderer');
  const { useAsyncResource } = await import('../packages/uikit/dist/react/index.js');
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  let resolveFirst;
  let firstSignal;
  const first = (signal) => {
    firstSignal = signal;
    return new Promise((resolve) => {
      resolveFirst = resolve;
    });
  };
  const second = async () => 'new';
  function View({ load }) {
    const state = useAsyncResource(load);
    return createElement('span', null, state.status === 'ready' ? state.data : state.status);
  }
  let root;
  try {
    await act(async () => {
      root = create(createElement(View, { load: first }));
    });
    await act(async () => {
      root.update(createElement(View, { load: second }));
    });
    assert.equal(firstSignal.aborted, true);
    await act(async () => {
      resolveFirst('old');
      await Promise.resolve();
    });
    assert.equal(root.toJSON().children[0], 'new');
    await act(async () => {
      root.unmount();
    });
  } finally {
    delete globalThis.IS_REACT_ACT_ENVIRONMENT;
  }
});

test('invalid persisted state leaves the store intact and reports storage errors', async () => {
  const { persistStore } = await import('../packages/uikit/dist/state/standard.js');
  const store = createStore({ count: 1 });
  const errors = [];
  const persistence = persistStore(store, {
    key: 'state',
    storage: {
      getItem: () => '{invalid',
      setItem: () => {
        throw Error('quota');
      },
    },
    parse: () => {
      throw Error('invalid');
    },
    onError: (error) => errors.push(error),
  });
  assert.equal(persistence.hydrate(), false);
  assert.deepEqual(store.getState(), { count: 1 });
  store.setState({ count: 2 });
  assert.equal(errors.length, 2);
  persistence.dispose();
});

test('search ranks records matching a term in multiple fields first and keeps ties stable', () => {
  const rows = [
    { name: 'blue', description: 'other' },
    { name: 'blue', description: 'blue sky' },
    { name: 'blue', description: 'nothing' },
  ];
  assert.deepEqual(
    search(rows, 'blue', { fields: (row) => [row.name, row.description] }).map(
      (result) => result.item,
    ),
    [rows[1], rows[0], rows[2]],
  );
});

test('auth controller prevents stale refresh from restoring a signed out session', async () => {
  const { createAuthController } = await import('../packages/uikit/dist/react/index.js');
  let resolveRefresh;
  const controller = createAuthController({
    current: () =>
      new Promise((resolve) => {
        resolveRefresh = resolve;
      }),
    signIn: async () => ({ userId: 'user' }),
    signOut: async () => {},
  });
  const pending = controller.refresh();
  await controller.signOut();
  resolveRefresh({ userId: 'old' });
  await pending;
  assert.deepEqual(controller.getSnapshot(), { status: 'anonymous', session: null });
  await controller.signIn({});
  assert.equal(controller.getSnapshot().status, 'authenticated');
  controller.dispose();
  assert.equal(controller.getSnapshot().status, 'anonymous');
});

test('server search provider receives authorization context and validates bounds', async () => {
  const { createSearchService } = await import('../packages/utils/dist/search/index.js');
  const service = createSearchService({
    search: async (context) => ({ items: [context.tenant], facets: {} }),
  });
  assert.deepEqual((await service.search({ tenant: 'a' }, { text: 'query', limit: 2 })).items, [
    'a',
  ]);
  assert.throws(() => service.search({}, { text: 'q', limit: 501 }));
});

test('nested validation issues retain indexes and distinct paths', async () => {
  const { groupIssues } = await import('../packages/uikit/dist/forms/index.js');
  const result = groupIssues([
    { path: ['members', 0, 'email'], message: 'invalid' },
    { path: [], message: 'form error' },
  ]);
  assert.deepEqual(result.fields.get('["members","0","email"]'), ['invalid']);
  assert.deepEqual(result.formErrors, ['form error']);
});

test('remote grid discards outdated pages and enforces page bounds', async () => {
  const { createGridController } = await import('../packages/data-grid/dist/index.js');
  let resolveFirst;
  const grid = createGridController({
    load: (query) =>
      query.page === 0
        ? new Promise((resolve) => {
            resolveFirst = resolve;
          })
        : Promise.resolve({ rows: ['new'], total: 11 }),
  });
  const old = grid.load({ page: 0, pageSize: 10 });
  assert.deepEqual(await grid.load({ page: 1, pageSize: 10 }), { rows: ['new'], total: 11 });
  resolveFirst({ rows: ['old'], total: 1 });
  assert.equal(await old, undefined);
  await assert.rejects(() => grid.load({ page: -1, pageSize: 10 }), /pagination/);
  grid.cancel();
});

test('client forbids following redirects across its origin boundary', async () => {
  let mode;
  const client = createClient({
    baseUrl: 'https://example.test',
    fetch: async (_url, init) => {
      mode = init.redirect;
      return new Response('{}', { status: 200 });
    },
  });
  await client.request({ method: 'GET', path: '/', parse: (value) => value }, undefined);
  assert.equal(mode, 'error');
});

test('external state synchronization validates incoming updates and unsubscribes', async () => {
  const { syncExternalState } = await import('../packages/uikit/dist/state/standard.js');
  const store = createStore({ count: 0 });
  let listener;
  let closed = false;
  const stop = syncExternalState(
    store,
    (next) => {
      listener = next;
      return () => {
        closed = true;
      };
    },
    (value) => {
      if (typeof value.count !== 'number') throw Error('invalid');
      return value;
    },
  );
  listener('{"count":3}');
  assert.equal(store.getState().count, 3);
  listener('invalid');
  assert.equal(store.getState().count, 3);
  stop();
  assert.equal(closed, true);
});

test('mock fetch aborts a pending handler promptly', async () => {
  const mock = createMockFetch(() => new Promise(() => {}));
  const controller = new AbortController();
  const pending = mock.fetch('https://example.test/', { signal: controller.signal });
  controller.abort(new Error('cancelled'));
  await assert.rejects(pending, /cancelled/);
});

test('memory search isolates tenants, filters unauthorized records before facets and pages', async () => {
  const { createMemorySearchProvider, createSearchService } =
    await import('../packages/utils/dist/search/index.js');
  const store = createMemorySearchProvider({
    tenant: (ctx) => ctx.tenant,
    authorize: (ctx, doc) => doc.item.visibleTo === ctx.user,
  });
  store.upsert({
    tenantId: 'a',
    id: '1',
    item: { visibleTo: 'u', name: 'One' },
    text: ['blue'],
    facets: { color: ['blue'] },
  });
  store.upsert({
    tenantId: 'a',
    id: '2',
    item: { visibleTo: 'other', name: 'Secret' },
    text: ['blue'],
    facets: { color: ['blue', 'secret'] },
  });
  store.upsert({
    tenantId: 'b',
    id: '3',
    item: { visibleTo: 'u', name: 'Other tenant' },
    text: ['blue'],
    facets: { color: ['blue'] },
  });
  const service = createSearchService(store.provider);
  const page = await service.search(
    { tenant: 'a', user: 'u' },
    { text: 'blue', filters: { color: ['blue'] } },
  );
  assert.deepEqual(
    page.items.map((v) => v.name),
    ['One'],
  );
  assert.equal(page.facets.color.blue, 1);
  assert.equal(page.facets.color.secret, undefined);
  assert.throws(() => service.search({ tenant: 'a', user: 'u' }, { text: 'x', limit: 0 }));
  await assert.rejects(
    () => service.search({ tenant: 'a', user: 'u' }, { text: '', cursor: '-1' }),
    /cursor/,
  );
});

test('schema-backed form controller prevents duplicate submissions and handles failures', async () => {
  const { z } = await import('@saplings/uikit/validations');
  const { createFormController } = await import('../packages/uikit/dist/forms/index.js');
  let finish;
  let submitted;
  const form = createFormController(
    { name: '' },
    z.object({ name: z.string().min(1) }),
    async (value) => {
      submitted = value;
      await new Promise((resolve) => {
        finish = resolve;
      });
    },
  );
  assert.equal(await form.submit(), false);
  assert.ok(form.getSnapshot().issues.length);
  form.setValues({ name: 'Ada' });
  const pending = form.submit();
  await Promise.resolve();
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(await form.submit(), false);
  assert.throws(() => form.setValues({ name: 'Other' }), /progress/);
  finish();
  assert.equal(await pending, true);
  assert.deepEqual(submitted, { name: 'Ada' });
  assert.equal(form.getSnapshot().submitting, false);
});

test('scatter chart and script-aware text direction', async () => {
  const { ScatterChart } = await import('../packages/charts/dist/index.js');
  assert.match(
    renderToStaticMarkup(
      createElement(ScatterChart, { title: 'Points', data: [{ label: 'A', x: -1, y: 2 }] }),
    ),
    /A: -1, 2/,
  );
  assert.equal(textDirection('az-Arab'), 'rtl');
  assert.equal(textDirection('az-Latn'), 'ltr');
});

test('mock identity adapter integrates with the authentication lifecycle controller', async () => {
  const { createMockAuthAdapter } = await import('../packages/testing/dist/index.js');
  const { createAuthController } = await import('../packages/uikit/dist/react/index.js');
  const adapter = createMockAuthAdapter({
    authenticate: ({ token }) => (token === 'ok' ? { userId: 'user-1' } : null),
  });
  const controller = createAuthController(adapter);
  await assert.rejects(() => controller.signIn({ token: 'bad' }));
  await controller.signIn({ token: 'ok' });
  assert.equal(controller.getSnapshot().session.userId, 'user-1');
  await controller.refresh();
  assert.equal(controller.getSnapshot().status, 'authenticated');
  await controller.signOut();
  assert.equal(controller.getSnapshot().status, 'anonymous');
  controller.dispose();
});

test('client resolves current authentication and CSRF headers for every request', async () => {
  const calls = [];
  let token = 'first';
  const client = createClient({
    baseUrl: 'https://example.test',
    headers: { accept: 'application/json' },
    getHeaders: async () => ({ authorization: 'Bearer ' + token, 'x-csrf-token': 'csrf' }),
    fetch: async (_url, init) => {
      calls.push(new Headers(init.headers));
      return new Response('{}');
    },
  });
  const endpoint = { method: 'GET', path: '/', parse: (value) => value };
  await client.request(endpoint, undefined);
  token = 'second';
  await client.request(endpoint, undefined);
  assert.equal(calls[0].get('authorization'), 'Bearer first');
  assert.equal(calls[1].get('authorization'), 'Bearer second');
  assert.equal(calls[1].get('x-csrf-token'), 'csrf');
});

test('grid exposes controlled row selection with accessible labels', () => {
  const grid = renderToStaticMarkup(
    createElement(DataGrid, {
      caption: 'People',
      rows: [{ id: 'a', name: 'Ada' }],
      rowKey: (row) => row.id,
      selectedKeys: new Set(['a']),
      onSelect() {},
      columns: [{ id: 'name', header: 'Name', render: (row) => row.name }],
    }),
  );
  assert.match(grid, /aria-label="Select a"/);
  assert.match(grid, /checked=""/);
});

test('client timeout also bounds asynchronous authentication header resolution', async () => {
  const client = createClient({
    baseUrl: 'https://example.test',
    timeoutMs: 10,
    getHeaders: () => new Promise(() => {}),
    fetch: async () => {
      throw new Error('fetch must not run');
    },
  });
  await assert.rejects(
    () => client.request({ method: 'GET', path: '/', parse: (value) => value }, undefined),
    (error) => error.name === 'TimeoutError',
  );
});

test('memory search checks cancellation after asynchronous authorization', async () => {
  const { createMemorySearchProvider } = await import('../packages/utils/dist/search/index.js');
  let release;
  const store = createMemorySearchProvider({
    tenant: () => 't',
    authorize: () =>
      new Promise((resolve) => {
        release = resolve;
      }),
  });
  store.upsert({ tenantId: 't', id: '1', item: 'a', text: ['a'] });
  const controller = new AbortController();
  const pending = store.provider.search({}, { text: 'a' }, controller.signal);
  controller.abort(new Error('cancelled'));
  release(true);
  await assert.rejects(pending, /cancelled/);
});
