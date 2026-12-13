import express from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { timingSafeEqual, createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { modules } from '../shared/modules.mjs';
import { configInput, eventInput, nextVersion } from './domain.mjs';

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const digest = (value) => createHash('sha256').update(value).digest();

export async function createApp(db, token, dist) {
  if (typeof token !== 'string' || token.length < 32) throw new Error('SAP_OPERATOR_TOKEN must have at least 32 characters');
  const configs = db.collection('siza_config_versions');
  const events = db.collection('pulse_events');
  await configs.createIndex({ name: 1, revision: -1 }, { unique: true });
  await events.createIndex({ projectId: 1, environment: 1, eventId: 1 }, { unique: true });
  await events.createIndex({ projectId: 1, environment: 1, receivedAt: -1 });

  const app = express();
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(express.json({ limit: '256kb' }));
  app.get('/api/health', (_req, res) => res.json({ status: 'alive' }));
  app.get('/api/ready', wrap(async (_req, res) => {
    try {
      await db.command({ ping: 1 });
      res.json({ status: 'ready' });
    } catch {
      res.status(503).json({ status: 'not_ready' });
    }
  }));
  app.use('/api', rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: 'draft-7', legacyHeaders: false }));
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    const match = /^Bearer (.+)$/.exec(req.get('authorization') ?? '');
    if (!match || !timingSafeEqual(digest(match[1]), digest(token))) return res.status(401).json({ error: 'unauthorized' });
    next();
  });
  app.get('/api/modules', (_req, res) => res.json({ modules }));
  app.get('/api/siza/config', wrap(async (_req, res) => {
    const items = await configs.aggregate([
      { $sort: { name: 1, revision: -1 } },
      { $group: { _id: '$name', item: { $first: '$$ROOT' } } },
      { $replaceRoot: { newRoot: '$item' } },
      { $sort: { name: 1 } }, { $limit: 200 }, { $project: { _id: 0 } },
    ]).toArray();
    res.json({ count: items.length, configs: items });
  }));
  app.get('/api/siza/config/:name/latest', wrap(async (req, res) => {
    const item = await configs.findOne({ name: req.params.name }, { sort: { revision: -1 }, projection: { _id: 0 } });
    if (!item) return res.status(404).json({ error: 'not_found' });
    res.json(item);
  }));
  app.post('/api/siza/config', wrap(async (req, res) => {
    const input = configInput(req.body);
    if (!input) return res.status(400).json({ error: 'invalid_config' });
    for (let attempt = 0; attempt < 5; attempt++) {
      const latest = await configs.findOne({ name: input.name }, { sort: { revision: -1 } });
      const item = { name: input.name, data: input.data, revision: (latest?.revision ?? 0) + 1,
        version: nextVersion(latest?.version, input.bumpType), createdAt: new Date() };
      try {
        await configs.insertOne({ ...item });
        return res.status(201).json(item);
      } catch (error) {
        if (error.code !== 11000) throw error;
      }
    }
    return res.status(409).json({ error: 'concurrent_update_retry' });
  }));
  app.get('/api/pulse/events', wrap(async (req, res) => {
    const projectId = req.query.projectId;
    const environment = req.query.environment;
    if (typeof projectId !== 'string' || !['development', 'staging', 'production'].includes(environment))
      return res.status(400).json({ error: 'invalid_scope' });
    const items = await events.find({ projectId, environment }, { projection: { _id: 0 } })
      .sort({ receivedAt: -1, eventId: 1 }).limit(100).toArray();
    res.json({ items });
  }));
  app.post('/api/pulse/events', wrap(async (req, res) => {
    const item = eventInput(req.body);
    if (!item) return res.status(400).json({ error: 'invalid_event' });
    const { projectId, environment, eventId } = item;
    const result = await events.updateOne({ projectId, environment, eventId }, { $setOnInsert: item }, { upsert: true });
    res.status(result.upsertedCount ? 202 : 200).json({ eventId, accepted: Boolean(result.upsertedCount) });
  }));
  app.use('/api', (_req, res) => res.status(404).json({ error: 'not_implemented_or_not_found' }));
  if (dist && existsSync(resolve(dist, 'index.html'))) {
    app.use(express.static(dist));
    app.get('*', (_req, res) => res.sendFile(resolve(dist, 'index.html')));
  }
  app.use((error, _req, res, next) => {
    if (res.headersSent) return next(error);
    const status = error.status === 400 || error.status === 413 ? error.status : 500;
    res.status(status).json({ error: status === 500 ? 'internal_error' : 'invalid_request' });
  });
  return app;
}
