import { test } from 'vitest';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createClient, ClientError } from '../packages/client/dist/index.js';
import { SaplingsProvider, usePermission, useFeatureFlag } from '../packages/react/dist/index.js';
import { createMockFetch, jsonResponse } from '../packages/testing/dist/index.js';
import { validateForm, SchemaForm } from '../packages/forms/dist/index.js';
import { createStore, subscribeSelector } from '../packages/state/dist/index.js';
import { createTranslator, textDirection } from '../packages/i18n/dist/index.js';
import { DataGrid, paginate } from '../packages/data-grid/dist/index.js';
import { BarChart } from '../packages/charts/dist/index.js';
import { search } from '../packages/search/dist/index.js';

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
