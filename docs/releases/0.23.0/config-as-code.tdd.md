# Config as code (berth.json)

Journeys were written during this run; there was no separate plan file.

## User journeys

1. As a developer, I put a `berth.json` in my repository, pick the repo in Berth, see "berth.json detected" with the form prefilled, and deploy from it.
2. As a developer, I change a prefilled setting before deploying, am warned that the file is not updated, and can copy the updated file.
3. As a developer, I declare several services in one file, with <code v-pre>${{ svc.VAR }}</code> references, skip some, enter secret values, and deploy them together.
4. As a developer, I push a change to `berth.json`; Berth applies it at that commit, and a broken file fails the deploy without building.
5. As an operator, I change a setting in the panel; it is kept as an override over the file, listed with the file value, and can be reverted.
6. As a CLI user, I export a service to `berth.json`, validate a file offline, and inspect or sync the file a service follows.

## RED and GREEN

- `packages/config`: parser, field paths, overrides, exporter and references were written test-first. `ConfigFields.merge` was added later (RED: `merge is not a function`, 1 failed / 16 passed; GREEN after the fix).
- Server (`apps/berth-server/src/config-as-code`): every unit had a failing spec first, except `ConfigStacksService`, whose spec and code were written together. Its spec passes but has no recorded RED run.
- Webhook and redeploy: three new tests each in `github-webhook.controller.spec.ts` and `services.service.redeploy.spec.ts`. The redeploy tests found an ordering bug: the container state changed before the file was checked. The file is now applied before the state update.
- UI rules (`configDraftRules`, `configStackRules`) and the CLI `ConfigFileUtil`: RED was a missing module ("no tests"); then GREEN.
- E2E (`apps/berth-ui/e2e/config-as-code.spec.ts`): written after the components, then run green.

## Test specification

| # | What is guaranteed | Test | Type | Result |
|---|---|---|---|---|
| 1 | Single and multi files parse; unknown keys, bad paths, image+template and env/secret clashes are rejected with a dotted path | `packages/config/src/parser.spec.ts` | unit | PASS |
| 2 | Overrides are the managed paths that differ; the effective file keeps overridden values; removed env keys and domains are reported | `packages/config/src/overrides.spec.ts` | unit | PASS |
| 3 | Export is stable (key order, sorted env and secrets, empty groups dropped) | `packages/config/src/exporter.spec.ts` | unit | PASS |
| 4 | A file entry maps to service columns; volumes, storage budget and autoscale are validated | `service-config.mapper.spec.ts` | unit | PASS |
| 5 | Create order puts templates and images first and respects references | `config-create.mapper.spec.ts` | unit | PASS |
| 6 | Applying a file validates everything before writing, and touches only changed columns | `config-apply.service.spec.ts` | unit | PASS |
| 7 | Push sync: invalid file fails all members, new keys create services, removed keys are unmanaged | `config-sync.service.spec.ts` | unit | PASS |
| 8 | Stack deploy checks name collisions and missing secrets, and rolls back on failure | `config-stacks.service.spec.ts` | unit | PASS (no RED recorded) |
| 9 | Revert, link, unlink and export of one service | `service-config.service.spec.ts` | unit | PASS |
| 10 | A push with a rejected file records a failed deployment with the reason and builds nothing | `github-webhook.controller.spec.ts` | unit | PASS |
| 11 | Redeploy applies the file at the commit first; a rejected file throws and leaves a stopped service stopped | `services.service.redeploy.spec.ts` | unit | PASS |
| 12 | The New Service form is prefilled from the file; changes, blocked removals and the patch are computed | `apps/berth-ui/src/features/config/configDraftRules.spec.ts` | unit | PASS |
| 13 | The stack request carries skips, secrets and overrides; missing secrets and skipped dependencies are reported | `configStackRules.spec.ts` | unit | PASS |
| 14 | Detected file → prefill → change warning → `POST /config/stacks` with the override patch | `e2e/config-as-code.spec.ts` | e2e | PASS |
| 15 | Turning the file off uses the normal create flow; file errors show their path; one override reverts | `e2e/config-as-code.spec.ts` | e2e | PASS |
| 16 | `berth validate` reports errors and warnings; the starter file is valid; status lists overrides | `packages/cli/src/utils/config-file.util.spec.ts` | unit | PASS |

## Final run

`bun run check`: 16 of 16 turbo tasks passed (type-check, test and build of every workspace). Tests: config 42, server 545, UI 144, CLI 27. `bunx playwright test`: 128 passed. `bun run build` in `apps/berth-docs` completed without render errors.

## Known gaps

- Migration `43_config_as_code` was written by hand. It has not been applied to a Postgres database here (Docker was not running). CI's "Apply migrations to an empty database" and "Fail on schema drift" steps check it.
- No coverage percentage was measured.
- The agent did not change: berth.json resolves to the existing `Reconcile` specs.
