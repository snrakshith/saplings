import { Button } from '@saplings/murphi-ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { post, useStarterFetch } from '../../lib/api.js';
import { currentSessionGeneration } from '../../core/session-generation.js';

const endpoint = '/api/starter/profile';
const areas = [
  ['identity', 'Identity'],
  ['observability', 'Observability'],
  ['providers', 'Providers'],
] as const;

type Profile = { displayName: string; interests: string[] };

export function WorkspaceProfile() {
  const { data, error } = useStarterFetch<Profile>(endpoint);
  const cache = useQueryClient();
  const save = useMutation({
    mutationFn: (profile: Profile) => post<Profile>(endpoint, profile),
    onMutate: () => currentSessionGeneration(),
    onSuccess: (profile, _variables, generation) => {
      if (generation === currentSessionGeneration())
        cache.setQueryData(['starter', endpoint], profile);
    },
  });

  return (
    <section className="capability-card">
      <h2>Workspace profile</h2>
      {error && <p role="alert">{error}</p>}
      {data && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            save.mutate({
              displayName: String(form.get('displayName') ?? ''),
              interests: form.getAll('interests').map(String),
            });
          }}
        >
          <label className="catalog-search">
            Display name
            <input name="displayName" defaultValue={data.displayName} required maxLength={64} />
          </label>
          <fieldset>
            <legend>Areas of interest</legend>
            {areas.map(([key, label]) => (
              <label key={key}>
                <input
                  name="interests"
                  type="checkbox"
                  value={key}
                  defaultChecked={data.interests.includes(key)}
                />
                {label}
              </label>
            ))}
          </fieldset>
          <Button type="submit" disabled={save.isPending}>
            Save profile
          </Button>
          {save.isSuccess && <p role="status">Workspace profile saved.</p>}
          {save.isError && (
            <p role="alert">
              {save.error instanceof Error ? save.error.message : 'Could not save the profile.'}
            </p>
          )}
        </form>
      )}
    </section>
  );
}
