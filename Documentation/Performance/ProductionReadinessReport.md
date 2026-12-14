# Security, performance and production-readiness review

**Review date:** 14 December 2026  
**Decision:** Not production-ready yet. The Angular and .NET builds and automated suites pass, but npm advisory scanning and the requested high-volume SQL benchmark could not be completed in this environment. Backup/restore and a full final browser regression also remain unverified.

## Dependency security

The initial NuGet audit identified these advisories:

| Package | Detected version | Advisory | Severity | Resolution |
|---|---:|---|---|---|
| Microsoft.AspNetCore.Identity.EntityFrameworkCore | 10.0.15 | GHSA-47j5-f64q-w7xc | Moderate | Upgraded to 10.0.16 |
| Microsoft.Extensions.Identity.Core | 10.0.15 | GHSA-47j5-f64q-w7xc | Moderate | Upgraded to 10.0.16 |
| Microsoft.Extensions.Identity.Core | 10.0.15 | GHSA-fq9x-gv3c-8fxr | High | Upgraded to 10.0.16 |
| Microsoft.Bcl.Cryptography | 10.0.2 | GHSA-jhxf-6qff-p2jg | High | Upgraded to 10.0.16 |

A final `dotnet list package --vulnerable --include-transitive` scan found no vulnerable packages in the API, Application, Domain, Infrastructure or Tests projects. No warnings were suppressed.

`npm audit` could not retrieve advisory data. The configured `registry.npmmirror.com` returns HTTP 404 `[NOT_IMPLEMENTED]` for the npm audit endpoint; retrying `registry.npmjs.org` returned `ECONNRESET`. Therefore JavaScript dependency vulnerability status is **unknown**, not clean. No npm packages were changed without reliable advisory data.

## Build and automated test results

| Check | Result |
|---|---|
| .NET 10 Release solution build | Passed, 0 warnings, 0 errors |
| Angular production build | Passed; CommonJS optimization warnings remain for `canvg` / `html2canvas` dependencies used by PDF rendering |
| .NET automated tests | 6 passed, 0 failed, 0 skipped |
| SQL integration suite | Passed; 72 API request calls covering setup/login, roles, clinic isolation, patients, appointments, follow-ups, dashboard, ANC save/revision, dental records/treatment, consultation, prescription, billing, collection totals, refresh rotation and logout revocation |
| EF model/migration consistency | Passed; no pending model changes |
| NuGet vulnerability scan | Passed; no vulnerable packages reported |
| npm vulnerability scan | Blocked by the registry failures above |

## Functional and security coverage

The isolated SQL integration suite confirmed that unauthenticated requests are rejected, staff permissions are enforced for clinical and billing routes, and users from a different clinic cannot read or change the test clinic's patient, appointment, dental, pregnancy, consultation or billing records. It also checked appointment conflict handling, stale clinical revisions, module gating, partial cash payments, balances and refresh-token rotation/revocation.

The previous browser workflow run produced the screenshots linked below and exercised the visible patient, appointment, consultation, prescription, reports, invoice/payment, mobile navigation and print/document flows. A fresh complete browser pass after the dependency upgrade was not completed in this turn; no claim is made here that every control, locale, role and viewport has been rechecked.

No dedicated penetration test was run for SQL injection, stored/reflected XSS, report-upload malware/content spoofing, JWT expiry edge cases, or concurrent payment races in this pass. Those remain explicit security test gaps.

## Performance test

The isolated performance database was populated with 10,000 patients, 20,000 appointments, 10,000 consultations, 10,000 prescriptions and 10,000 invoices. Baseline API samples taken before index changes:

| Endpoint | p50 | slowest of 6 samples | Outcome |
|---|---:|---:|---|
| Dashboard | 57.2 ms | 7,591.7 ms | 6 × HTTP 200; one large outlier |
| Patient search | 98.4 ms | 202.2 ms | 6 × HTTP 200 |
| Patient page 20 | 120.6 ms | 172.1 ms | 6 × HTTP 200 |
| Invoice search | 146.3 ms | 352.9 ms | 6 × HTTP 200 |
| Collection report | 8.7 ms | 36.0 ms | 6 × HTTP 200 |
| Appointment page / concurrency | — | SQL timeout | Not passed |

The appointment query and index creation became blocked on SQL Server `RESOURCE_SEMAPHORE`: the local instance exposed an 8,160 KB query memory-grant pool while an index operation requested approximately 65,000 KB. The migration consequently timed out on the isolated 10k/20k fixture and no valid post-optimization or 10-request concurrency result is available. I did not change the SQL Server instance-wide memory configuration. The performance database's `PerformanceIndexes` migration remains pending; do not treat these measurements as a successful load test.

## Database and production configuration

- The invoice precision migration and performance-index migration are recorded in the main development database. The performance-index migration is also current in the dedicated UPI workflow database.
- The performance database did not complete the performance-index migration because of the SQL memory-grant timeout.
- Application middleware includes generic exception handling, HTTPS redirection, HSTS outside Development, static file hosting and rate limiting. No explicit CORS policy is configured; production cross-origin deployment behavior was not verified.
- No obvious literal passwords, signing keys or connection strings were found in the tracked appsettings, launch settings or `.env` files inspected.
- A production deployment, HTTPS certificate/reverse proxy, database backup and restore, log retention/alerting and restore drill were not exercised. Production secrets must be supplied through deployment secret storage; local development uses .NET user-secrets.
- No verified production backup configuration was found during this review. Production readiness is therefore not confirmed.

## Test-data cleanup review

`ReviewFictionalBrowserClinic.sql` is a read-only inventory script scoped to `ClinicManagementSystemDB`. It was run in dry-run mode only. It found the exact `Fictional Browser Clinic` clinic row (`5E897380-2396-40A4-9B37-41C87A12E7EB`) and no rows in tables with a direct `ClinicId` foreign key. No records were deleted or updated. The performance and UPI test databases contain separate fictional fixtures and are not touched by this script. Any deletion needs your approval and a separate review of indirectly related rows and foreign-key behavior.

## Changed implementation files

- `../../Backend/ClinicManagementSystem.API/ClinicManagementSystem.API.csproj` — identity dependency security upgrade.
- `../../Backend/ClinicManagementSystem.Infrastructure/ClinicManagementSystem.Infrastructure.csproj` — EF Core / identity dependency security upgrade.
- `../../Backend/ClinicManagementSystem.API/ClinicRecords.cs` — grouped revenue aggregation to reduce repeated dashboard queries.
- `../../Backend/ClinicManagementSystem.Infrastructure/ClinicDb.cs` — invoice decimal precision and tenant/date covering indexes.
- `../../Backend/ClinicManagementSystem.Infrastructure/Migrations/20261214060259_InvoicePrecisionMapping.cs` — explicit invoice precision migration.
- `../../Backend/ClinicManagementSystem.Infrastructure/Migrations/20261214061558_PerformanceIndexes.cs` — patient, bill and appointment indexes; guarded, low-parallelism index creation for future application.
- `../../Backend/ClinicManagementSystem.API/wwwroot/.gitkeep` — preserves the expected static-file directory.
- `Documentation/Performance/SeedPerformanceData.sql` — isolated, database-name-guarded fictional load fixture.
- `Documentation/Performance/ReviewFictionalBrowserClinic.sql` — read-only cleanup inventory; no deletion statements.

## Browser evidence

Existing screenshots from the actual running application:

- [Patient directory](../UI/Patient-directory.png)
- [Consultation after reload](../UI/Consultation-reloaded.png)
- [Patient reports](../UI/Patient-reports.png)
- [Invoice management](../UI/Invoice-management.png)
- [Mobile patient directory](../UI/Patient-directory-mobile.png)

## Remaining blockers

1. Restore npm audit access and scan/upgrade any affected Angular/npm packages.
2. Resolve or provision adequate isolated SQL query memory, apply the pending performance migration there, and rerun the 10k/20k workload plus concurrent dashboard/search/report/billing requests.
3. Complete the final browser regression across every page/action, role, locale and desktop/tablet/mobile viewport after the dependency changes.
4. Run dedicated security cases for injection, XSS, upload abuse, token expiry, cross-clinic APIs and duplicate/concurrent payments.
5. Verify production secret injection, HTTPS deployment, backup/restore and operational logging/alerting.

**Conclusion:** Builds and the automated functional/security-boundary tests pass, but the unresolved npm audit, incomplete load test and unverified production operations mean this application must not yet be labelled production-ready.

