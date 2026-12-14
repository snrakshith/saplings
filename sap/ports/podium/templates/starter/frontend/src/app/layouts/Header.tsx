import { Link } from 'react-router-dom';

export function Header() {
  return (
    <header className="site-header">
      <Link className="brand" to="/">
        Saplings Starter
      </Link>
    </header>
  );
}
