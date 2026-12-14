import { Component, Suspense, lazy } from 'react';
import type { ReactNode } from 'react';
import { Link, Route, Routes } from 'react-router-dom';
import { modules, modulePath } from '../../shared/modules.ts';
import type { ModuleDefinition } from '../../shared/modules.ts';
import { useSession } from './session.tsx';
import Settings from './Settings.tsx';
import SharedFile from '../modules/siza/SharedFile.tsx';
import PublicPage from '../modules/siza/PublicPage.tsx';
import OidcCallback from './OidcCallback.tsx';
import { Shell } from './Shell.tsx';
import { Notice, Panel } from '../components/primitives.tsx';

const Harbor=lazy(()=>import('../modules/harbor/Page.tsx'));
const Pigeon=lazy(()=>import('../modules/pigeon/Page.tsx'));
const Kubera=lazy(()=>import('../modules/kubera/Page.tsx'));
const Podium=lazy(()=>import('../modules/podium/Page.tsx'));
const Siza = lazy(() => import('../modules/siza/Page.tsx'));
const Pulse = lazy(() => import('../modules/pulse/Page.tsx'));
class RouteBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed ? <Notice error>Unable to load this page. Reload or select another module.</Notice> : this.props.children;
  }
}
function Overview() {
  return <><h1>Workspace overview</h1><p>One application for seven native product modules.</p>
    <div className="module-grid">{modules.map((m) => <Link className="module-card" to={modulePath(m.id)} key={m.id}>
      <strong>{m.name}</strong><span>{m.scope}</span><small className={'status ' + m.status}>{m.status}</small>
    </Link>)}</div></>;
}
function ProductPage({ module }: { module: ModuleDefinition }) {
  const { principal } = useSession();
  return <><h1>{module.name}</h1><p>{module.scope}</p>
    <RouteBoundary key={module.id + ':' + (principal?.sessionId ?? 'anonymous')}><Suspense fallback={<Notice>Loading module…</Notice>}>
      {module.id === 'siza' ? <Siza /> : module.id === 'pulse' ? <Pulse /> : module.id==='podium'?<Podium/>:module.id==='kingsman'?<Settings key={principal?.sessionId??'anonymous'}/>:module.id==='harbor'?<Harbor/>:module.id==='pigeon'?<Pigeon/>:module.id==='kubera'?<Kubera/>:
        <Panel title="Implementation planned"><p>This module is not yet available. Its native capabilities are tracked separately.</p></Panel>}
    </Suspense></RouteBoundary>
  </>;
}
export function App() {
  const { principal } = useSession();
  return <Routes>
    <Route path="/share/vaulta" element={<SharedFile />} />
    <Route path="/public/:tenant/:feature/:id" element={<PublicPage />} />
    <Route element={<Shell />}>
      <Route index element={<Overview />} />
      <Route path="/oidc/callback" element={<OidcCallback />} />
      <Route path="/settings" element={<Settings key={principal?.sessionId ?? 'anonymous'} />} />
      {modules.map((m) => <Route key={m.id} path={modulePath(m.id)} element={<ProductPage module={m} />} />)}
      <Route path="*" element={<><h1>Page not found</h1><Link to="/">Return to overview</Link></>} />
    </Route>
  </Routes>;
}
