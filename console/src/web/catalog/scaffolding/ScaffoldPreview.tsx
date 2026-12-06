import { Batch9SourceDownload } from './Batch9Workspace.js';
import { useEffect, useState } from 'react';
import { Button } from '@saplings/murphi-ui';
import { type consoleApi, download, message } from '../../api.js';
import { FormError } from '../../forms/FormError.js';

type Plans = typeof import('virtual:saplings-console-scaffolds').default;

export function ScaffoldPreview({
  api,
  canInstall = false,
}: {
  api: ReturnType<typeof consoleApi>;
  canInstall?: boolean;
}) {
  const [plans, setPlans] = useState<Plans>([]);
  const [error, setError] = useState('');
  const [profile, setProfile] = useState('');
  const [file, setFile] = useState('');
  const [name, setName] = useState('saplings-console-preview');
  const [generated, setGenerated] = useState<Plans[number]['plan']>();
  const [busy, setBusy] = useState(false);
  const [installationEnabled, setInstallationEnabled] = useState(false);
  const [review, setReview] = useState<{
    name: string;
    digest: string;
    plan: Plans[number]['plan'];
    tool: string;
    arguments: Record<string, string>;
  }>();
  const [installed, setInstalled] = useState('');
  const [confirmation, setConfirmation] = useState('');
  useEffect(() => {
    let active = true;
    if (canInstall)
      void api<{ enabled: boolean }>('/scaffold-installation').then(
        (status) => {
          if (active) setInstallationEnabled(status.enabled);
        },
        () => {
          if (active) setInstallationEnabled(false);
        },
      );
    return () => {
      active = false;
    };
  }, [api, canInstall]);
  useEffect(() => {
    let active = true;
    import('virtual:saplings-console-scaffolds').then(
      ({ default: plans }) => {
        if (!active) return;
        setPlans(plans);
        setProfile(plans[0]?.id ?? '');
        setFile(plans[0]?.plan.files[0]?.path ?? '');
      },
      (error) => {
        if (active) setError(message(error));
      },
    );
    return () => {
      active = false;
    };
  }, []);
  const plan = review?.plan ?? generated ?? plans.find((entry) => entry.id === profile)?.plan;
  function generationRequest() {
    const category = profile.startsWith('category/');
    return {
      tool: category ? 'create_category_application' : 'create_application',
      arguments: category ? { name, category: profile.slice(9) } : { name, profile },
    };
  }
  function clearReview() {
    setReview(undefined);
    setConfirmation('');
    setInstalled('');
  }
  return (
    <section className="panel">
      <h2>MCP scaffold preview</h2>
      <p>
        The initial example is generated at build time. Customize the application name and invoke
        canonical MCP generation on the server. Review and download the plan; no commands are
        executed.
      </p>
      <FormError error={error} />
      <label className="field">
        Scaffold profile
        <select
          value={profile}
          disabled={busy}
          onChange={(event) => {
            setProfile(event.target.value);
            setGenerated(undefined);
            clearReview();
            setFile(
              plans.find((entry) => entry.id === event.target.value)?.plan.files[0]?.path ?? '',
            );
          }}
        >
          {plans.map(({ id }) => (
            <option key={id} value={id}>
              {id}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        Application name
        <input
          value={name}
          maxLength={64}
          disabled={busy}
          onChange={(event) => {
            setName(event.target.value);
            setGenerated(undefined);
            clearReview();
          }}
        />
      </label>
      <Button
        type="button"
        disabled={busy || !profile || !/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(name)}
        onClick={async () => {
          setBusy(true);
          setError('');
          try {
            clearReview();
            const next = await api<Plans[number]['plan']>(
              '/developer-tools',
              'POST',
              generationRequest(),
            );
            setGenerated(next);
            setFile(next.files[0]?.path ?? '');
          } catch (cause) {
            setError(message(cause));
          } finally {
            setBusy(false);
          }
        }}
      >
        Generate customized plan
      </Button>
      {canInstall && (
        <section className="panel">
          <h3>Reviewed local installation</h3>
          <p>
            {installationEnabled
              ? 'Create a new directory under the host-configured private scaffold root. No dependencies or commands are executed.'
              : 'Installation is disabled by the host. Download and review a plan instead.'}
          </p>
          {installationEnabled && (
            <>
              <Button
                type="button"
                disabled={busy || !profile || !/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(name)}
                onClick={async () => {
                  setBusy(true);
                  clearReview();
                  setError('');
                  try {
                    const request = generationRequest();
                    const result = await api<{
                      name: string;
                      digest: string;
                      plan: Plans[number]['plan'];
                    }>('/scaffold-installation/review', 'POST', request);
                    setReview({
                      ...result,
                      tool: request.tool,
                      arguments: Object.fromEntries(
                        Object.entries(request.arguments).filter(
                          (entry): entry is [string, string] => typeof entry[1] === 'string',
                        ),
                      ),
                    });
                    setFile(result.plan.files[0]?.path ?? '');
                  } catch (cause) {
                    setError(message(cause));
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Review exact generated files
              </Button>
              {review && (
                <>
                  <p style={{ overflowWrap: 'anywhere' }}>Review SHA-256: {review.digest}</p>
                  <label className="field">
                    Type application name to confirm installation
                    <input
                      value={confirmation}
                      disabled={busy}
                      onChange={(event) => setConfirmation(event.target.value)}
                    />
                  </label>
                  <Button
                    type="button"
                    disabled={busy || confirmation !== review.name}
                    onClick={async () => {
                      if (
                        !window.confirm(
                          'Create the reviewed local files? Existing directories are not overwritten.',
                        )
                      )
                        return;
                      setBusy(true);
                      setError('');
                      try {
                        const result = await api<{ name: string; files: string[] }>(
                          '/scaffold-installation/apply',
                          'POST',
                          {
                            tool: review.tool,
                            arguments: review.arguments,
                            digest: review.digest,
                            confirmation,
                          },
                        );
                        setInstalled(
                          result.name +
                            ': ' +
                            result.files.length +
                            ' files created; commands not executed.',
                        );
                        setConfirmation('');
                      } catch (cause) {
                        setError(message(cause));
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    Install reviewed files
                  </Button>
                </>
              )}
              {installed && <p role="status">{installed}</p>}
            </>
          )}
        </section>
      )}
      {plan && (
        <>
          <p>{plan.files.length} generated files</p>
          {plan.notes.map((note) => (
            <p key={note}>{note}</p>
          ))}
          <label className="field">
            Preview file
            <select value={file} onChange={(event) => setFile(event.target.value)}>
              {plan.files.map(({ path }) => (
                <option key={path} value={path}>
                  {path}
                </option>
              ))}
            </select>
          </label>
          <pre
            style={{
              whiteSpace: 'pre-wrap',
              overflowWrap: 'anywhere',
              maxHeight: '24rem',
              overflowY: 'auto',
            }}
          >
            {plan.files.find((entry) => entry.path === file)?.content}
          </pre>
          <h3>Suggested commands</h3>
          <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
            {plan.commands.join('\n')}
          </pre>
          <Button type="button" onClick={() => download(profile + '.generation-plan.json', plan)}>
            Download generation plan
          </Button>
          <Batch9SourceDownload api={api} plan={plan} />
        </>
      )}
    </section>
  );
}
