import { Link } from 'react-router-dom';
import { RequireSession } from '../../app/RequireSession.js';
import { categoryGuide } from './category-guide.js';
import { WorkspaceProfile } from '../settings/WorkspaceProfile.js';

/** Starting point that projects can extend with application-specific onboarding steps. */
export function Onboarding() {
  return (
    <>
      <h1>Get started</h1>
      <p>
        Sign in and set up a workspace profile. Your application can add its own onboarding steps.
      </p>
      <RequireSession>
        <WorkspaceProfile />
        {categoryGuide && (
          <section className="capability-card">
            <h2>{categoryGuide.title} onboarding</h2>
            <ol>
              {categoryGuide.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
            <Link to="/category">Open your application</Link>
          </section>
        )}
        <p>
          <Link to="/dashboard">Explore capabilities</Link>
        </p>
      </RequireSession>
    </>
  );
}
