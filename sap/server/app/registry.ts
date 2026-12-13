import type { Router } from 'express';
import type { ModuleId } from '../../shared/modules.ts';
import type { Repositories } from '../db/contracts.ts';
import { sizaRouter } from '../modules/siza/router.ts';
import { pulseRouter } from '../modules/pulse/router.ts';

export function moduleRouters(repos: Repositories): Partial<Record<ModuleId, Router>> {
  return { siza: sizaRouter(repos.configs), pulse: pulseRouter(repos.events) };
}
