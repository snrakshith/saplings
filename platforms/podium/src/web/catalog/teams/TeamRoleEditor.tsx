import { useState } from 'react';
import { Button } from '@saplings/murphi-ui';

type Permission = 'read' | 'invite';
type Rules = { allow: Permission[]; deny: Permission[] };
type Choice = 'inherit' | 'allow' | 'deny';
export type TeamRole = Rules & { id: string; name: string; status: string; revision: number };
type Revision = { roleId: string; revision: number };
type Preview = { affected: string[]; before: Rules; after: Rules; digest: string };
type RoleChange = Revision & { rules: Rules };

const choice = (role: Rules, permission: Permission): Choice =>
  role.deny.includes(permission) ? 'deny' : role.allow.includes(permission) ? 'allow' : 'inherit';

export function TeamRoleEditor({
  role,
  busy,
  run,
  preview,
  update,
  archive,
}: {
  role: TeamRole;
  busy: boolean;
  run: (action: () => Promise<void>) => Promise<void>;
  preview: (change: RoleChange) => Promise<Preview>;
  update: (change: RoleChange & { reviewDigest: string }) => Promise<void>;
  archive: (revision: Revision) => Promise<void>;
}) {
  const [read, setRead] = useState<Choice>(() => choice(role, 'read'));
  const [invite, setInvite] = useState<Choice>(() => choice(role, 'invite'));
  const [review, setReview] = useState<Preview>();
  const rules: Rules = { allow: [], deny: [] };
  for (const [permission, value] of [
    ['read', read],
    ['invite', invite],
  ] as const) {
    if (value !== 'inherit') rules[value].push(permission);
  }
  const change = { roleId: role.id, revision: role.revision, rules };
  const fields = [
    { permission: 'Read team', value: read, set: setRead },
    { permission: 'Invite members', value: invite, set: setInvite },
  ];
  return (
    <details>
      <summary>
        {role.name} ({role.status})
      </summary>
      <p>Allowed: {role.allow.join(', ') || 'none'}</p>
      <p>Denied: {role.deny.join(', ') || 'none'}</p>
      {role.status === 'active' && (
        <>
          <fieldset disabled={busy}>
            <legend>Delegated team permissions for {role.name}</legend>
            {fields.map((field) => (
              <label key={field.permission}>
                {field.permission}
                <select
                  value={field.value}
                  onChange={(event) => {
                    const value = event.target.value;
                    if (value === 'inherit' || value === 'allow' || value === 'deny') {
                      field.set(value);
                      setReview(undefined);
                    }
                  }}
                >
                  <option value="inherit">Inherit</option>
                  <option value="allow">Allow</option>
                  <option value="deny">Deny</option>
                </select>
              </label>
            ))}
            <p>
              Only read and invite permissions are delegable. Project and environment grants are
              unchanged.
            </p>
            <Button
              type="button"
              onClick={() =>
                void run(async () => {
                  setReview(undefined);
                  setReview(await preview(change));
                })
              }
            >
              Preview role change
            </Button>
            {review && (
              <section aria-label="Role change impact">
                <p>Affected members: {review.affected.length}</p>
                <ul>
                  {review.affected.map((principal) => (
                    <li key={principal}>{principal}</li>
                  ))}
                </ul>
                <p>
                  Before: allow {review.before.allow.join(', ') || 'none'}; deny{' '}
                  {review.before.deny.join(', ') || 'none'}
                </p>
                <p>
                  After: allow {review.after.allow.join(', ') || 'none'}; deny{' '}
                  {review.after.deny.join(', ') || 'none'}
                </p>
                <Button
                  type="button"
                  onClick={() =>
                    void run(async () => {
                      setReview(undefined);
                      await update({ ...change, reviewDigest: review.digest });
                    })
                  }
                >
                  Apply reviewed role change
                </Button>
              </section>
            )}
            <Button
              type="button"
              onClick={() => {
                if (
                  window.confirm('Archive this role? Active assignments must be removed first.')
                ) {
                  setReview(undefined);
                  void run(() => archive({ roleId: role.id, revision: role.revision }));
                }
              }}
            >
              Archive role
            </Button>
          </fieldset>
        </>
      )}
    </details>
  );
}
