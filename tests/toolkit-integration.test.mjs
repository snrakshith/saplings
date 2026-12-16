import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createClient } from '../packages/uikit/dist/client/index.js';
import { createMockFetch, jsonResponse } from '../packages/testing/dist/index.js';
import { createStore } from '../packages/uikit/dist/state/standard.js';
import { DataGrid } from '../packages/data-grid/dist/index.js';

test('Kingsman-backed cookie session contract works through the React adapter and isolated HTTP fixture', async () => {
  const { createStarterSessionClient } = await import('../packages/uikit/dist/client/index.js');
  const { createSessionFixture } = await import('../packages/testing/dist/index.js');
  const { createCookieSessionAdapter, createAuthController } =
    await import('../packages/uikit/dist/react/index.js');
  const anonymous = {
    profile: 'durable',
    signedIn: false,
    consent: false,
    canReadActivity: false,
    canOperate: false,
  };
  const loggedIn = { ...anonymous, signedIn: true };
  const fixture = createSessionFixture({
    anonymous,
    authenticate: (input) => (input.password === 'fixture' ? loggedIn : null),
  });
  const client = createStarterSessionClient({ baseUrl: 'https://app.test', fetch: fixture.fetch });
  const auth = createAuthController(createCookieSessionAdapter(client));
  await auth.refresh();
  assert.equal(auth.getSnapshot().status, 'anonymous');
  await assert.rejects(auth.signIn({ login: 'demo', password: 'incorrect' }), { status: 401 });
  await auth.signIn({ login: 'demo', password: 'fixture' });
  assert.deepEqual(auth.getSnapshot().session, loggedIn);
  await auth.signOut();
  await auth.refresh();
  assert.equal(auth.getSnapshot().status, 'anonymous');
  assert.equal(fixture.calls.filter((r) => r.method === 'POST').length, 3);
});

test('client retries transient GETs within budget and runs a write only once', async () => {
  const route = { method: 'GET', path: '/data', parse: (x) => x };
  const fixture = createMockFetch(() =>
    fixture.calls.length === 2
      ? jsonResponse('ready')
      : jsonResponse(null, { status: 503, headers: { 'Retry-After': '0' } }),
  );
  const client = createClient({
    baseUrl: 'https://example.test',
    fetch: fixture.fetch,
    readRetries: 1,
  });
  assert.equal(await client.request(route), 'ready');
  await assert.rejects(client.request({ ...route, method: 'POST' }), { status: 503 });
  assert.equal(fixture.calls.length, 3);
});

test('nested wizard validates each step, discards obsolete checks and submits parsed data once', async () => {
  const { createFormWizard } = await import('../packages/uikit/dist/forms/index.js');
  let release;
  const submitted = [];
  const initial = { people: [{ name: '' }] };
  const wizard = createFormWizard(
    initial,
    [
      {
        id: 'profile',
        validate: () =>
          new Promise((r) => {
            release = r;
          }),
      },
      { id: 'review', validate: () => [] },
    ],
    {
      async safeParseAsync(value) {
        return { success: true, data: value };
      },
    },
    async (value) => submitted.push(value),
  );
  const obsolete = wizard.next();
  wizard.setField(['people', 0, 'name'], 'Ada');
  release([]);
  assert.equal(await obsolete, false);
  const invalid = wizard.next();
  release([{ path: ['people', 0, 'name'], message: 'Required' }]);
  assert.equal(await invalid, false);
  const next = wizard.next();
  release([]);
  assert.equal(await next, true);
  assert.equal(wizard.getSnapshot().step, 1);
  assert.deepEqual(await Promise.all([wizard.next(), wizard.next()]), [true, false]);
  assert.deepEqual(submitted, [{ people: [{ name: 'Ada' }] }]);
  assert.equal(initial.people[0].name, '');
});

test('replicated state converges on concurrent changes with duplicate and reordered delivery', async () => {
  const { replicateStore } = await import('../packages/uikit/dist/state/standard.js');
  const messages = [];
  const listeners = new Set();
  const channel = {
    publish: (s) => messages.push(s),
    subscribe: (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
  const a = createStore(0),
    b = createStore(0);
  const offA = replicateStore(a, 'a', channel, Number),
    offB = replicateStore(b, 'b', channel, Number);
  a.setState(1);
  b.setState(2);
  for (const m of [...messages].reverse())
    for (const fn of listeners) {
      fn(m);
      fn(m);
    }
  assert.deepEqual([a.getState(), b.getState(), messages.length], [2, 2, 2]);
  offA();
  offB();
  assert.equal(listeners.size, 0);
});

test('ICU plural, script negotiation, and fallback catalog grammar', async () => {
  const { localize, createIcuTranslator } = await import('../packages/uikit/dist/i18n/index.js');
  const catalog = localize(
    ['zh-Hant-HK'],
    { 'zh-Hans': {}, 'zh-Hant': {}, en: { items: { one: 'one item', other: '{count} items' } } },
    'en',
  );
  assert.equal(catalog.locale, 'zh-Hant');
  assert.equal(catalog.t('items', { count: 1 }), 'one item');
  const t = createIcuTranslator('en', {
    rank: '{n, selectordinal, one {#st} two {#nd} few {#rd} other {#th}}',
  });
  assert.equal(t('rank', { n: 22 }), '22nd');
});

test('virtual grid bounds server markup and area charts preserve accessible responsive data', async () => {
  const { AreaChart } = await import('../packages/charts/dist/index.js');
  const chart = renderToStaticMarkup(
    createElement(AreaChart, {
      title: 'Net',
      data: [
        { label: 'a', value: -2 },
        { label: 'b', value: 4 },
      ],
    }),
  );
  assert.match(chart, /polygon/);
  assert.match(chart, /max-width:100%/);
  assert.match(chart, /a: -2/);
  const grid = renderToStaticMarkup(
    createElement(DataGrid, {
      caption: 'Rows',
      rows: Array.from({ length: 100 }, (_, i) => i),
      columns: [{ id: 'n', header: 'Number', render: String }],
      rowKey: String,
      viewport: { height: 100, estimatedRowHeight: 20, overscan: 0 },
    }),
  );
  assert.match(grid, /aria-rowcount="101"/);
  assert.match(grid, /data-row-key="4"/);
  assert.doesNotMatch(grid, /data-row-key="50"/);
});

test('SQLite index survives reopening, filters ACLs before facets and maintains the index on edits', async () => {
  const { DatabaseSync } = await import('node:sqlite');
  const { mkdtempSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { createSqliteSearch } = await import('../packages/utils/dist/search/index.js');
  const dir = mkdtempSync(join(tmpdir(), 'toolkit-search-'));
  const file = join(dir, 'index.sqlite');
  let db = new DatabaseSync(file);
  const open = () =>
    createSqliteSearch(
      db,
      (c) => c,
      (x) => x,
    );
  const viewer = { tenantId: 't', reader: 'member' };
  function doc(id, extra = {}) {
    return {
      tenantId: 't',
      id,
      text: 'Project update',
      item: id,
      readers: ['member'],
      facets: { kind: ['public', 'public'] },
      ...extra,
    };
  }
  try {
    const index = open();
    for (const item of [
      doc('1'),
      doc('2'),
      doc('3', { readers: ['admin'], facets: { secret: ['hidden'] } }),
      doc('4', { tenantId: 'elsewhere' }),
    ])
      index.upsert(item);
    db.close();
    db = new DatabaseSync(file);
    const persistent = open();
    const query = { text: 'proj', filters: { kind: ['public'] }, limit: 1 };
    const page = await persistent.provider.search(viewer, query);
    assert.deepEqual(page.items, ['1']);
    assert.equal(page.facets.kind.public, 2);
    assert.equal(Object.hasOwn(page.facets, 'secret'), false);
    assert.deepEqual(
      (await persistent.provider.search(viewer, { ...query, cursor: page.nextCursor })).items,
      ['2'],
    );
    persistent.upsert(doc('1', { text: 'Replacement' }));
    persistent.remove('t', '2');
    assert.deepEqual((await persistent.provider.search(viewer, { text: 'project' })).items, []);
    assert.deepEqual((await persistent.provider.search(viewer, { text: 'replacement' })).items, [
      '1',
    ]);
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('typed starter catalog rejects malformed SDK metadata at the HTTP boundary', async () => {
  const { starterCatalogPage } = await import('../packages/uikit/dist/client/index.js');
  assert.throws(
    () =>
      starterCatalogPage.parse({
        rows: [{ featureId: '01', kind: 'sample', actions: [1] }],
        total: 1,
        unfilteredTotal: 1,
      }),
    /Invalid catalog/,
  );
  assert.throws(
    () => starterCatalogPage.parse({ rows: [], total: 2, unfilteredTotal: 1 }),
    /Invalid catalog/,
  );
});
