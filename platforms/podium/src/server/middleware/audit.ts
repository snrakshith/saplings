import { randomUUID } from 'node:crypto';
import type { RequestHandler } from 'express';
import type { AuditRepository } from '../audit-repository.js';
import { trackRequest } from '../hosting-security.js';
import { currentOperator } from './access.js';

const safeKey = (value: string | undefined) =>
  value && /^[a-zA-Z0-9_.:-]{1,128}$/.test(value) ? value : null;

/** Append intent before mutation and outcome after response; never persist bodies, tokens or query strings. */
export function auditRequests(store: AuditRepository): RequestHandler {
  return async (req, res, next) =>
    trackRequest(req, async () => {
      if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return next();
      const parts = req.path.split('/').slice(1);
      const project = parts[0] === 'projects' ? safeKey(parts[1]) : null;
      const tenant = parts[2] === 'tenants' ? safeKey(parts[3]) : null;
      const environment =
        parts[2] === 'infrastructure' ||
        parts[2] === 'scorecards' ||
        parts[2] === 'security-evidence'
          ? safeKey(parts[3])
          : parts[4] === 'environments'
            ? safeKey(parts[5])
            : parts[4] === 'services'
              ? (safeKey(req.get('x-saplings-environment')) ?? 'default')
              : null;
      let action =
        parts[2] === 'infrastructure'
          ? 'infrastructure.request'
          : parts.length === 1 && parts[0] === 'projects'
            ? 'project.create'
            : parts.length === 3 && parts[2] === 'tenants'
              ? 'tenant.create'
              : parts.length === 4 && tenant
                ? 'tenant.config'
                : parts[4] === 'services'
                  ? 'service.request'
                  : parts[4] === 'environments' && parts[6] === 'platform'
                    ? parts[7] === 'review'
                      ? 'environment.platform-review'
                      : 'environment.platform'
                    : parts[4] === 'setup' || parts[6] === 'setup'
                      ? 'setup.request'
                      : 'other.request';
      if (parts.length === 3 && parts[2] === 'name') action = 'project.rename';
      if (parts.length === 5 && parts[4] === 'name' && tenant) action = 'tenant.rename';
      if (parts[4] === 'environments' && parts[6] === 'platform' && parts[7] === 'promote')
        action = 'environment.platform-promote';
      if (parts[4] === 'environments' && parts[6] === 'harbor-runtime')
        action =
          'harbor.runtime.' +
          (['preview', 'propose', 'approve', 'rollback'].includes(parts[7]) ? parts[7] : 'request');
      if (parts[4] === 'environments' && parts[6] === 'runtime-tenant')
        action =
          parts[7] === 'offboarding' ? 'tenant.runtime.offboarding' : 'tenant.runtime.lifecycle';
      if(parts[4]==='environments'&&parts[6]==='delivery-platform'&&parts[7]==='runtime')
        action='delivery.runtime.'+(['approve','cancel'].includes(parts[10]??'')?parts[10]:parts[9]==='preview'?'preview':'request');
      if (parts[4] === 'environments' && parts[6] === 'delivery-platform' && parts[7] === 'websites')
        action = parts[8] === 'previews' ? 'flow.preview.retire' : parts[8] === 'domains' ? (parts[9] === 'verify' ? 'flow.domain.verify' : 'flow.domain.request') : parts[9] === 'approve' ? 'flow.website.approve' : parts[9] === 'select' ? 'flow.website.select' : 'flow.website.request';
      if (parts[4] === 'environments' && parts[6] === 'adapters')
        action =
          'adapter.' +
          (['draft', 'approve', 'probe', 'revoke'].includes(parts[8]) ? parts[8] : 'request');
      if (parts[2] === 'security-evidence')
        action =
          'security.' +
          ([
            'ingest',
            'assign',
            'transition',
            'proof',
            'request-exception',
            'approve-exception',
            'associate-release',
          ].includes(parts[4])
            ? parts[4]
            : 'request');
      if (parts[2] === 'scorecards')
        action =
          'scorecard.' + (['draft', 'approve', 'ingest'].includes(parts[4]) ? parts[4] : 'request');
      if (parts[2] === 'applications' || parts[2] === 'application-operations')
        action = parts.length === 3 ? 'application.create' : 'application.operation';
      if (parts[2] === 'developer-teams')
        action = parts.length === 3 ? 'developer.team.create' : 'developer.team.operation';
      if (parts[2] === 'catalog-components')
        action =
          parts.length === 3
            ? 'catalog.component.create'
            : parts[4] === 'archive'
              ? 'catalog.component.archive'
              : parts[4] === 'repository-refresh'
                ? 'catalog.component.repository-refresh'
                : 'catalog.component.dependencies';
      if (parts[2] === 'software-releases')
        action = parts.length === 3 ? 'software.release.create' : 'software.release.transition';
      if (parts[0] === 'project-provisioning')
        action =
          parts[1] === 'preview'
            ? 'project.provisioning.preview'
            : parts[1] === 'mock-operations'
              ? 'project.provisioning.simulate'
              : 'project.provisioning.live';
      if (parts[0] === 'platform-organizations' && parts[2] === 'admin')
        action = 'organization.admin.request';
      if (parts[0] === 'platform-organizations' && parts[1] === 'create')
        action = 'organization.create';
      if (parts[0] === 'platform-organizations' && parts[1] === 'accept')
        action = 'organization.invitation.accept';
      if (parts[0] === 'emergency-access') action = 'auth.emergency.request';
      if (parts[4] === 'services' && parts[5] === 'config' && parts[7] === 'cross-runtime')
        action = 'config.cross-runtime';
      if (parts[0] === 'operator-grants')
        action = parts[2] === 'revoke' ? 'operator.grant.revoke' : 'operator.grant.issue';
      const event = {
        actor: currentOperator(res).id,
        method: req.method,
        action,
        project,
        tenant,
        environment,
        requestId: randomUUID(),
      };
      await store.appendConsoleAudit({ ...event, status: null });
      res.locals.auditRequestId = event.requestId;
      if (res.destroyed) return;
      const outcome = new Promise<number>((resolve) => {
        res.once('finish', () => resolve(res.statusCode));
        res.once('close', () => resolve(res.writableFinished ? res.statusCode : 499));
      });
      // Start before next so disconnect/drain cannot close the repository while
      // an asynchronous outcome append is still in flight.
      void trackRequest(req, async () => {
        try {
          await store.appendConsoleAudit({ ...event, status: await outcome });
        } catch {
          console.error('Console audit outcome could not be persisted.');
        }
      }).catch(() => console.error('Console audit outcome could not be tracked.'));
      next();
    });
}
