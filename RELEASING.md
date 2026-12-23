# Releasing `@naturaldevcr/vue-mail-designer`

This repository publishes `packages/email-builder` to npm through GitHub Actions Trusted Publishing with OpenID Connect (OIDC). The release workflow is intentionally tag-only, uses the protected `release` environment, requires the tagged commit to already be merged into `origin/main`, and does not require `NPM_TOKEN` or `NODE_AUTH_TOKEN`.

## One-time npm Trusted Publisher setup

In npm package settings for `@naturaldevcr/vue-mail-designer`, add a Trusted Publisher with these exact fields:

- Provider: `GitHub Actions`
- Organization or user: `NaturalDevCR`
- Repository: `vue-mail-designer`
- Workflow filename: `publish.yml`
- Environment name: `release`
- Allowed action: `npm publish`

After this is configured, npm accepts publishes from `.github/workflows/publish.yml` when the workflow runs on a GitHub-hosted runner with OIDC enabled.

## One-time GitHub release protections

Before any publish can be approved, GitHub should be configured so the workflow only runs through the intended release path:

- a protected `release` environment with required reviewers
- deployment branches/tags restricted to `v*.*.*`
- a repository ruleset or tag protection for `v*` tags so release tags cannot be pushed outside the approved flow

These protections are separate from npm Trusted Publishing. npm verifies the OIDC identity, while GitHub environment and tag protections control who can approve and push releases.

## What the workflow enforces

The publish workflow only runs for pushed tags matching `v*.*.*` and it will:

- use a GitHub-hosted Ubuntu runner
- fetch `origin/main` and fail unless the tag commit is already merged into `origin/main`
- use Node 24 and verify npm is at least 11.5.1
- pin `actions/checkout`, `pnpm/action-setup`, and `actions/setup-node` to immutable full-length SHAs for the maintained release tags
- install dependencies with `pnpm install --frozen-lockfile`
- run package gates for `@naturaldevcr/vue-mail-designer`: typecheck, test, and build
- verify the pushed tag exactly matches `packages/email-builder/package.json` as `v<version>`
- verify `packages/email-builder/package.json` points at `https://github.com/NaturalDevCR/vue-mail-designer`
- publish with `npm publish ./packages/email-builder --access public`

Because Trusted Publishing handles authentication automatically, do not add `NPM_TOKEN`, `NODE_AUTH_TOKEN`, or any other npm publish secret to this workflow.

## Future release flow

When you are ready to publish a new version:

1. Update only the version in `packages/email-builder/package.json`. Exported emails load social icons from `cdn.jsdelivr.net` at that exact version, so the icons return 404 until the version is on npm. Never unpublish a version whose emails were sent.
2. Run the same checks locally:
   - `pnpm install --frozen-lockfile`
   - `pnpm --filter @naturaldevcr/vue-mail-designer typecheck`
   - `pnpm --filter @naturaldevcr/vue-mail-designer test`
   - `pnpm --filter @naturaldevcr/vue-mail-designer build`
3. Commit the version bump.
4. Merge that commit into `main` and make sure the merged commit is already present on `origin/main`.
5. Create a matching annotated or lightweight Git tag in the form `vX.Y.Z` from that merged main commit.
6. Push the tag to GitHub.
7. Review the `Publish package` workflow run in the protected `release` environment and complete the required reviewer approval.

Do not publish from a local workstation. The release PR should be merged first; then create the matching tag from the merged `main` commit so GitHub Actions can publish through OIDC.
