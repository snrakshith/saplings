import type { Router } from 'express';
import type { ModuleId } from '../../shared/modules.ts';
import type { Repositories } from '../db/contracts.ts';
import { sizaRouter } from '../modules/siza/router.ts';
import {pulseOperationsRouter} from '../modules/pulse/operations-router.ts';
import { pulseRouter } from '../modules/pulse/router.ts';

import {workspaceGuard} from '../modules/siza/workspace-access.ts';
import { featureRouter } from '../modules/siza/feature-router.ts';

import { learningRouter } from '../modules/siza/learning-router.ts';

import { vaultaRouter } from '../modules/siza/vaulta-router.ts';

import { businessRouter } from '../modules/siza/business-router.ts';

import { schedulerRouter } from '../modules/siza/scheduler-router.ts';
import {sdkAdminRouter} from '../modules/siza/sdk-router.ts';
import {publishingRouter} from '../modules/siza/publishing-router.ts';
import {learningAdminRouter} from '../modules/siza/learning-admin-router.ts';
import {integrationRouter} from '../modules/siza/integration-router.ts';
import {supportRouter} from '../modules/siza/support-router.ts';
import {pulseFlagsRouter} from '../modules/pulse/flags-router.ts';
import {podiumRouter} from '../modules/podium/router.ts';
import {harborRouter} from '../modules/harbor/router.ts';
import {pigeonRouter} from '../modules/pigeon/router.ts';
import {kuberaRouter} from '../modules/kubera/router.ts';
import {kingsmanRouter} from '../modules/kingsman/router.ts';
import {analyticsRouter} from '../modules/pulse/analytics-router.ts';
import {HarborUpstreams} from '../modules/harbor/upstream.ts';
export function moduleRouters(repos: Repositories,harborUpstreams=HarborUpstreams.configured(process.env)): Record<ModuleId, Router> {
  const siza = sizaRouter(repos.configs, repos.identity, repos.transaction);
  siza.use('/integrations',integrationRouter(repos));
  siza.use('/publishing',workspaceGuard(repos,'publishing'),publishingRouter(repos));
  siza.use('/sdk',sdkAdminRouter(repos));
  siza.use('/scheduler',schedulerRouter(repos));
  siza.use('/support',supportRouter(repos));
  siza.use('/business', businessRouter(repos));
  siza.use('/vaulta', vaultaRouter(repos));
  siza.use('/learning-admin',workspaceGuard(repos,'learning-admin'),learningAdminRouter(repos));
  siza.use('/learning',workspaceGuard(repos,'learning'),learningRouter(repos));
  siza.use('/features',workspaceGuard(repos,'features'),featureRouter(repos.siza, repos.identity, repos.transaction));
  const pulse=pulseRouter(repos.events,repos.identity,repos.transaction);
  pulse.use('/operations',pulseOperationsRouter(repos));
  pulse.use('/flags',pulseFlagsRouter(repos));
  pulse.use('/analytics',analyticsRouter(repos));
  return {siza,pulse,podium:podiumRouter(repos),harbor:harborRouter(repos,harborUpstreams),pigeon:pigeonRouter(repos),kubera:kuberaRouter(repos),kingsman:kingsmanRouter(repos)};
}
