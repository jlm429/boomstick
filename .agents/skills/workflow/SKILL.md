---
name: workflow
description: Plan delivery slices, write CHANGELOG entries or handoffs, prepare pull requests and handle resource limits.
---

# Delivery workflow

Prefer small end-to-end slices with behavior, coverage, runtime checks and user-facing documentation together. Finish one coherent outcome before starting unrelated work.

Write CHANGELOG entries and completion summaries around user-visible outcomes and meaningful progress. Omit routine internal cleanup, formatting and minor fixes unless they materially affect users.

## Pull request readiness

Follow [Testing](../testing/SKILL.md), including its human validation gate when required. Keep the public description technical and concise. Describe the change, validation evidence, limits and remaining risks. Exclude raw requests, conversation excerpts and private session details.

## Quota or resource exhaustion

If execution quota or resource limits prevent completion, stop cleanly instead of lowering quality, skipping required validation, or presenting partial work as complete. Preserve the current work and provide:

1. A summary of completed work and validation already performed.
2. A clear list of remaining work, including unresolved risks or required human checks.
3. A ready-to-use continuation prompt with the goal, current state, relevant files, next actions, constraints, and validation or pull request status.

Then wait for the user. Do not attempt a degraded implementation or continue into a pull request with incomplete work.
