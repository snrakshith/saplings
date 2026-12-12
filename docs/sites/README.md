# Saplings documentation site

Mintlify renders this directory. The repository stores the site configuration and content. Mintlify provides the hosting service separately and its CLI is distributed under the Elastic License 2.0.

## Preview locally

From the repository root, sync the package references, compile the workspace and prepare a disposable preview containing the generated API declaration pages.

```bash
pnpm run docs:site:sync
pnpm run build:all
preview="$(mktemp -d)/site"
node scripts/prepare-docs-site.mjs "$preview"
cd "$preview"
npx --yes mint@4.3.76 dev
```

The CLI prints the preview URL. Run `npx --yes mint@4.3.76 broken-links` in this directory to check links using Mintlify.

## Documentation ownership

- Root `README.md` is the product entry point; root `SETUP.md` owns complete monorepo setup and troubleshooting. Link to it from the site rather than duplicating it.
- `docs/sites/` is the canonical home of maintained cross-package developer, architecture, onboarding, deployment, security and testing guides.
- `packages/*/README.md` is the canonical package reference distributed with npm. `docs/sites/packages/*.mdx` is a generated mirror; never edit it by hand.
- `platforms/podium/templates/starter/README.md` and `platforms/podium/README.md` own executable integration and local operator setup. The site links to them for detailed commands.
- The rest of `docs/` owns generated inventories, feature specifications, engineering trackers and historical evidence. Legacy guide paths are compatibility links to the site, not a second editable guide.
- Architecture documentation is split into [PRD](architecture/prd.mdx), [HLD](architecture/hld.mdx) and [LLD](architecture/lld.mdx). Keep product requirements, system design and implementation contracts in their respective pages; the overview is navigation only.
- Add new general guides to the site's navigation and link to detailed engineering records rather than copying them.

## Maintain content

- Edit the npm README in `packages/<name>/README.md` for a package reference, then run `pnpm run docs:site:sync` from the repository root. Commit both files.
- API declaration pages are staged from package manifests and built types by `scripts/prepare-docs-site.mjs`; never commit the staged output. Run `pnpm exec vitest run --config vitest.config.mts tests/docs-examples.test.mjs` after building to check selected exact tutorial snippets.
- Edit other pages directly and update `docs.json` when adding routes to the sidebar.
- Run `pnpm run docs:site:check` to check that package references are current and every navigation route resolves.

## Publish to GitHub Pages

Automatic pull-request execution is temporarily paused. The Documentation Pages workflow supports manual runs: a non-main branch builds and validates documentation and both UI Storybooks without deploying; a manual run on `main` builds and deploys all three together to [Saplings documentation](https://snrakshith.github.io/saplings/). Restore automatic PR checks before release.

- [Murphi UI Storybook](https://snrakshith.github.io/saplings/storybook/web/)
- [Murph App UI Storybook](https://snrakshith.github.io/saplings/storybook/app/)
- [Develop the Storybooks locally](storybook/README.md)

Set the repository's Pages source to **GitHub Actions**. The workflow reads the production base path from Pages and checks pull request builds with the repository path. To reproduce that build locally, run from the repository root.

```bash
pnpm install --frozen-lockfile
bash scripts/build-docs-pages.sh /saplings "$(mktemp -d)/site"
```
