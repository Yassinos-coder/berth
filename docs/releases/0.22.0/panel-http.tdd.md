# Panel HTTPS access verification

Journeys were derived from the requested Settings → Networking control: preserve initial HTTP setup, verify HTTPS before disabling it, enforce the decision for the entire panel, and retain recovery access.

| Guarantee | Evidence |
| --- | --- |
| Direct HTTP and forged HTTPS headers are rejected after disabling HTTP; the configured HTTPS route through trusted proxies remains allowed | `bun run --filter @berth/server test src/system/services/panel-http.service.spec.ts`: missing service initially failed import; after implementation 12 tests passed |
| TLS failure, a different instance and oversized responses leave HTTP unchanged | Same service suite; oversized streaming response initially timed out, then passed after bounded consumption and cancellation |
| Missing domain disables the control; failed verification preserves its state; successful disable redirects an HTTP visitor | `bunx playwright test e2e/panel-http.spec.ts --workers=2`: initially 2 failures for the missing switch, then 2 passed |
| Viewers cannot change access and the panel fits a narrow viewport | Same browser suite, 3 passed; the additional test exposed a missing heading role and pre-existing tab overflow, both corrected |
| Nginx enforces the setting on documents, assets and API routes | Disposable Linux Docker test using the production template: `nginxBoundaryChecks: passed`, 10 cases |
| Existing installations retain HTTP after migration | New migration applied to an isolated copy of the running panel database: `migrationOnDatabaseCopy: passed`, `existingHttpAccessPreserved: true`; temporary database removed |

The Nginx test uses a mock access decision; the service suite separately checks trusted hops and TLS proof. These checks do not establish deployment of the new feature. Coverage percentage was not collected. The full repository check verifies build, types and tests separately.
