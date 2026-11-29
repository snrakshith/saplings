import { Link } from 'react-router-dom';
import { routes } from '../routes.js';
import { useLocale } from '../../core/locale.js';

export function Sidebar({ currentPath }: { currentPath: string }) {
  const { t } = useLocale();
  return (
    <aside className="sidebar">
      <nav aria-label="Main navigation">
        {routes.map(({ path, label }) => (
          <Link key={path} to={path} aria-current={currentPath === path ? 'page' : undefined}>
            {t('nav.' + (path === '/' ? 'home' : path.slice(1))) || label}
          </Link>
        ))}
      </nav>
    </aside>
  );
}
