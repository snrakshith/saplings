import { NavLink, Outlet } from 'react-router-dom';
import { modules, modulePath } from '../../shared/modules.ts';
import { useSession } from './session.tsx';
import { Field, Button } from '../components/primitives.tsx';

export function Shell() {
  const { token, setToken } = useSession();
  return <div className="shell">
    <a className="skip-link" href="#main-content">Skip to content</a>
    <aside className="sidebar">
      <NavLink to="/" className="brand" end>SAP <span>Workspace</span></NavLink>
      <nav aria-label="Products">
        <NavLink to="/" end>Overview</NavLink>
        {modules.map((module) => <NavLink key={module.id} to={modulePath(module.id)}>
          <span>{module.name}</span><small className={'status ' + module.status}>{module.status}</small>
        </NavLink>)}
      </nav>
    </aside>
    <div className="workspace">
      <header className="topbar">
        <span className="preview">Local development preview</span>
        <div className="session">
          <Field label="Operator token"><input type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} /></Field>
          <Button type="button" onClick={() => setToken('')} disabled={!token}>Clear</Button>
        </div>
      </header>
      <main id="main-content" tabIndex={-1} className="main"><Outlet /></main>
    </div>
  </div>;
}
