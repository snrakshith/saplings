import { Link } from 'react-router-dom';
import { RequireSession } from '../../app/RequireSession.js';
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
        <p>
          <Link to="/dashboard">Explore capabilities</Link>
        </p>
      </RequireSession>
    </>
  );
}
