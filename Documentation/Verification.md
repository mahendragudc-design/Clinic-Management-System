# Verification

## Build and unit checks

- Angular production build passed. The publish package served the Angular bundle and authenticated API from one origin in a local Kestrel smoke test.
- .NET 10 Release build and xUnit suite passed. Six tests covered the module registry, tenant filters and rejection of foreign-tenant writes before sending changes to SQL Server.

## SQL Server checks

- The migrations ran on a local Windows SQL Server instance. An independent integration database held fictional fixtures.
- `Backend/ClinicManagementSystem.Tests/integration.mjs` passed registration, sign-in, module toggles, role and cross-clinic access, appointment conflicts and cancellation, dashboard aggregates, ANC drafting and stale-write rejection, dental snapshots and treatment sessions, consultations, prescriptions, bill balances, collections, refresh rotation and logout revocation.
- SQL Server produced a checksummed copy-only backup of the fictional integration database. The backup passed verification and restored into a separate database. The restored database had six migrations, contained fictional patient records and passed `DBCC CHECKDB`.

To reproduce the API test after configuring user secrets as described in the README, use a separate integration database. Start the server and test client in separate terminals. Give the test client the same development setup key as the server.

```powershell
$env:ASPNETCORE_ENVIRONMENT = 'Development'
$env:ConnectionStrings__Clinic = 'Server=localhost;Database=ClinicManagementSystemDB_Integration;Integrated Security=true;Encrypt=true;TrustServerCertificate=true'
dotnet ef database update --project Backend/ClinicManagementSystem.Infrastructure --startup-project Backend/ClinicManagementSystem.API
dotnet run --project Backend/ClinicManagementSystem.API --launch-profile https
```

```powershell
# Set Authentication__SetupKey privately in this PowerShell session before running.
$env:NODE_EXTRA_CA_CERTS = Join-Path $env:TEMP 'clinic-dev-certificate.pem'
dotnet dev-certs https --export-path $env:NODE_EXTRA_CA_CERTS --format Pem
node Backend/ClinicManagementSystem.Tests/integration.mjs
```

The tests add uniquely named fictional clinics and records. Run them only against a dedicated test database.

## Browser checks

Chrome passed sign-in, patient registration, pregnancy registration, ANC draft persistence after refresh, dental chart and treatment session saves, appointment booking and status changes, visits, the prescription print action, billing, collections, mobile navigation and logout.

To reproduce, install Playwright Core separately for testing, point `CLINIC_PLAYWRIGHT_MODULE` at its module folder, and start the development frontend against the integration API.

```powershell
$testTools = Join-Path $env:TEMP 'clinic-browser-test'
npm.cmd install --prefix $testTools playwright-core
$env:CLINIC_PLAYWRIGHT_MODULE = Join-Path $testTools 'node_modules/playwright-core'
# Start the frontend from another terminal.
# npm.cmd start -- --host localhost --port 4310
node Backend/ClinicManagementSystem.Tests/browser.cjs
```
