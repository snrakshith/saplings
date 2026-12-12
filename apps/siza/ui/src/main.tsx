import React, { lazy, Suspense } from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppWrapper } from './common/layout/index';
const Config = lazy(() => import('./config/App').then(m => ({ default: m.ConfigApp })));
const DCS = lazy(() => import('./dcs/App').then(m => ({ default: m.DCSApp })));
const Editor = lazy(() => import('./editor/App').then(m => ({ default: m.CMSApp })));
const Forma = lazy(() => import('./forma/SizaModule'));
const LMS = lazy(() => import('./lms/SizaModule.jsx'));
const TaskMaster = lazy(() => import('./task-master/SizaModule'));
const Vaulta = lazy(() => import('./vaulta/App'));
const ContentStudio = lazy(() => import('./content-studio/App'));
const WebBuilder = lazy(() => import('./web-builder/SizaModule.jsx'));

const WorkspaceIntegrations=lazy(()=>import('./common/WorkspaceIntegrations'));
const WorkspaceRecovery=lazy(()=>import('./common/WorkspaceRecovery'));
const WorkspaceMembers = lazy(() => import('./common/WorkspaceMembers'));
const SupportPortal=lazy(()=>import('./business-suite/SupportWorkspace'));
const BusinessSuite = lazy(() => import('./business-suite/App'));

function Platform() {
  return <BrowserRouter><Routes>
    <Route path="/config/*" element={<Config />} />
    <Route path="/cms/*" element={<Editor />} />
    <Route path="/dcs/*" element={<DCS />} />
    <Route path="/" element={<Navigate to="/config" replace />} />
    <Route path="*" element={<Navigate to="/config" replace />} />
  </Routes></BrowserRouter>;
}
function App() {
  const pathname = window.location.pathname;
  const domain = pathname.split('/')[1];
  const publicForm = domain === 'f' || (domain === 'forma' && pathname.startsWith('/forma/f/'));
  const view = pathname==='/workspace/integrations'? <WorkspaceIntegrations/> : pathname==='/workspace/recovery'? <WorkspaceRecovery/> : pathname==='/business-suite/support-portal' ? <SupportPortal api="/business-suite" token={sessionStorage.getItem('sapling_token')||''} portal/> : pathname==='/workspace/members' ? <WorkspaceMembers /> : domain === 'forma' || domain === 'form' || domain === 'f'
    ? <Forma basename={domain === 'forma' ? '/forma' : '/'} />
    : domain === 'lms' ? <LMS />
    : domain === 'task-master' ? <TaskMaster />
    : domain === 'vaulta' ? <Vaulta basename="/vaulta" />
    : domain === 'content-studio' ? <ContentStudio />
    : domain === 'web-builder' ? <WebBuilder />
    : domain === 'business-suite' ? <BusinessSuite />
    : <Platform />;
  const content=<Suspense fallback={<div className="siza-feature-content" role="status">Loading…</div>}>{view}</Suspense>;
  return publicForm ? content : <AppWrapper>{content}</AppWrapper>;
}
ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>);
