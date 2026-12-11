# Clinic Management System

The original Angular dashboard and pregnancy workflow are connected to a .NET 10 API and SQL Server. The same application supports independent clinic registrations. Specialty settings control which clinical modules doctors can access.

## Local setup

For clinic merchant configuration, patient checkout, bank reconciliation and platform subscription purchases, see [Direct UPI payments](Documentation/DirectUPI.md).

Install Node.js 24, the .NET 10 SDK, SQL Server or SQL Server Express, and the .NET HTTPS development certificate. From the project root in PowerShell, configure local development secrets.

```powershell
$api = 'Backend/ClinicManagementSystem.API'
$signingKey = [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
$setupKey = [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
dotnet dev-certs https --trust
dotnet user-secrets --project $api set 'Authentication:SigningKey' $signingKey
dotnet user-secrets --project $api set 'Authentication:SetupKey' $setupKey
dotnet user-secrets --project $api set 'ConnectionStrings:Clinic' 'Server=localhost;Database=ClinicManagementSystemDB;Integrated Security=true;Encrypt=true;TrustServerCertificate=true'
$env:ASPNETCORE_ENVIRONMENT = 'Development'
dotnet tool install --global dotnet-ef --version 10.0.15
dotnet ef database update --project Backend/ClinicManagementSystem.Infrastructure --startup-project $api
dotnet run --project $api --launch-profile https
```

On SQL Server Express, use `Server=localhost\SQLEXPRESS` as the data source and grant your Windows development identity access. An existing EF tool installation can be used if it matches the backend major version. The certificate and server trust overrides in these commands are for localhost development.

In another PowerShell window from the same directory, start Angular.

```powershell
npm.cmd ci
npm.cmd start -- --host localhost
```

Open [the clinic app](http://localhost:4200/). Select **Register a clinic**, enter the setup key from the first terminal's PowerShell session, and create your clinic administrator. Keep this key private. Sign in as the administrator, then use **Settings** to create a Doctor account. A doctor can use [the existing pregnancy tracking link](http://localhost:4200/#Pregnancy%20Tracking) if the clinic enabled Gynecology and Obstetrics, or open **Dental Chart** if the clinic enabled Dental. The same patient directory serves every specialization.

Swagger-compatible OpenAPI JSON is available during Development at [API description](https://localhost:7208/openapi/v1.json). The API uses a relative origin through the Angular development proxy. Runtime calls stay on the local network.

If development secrets are already configured, retrieve only the setup key in your own terminal.

```powershell
dotnet user-secrets list --project Backend/ClinicManagementSystem.API | Select-String '^Authentication:SetupKey = '
```

To add fictional patients in a test clinic, run `Database/SeedData/Add-FictionalPatients.ps1` with that clinic's test credentials.

## Build and test

```powershell
npm.cmd run build
dotnet build Backend/ClinicManagementSystem.sln -c Release
dotnet test Backend/ClinicManagementSystem.sln -c Release
```

- [Implemented workflows, permissions, API and remaining work](Documentation/Implementation.md)
- [Database model and migrations](Documentation/Database.md)
- [IIS, local network, backup and recovery](Documentation/Operations.md)
- [Verification instructions and results](Documentation/Verification.md)
- [Dependency licenses](Documentation/Licenses.md)
