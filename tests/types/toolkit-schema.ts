import { z } from '@saplings/uikit/validations';
import { validateSchema } from '../../packages/uikit/dist/forms/index.js';
const schema = z.object({ email: z.string().email() });
const result = validateSchema(schema, { email: 'a@example.test' });
void result;

import type { Endpoint, ClientOptions } from '../../packages/uikit/dist/client/index.js';
import type {
  SaplingsSession,
  AsyncState,
  AuthAdapter,
} from '../../packages/uikit/dist/react/index.js';
import type { MockRoute, RecordedRequest } from '../../packages/testing/dist/index.js';
import type { Field, FormErrors, ValidationIssue } from '../../packages/uikit/dist/forms/index.js';
import type { Store, PersistOptions } from '../../packages/uikit/dist/state/index.js';
import type { Message, Messages } from '../../packages/uikit/dist/i18n/index.js';
import type { Column, DataGridProps, GridProvider } from '../../packages/data-grid/dist/index.js';
import type { Point, BarDatum } from '../../packages/charts/dist/index.js';
import type {
  SearchOptions,
  Facet,
  SearchProvider,
} from '../../packages/utils/dist/search/index.js';

export type PublicContracts = [
  Endpoint<string, string>,
  ClientOptions,
  SaplingsSession,
  AsyncState<string>,
  AuthAdapter<string, string>,
  MockRoute,
  RecordedRequest,
  Field<{ name: string }>,
  FormErrors<{ name: string }>,
  ValidationIssue,
  Store<string>,
  PersistOptions<string>,
  Message,
  Messages,
  Column<string>,
  DataGridProps<string>,
  GridProvider<string>,
  Point,
  BarDatum,
  SearchOptions<string>,
  Facet<string>,
  SearchProvider<string, string>,
];

import type { DatabaseSync } from 'node:sqlite';
import { createSqliteSearch, type SearchScope } from '../../packages/utils/dist/search/index.js';
import { createCookieSessionAdapter } from '../../packages/uikit/dist/react/index.js';
import {
  createStarterSessionClient,
  type StarterSession,
  type StarterLogin,
} from '../../packages/uikit/dist/client/index.js';
export function verifySqliteConsumer(database: DatabaseSync) {
  return createSqliteSearch(database, (principal: SearchScope) => principal, String);
}
export function verifyCookieConsumer(baseUrl: string) {
  return createCookieSessionAdapter<StarterSession, StarterLogin>(
    createStarterSessionClient({ baseUrl }),
  );
}

import Chance from '@saplings/utils/chance';
import createError from '@saplings/utils/http-errors';

export function verifyImportedPackages() {
  const chance = new Chance('fixture');
  const email: string = chance.email({ domain: 'example.test' });
  const status: 404 = createError(404).status;
  const denied: 403 = new createError.Forbidden().statusCode;
  return { email, status, denied };
}
