# Releasing Sapling packages

The reusable libraries under `packages/` publish publicly as `@saplings/*`.
The root workspace (`saplings`), templates, example apps, and demos are private.
Only non-private `@saplings/*` workspace libraries directly under `packages/`
with public publish access may be released. CI and the release workflow enforce
this boundary before Changesets runs. Package versions are
independent. The root version tracks the SDK repository's readiness evidence. A consolidation must
never reset a released package name to a lower version: the release workflow checks
source versions against the public registry's latest tags before planning.

## Prepare and review a release

1. Run `pnpm changeset` for each change that should ship. Select the affected
   packages and choose a semantic version bump.
2. Merge the changeset to `main`. With `NPM_RELEASE_ENABLED=true`, the **npm Release** workflow creates or updates
   the version PR with package versions, changelogs, the SAP template package snapshot,
   and the pnpm lockfile.
3. Review and merge the version PR. The workflow installs the frozen lockfile,
   builds and tests the workspace, verifies the compiled code and type
   declarations in the exact release tarballs, and publishes unpublished
   versions to npm. GitHub tags and releases record what was published. The
   workflow verifies exact library versions against the public registry with a
   bounded propagation retry. Generated-template installation, testing and builds
   are independent SAP Qualification checks (local packs on PRs, public registry
   on manual dispatch); they are not npm release jobs.

Run **npm Release** manually on `main` with `preview` enabled (the default) to see the
Changesets mode, apply pending version bumps in the runner, and download the
verified tarballs. Preview needs no npm credentials. Run `pnpm run release:verify` for the same package checks locally.
`pnpm run release:version` can prepare the version commit on a branch if the
GitHub Actions version PR setting is disabled.

## Configure the first release

- Under **GitHub Settings → Actions → General**, allow GitHub Actions to create
  pull requests if you want Changesets to maintain the version PR automatically.
- For the initial publish, add the GitHub Actions secret `NPM_TOKEN` using a
  short-lived [granular npm token](https://docs.npmjs.com/creating-and-viewing-access-tokens/)
  from a user who can publish for the organization. Under **Packages and scopes**,
  grant **Read and write (publish and stage)** for `@saplings` and enable
  **Bypass 2FA** for the non-interactive publish.
- After completing the applicable release checks and confirming distribution
  rights for the Murphi-derived UI assets, set the GitHub Actions repository
  variable `NPM_RELEASE_ENABLED` to `true` for automatic releases on pushes to
  `main`. To run a live release manually, select `main` and clear `preview`.
  Changesets opens a version PR when changesets are pending. Merge that PR
  before publishing the bumped versions in a subsequent run. The automatic main-push run is intentionally disabled until the repository variable is set. If GitHub requires approval for checks on the bot-created version PR, approve those checks and wait for the normal merge gates. Never merge solely to unblock publication.
- After the packages exist, configure an [npm trusted publisher](https://docs.npmjs.com/trusted-publishers/)
  for each package. Use owner `snrakshith`, repository `saplings`, workflow
  `npm-release.yml`, and allow `npm publish`. Then remove `NPM_TOKEN` so later
  releases use GitHub OIDC.

Replace package dependencies and imports that use `@sapling/` with `@saplings/`.

## Inspect a published package

Use the npm package's version selector or `npm view @saplings/middleware version`
to inspect the current `latest` tag. The older `0.0.0-stage` entries are placeholders. You can inspect
the released files with `npm pack @saplings/middleware@latest --dry-run`.
