import { useState } from 'react';
import type { ConsoleSession, ProjectSummary } from '../../contracts.js';
import { consoleApi } from '../api.js';
import { Console } from './Console.js';
import { tokens } from './theme.js';
import { UnlockConsole } from './UnlockConsole.js';
import { CustomerPortal } from './CustomerPortal.js';

export function App() {
  const [customer, setCustomer] = useState(false);
  const [session, setSession] = useState<{
    token: string;
    projects: ProjectSummary[];
    operator: ConsoleSession;
  }>();
  return (
    <div style={tokens}>
      {customer ? (
        <CustomerPortal close={() => setCustomer(false)} />
      ) : session ? (
        <Console
          token={session.token}
          initial={session.projects}
          operator={session.operator}
          lock={() => setSession(undefined)}
        />
      ) : (
        <UnlockConsole
          openCustomer={() => setCustomer(true)}
          unlock={async (token) => {
            const api = consoleApi(token);
            const [projects, operator] = await Promise.all([
              api<ProjectSummary[]>('/projects'),
              api<ConsoleSession>('/session'),
            ]);
            setSession({ token, projects, operator });
          }}
        />
      )}
    </div>
  );
}
