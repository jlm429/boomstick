---
name: deployment
description: Review or change CI and Pages workflows, Vite base or hosting paths, diagnose Pages artifacts and verify authorized deployments.
---

# CI and Pages

Read [Deployment](../../../docs/deployment.md) for hosting settings. [Vite](../../../vite.config.ts) builds `dist` for `/boomstick/`. Keep the base aligned with the hosting path and run `npm run build` for deployment changes.

- [CI](../../../.github/workflows/ci.yml) verifies branch pushes and pull requests. Use [Testing](../testing/SKILL.md) for failed checks. Preserve least privilege and check CI capacity before adding browser tests.
- [Pages](../../../.github/workflows/deploy-pages.yml) runs on pushes to `main` and manual dispatch. The `build` job requires `refs/heads/main` even on dispatch. It uploads `dist` as `github-pages-${{ github.run_attempt }}` and exports `artifact_name`.
- The separate `deploy` job consumes `needs.build.outputs.artifact_name`. A rebuild uses a fresh name. A deploy-only retry must use the successful build's name even when the current attempt differs.

Distinguish local build, CI, Pages job results for the intended commit and live site verification. A green CI check cannot confirm publication. Dispatch, rerun, deploy or change hosting settings only with authorization.
