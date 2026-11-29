import { Link } from 'react-router-dom';
import { routes } from '../routes.js';

export function Sidebar({ currentPath }: { currentPath: string }) {
  return (
    <aside className="sidebar">
      <nav aria-label="Main navigation">
        {routes.map(({ path, label }) => (
          <Link key={path} to={path} aria-current={currentPath === path ? 'page' : undefined}>
            {label}
          </Link>
        ))}
      </nav>
    </aside>
  );
}
