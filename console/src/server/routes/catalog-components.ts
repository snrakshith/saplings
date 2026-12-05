import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { InputError } from '../input.js';
import { currentOperator } from '../middleware/access.js';
import type { ConsoleStore } from '../store.js';

export function catalogComponentRoutes(store: ConsoleStore) {
  const router = Router();
  const base = '/projects/:projectId/catalog-components';
  router.get(base, (req, res) => {
    const project = store.project(req.params.projectId);
    res.json(store.catalogComponents.list(project.id, req.query));
  });
  router.post(base, (req, res) => {
    const project = store.project(req.params.projectId);
    if (!['admin', 'editor'].includes(currentOperator(res).role))
      throw new InputError('Catalog editor required.', 403);
    res.status(201).json(store.catalogComponents.create(project.id, req.body));
  });
  router.get(base + '/:componentId', (req, res) => {
    const { projectId, componentId } = req.params;
    if (typeof projectId !== 'string' || typeof componentId !== 'string')
      throw new InputError('Invalid catalog scope.');
    res.json(store.catalogComponents.get(store.project(projectId).id, componentId));
  });
  router.get(base + '/:componentId/:direction', (req, res) => {
    const { projectId, componentId, direction } = req.params;
    if (typeof projectId !== 'string' || typeof componentId !== 'string')
      throw new InputError('Invalid catalog scope or direction.');
    const project=store.project(projectId),actor=currentOperator(res);
    if(direction==='repository-evidence'){res.json({evidence:store.catalogComponents.repositoryEvidence(project.id,componentId)});return;}
    if(direction==='ownership'){
      const component=store.catalogComponents.get(project.id,componentId);
      const event={actor:actor.id,method:'GET',action:'catalog.component.ownership',project:project.id,tenant:null,environment:null,requestId:randomUUID()};
      store.appendConsoleAudit({...event,status:null});
      try{
        const detail=store.developerTeams.detail(project.id,component.owner,actor);
        store.appendConsoleAudit({...event,status:200});
        res.json({state:'verified',team:detail.team,members:detail.members.map(m=>({principal:m.principal,roleId:m.roleId}))});
      }catch(error){
        if(!(error instanceof InputError)||![403,404].includes(error.status))throw error;
        store.appendConsoleAudit({...event,status:error.status});
        res.json({state:'unavailable',team:null,members:[]});
      }
      return;
    }
    if(direction!=='incoming'&&direction!=='outgoing')throw new InputError('Invalid dependency direction.');
    res.json(store.catalogComponents.dependencies(project.id, componentId, direction, req.query.after));
  });
  router.post(base + '/:componentId/:action', async (req, res) => {
    const { projectId, componentId, action } = req.params;
    if (typeof projectId !== 'string' || typeof componentId !== 'string')
      throw new InputError('Invalid catalog scope.');
    const project = store.project(projectId);
    const role = currentOperator(res).role;
    if (action === 'dependencies') {
      if (!['admin', 'editor'].includes(role)) throw new InputError('Catalog editor required.', 403);
      res.json(store.catalogComponents.setDependencies(project.id, componentId, req.body));
    } else if(action==='repository-refresh'){
      if(!['admin','editor'].includes(role))throw new InputError('Catalog editor required.',403);
      res.json(await store.catalogComponents.refreshRepositoryEvidence(project.id,componentId,currentOperator(res).id,req.body));
    } else if (action === 'archive') {
      if (!['admin', 'operator'].includes(role)) throw new InputError('Catalog operator required.', 403);
      res.json(store.catalogComponents.archive(project.id, componentId, req.body));
    } else {
      throw new InputError('Unknown catalog operation.', 404);
    }
  });
  return router;
}
