import type { Router } from 'express';
import type { ModuleId } from '../../shared/modules.ts';
import type { Repositories } from '../db/contracts.ts';
import { sizaRouter } from '../modules/siza/router.ts';
import { pulseRouter } from '../modules/pulse/router.ts';

import { featureRouter } from '../modules/siza/feature-router.ts';

import { learningRouter } from '../modules/siza/learning-router.ts';

export function moduleRouters(repos: Repositories): Partial<Record<ModuleId, Router>> {
  const siza = sizaRouter(repos.configs, repos.identity, repos.transaction);
  siza.use('/learning', learningRouter(repos));
  siza.use('/features', featureRouter(repos.siza, repos.identity, repos.transaction));
  return { siza, pulse: pulseRouter(repos.events, repos.identity, repos.transaction) };
}
