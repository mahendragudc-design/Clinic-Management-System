# Deployment and database operations

## IIS and clinic LAN

1. Install the .NET 10 Hosting Bundle on the IIS server. Publish on a machine with the Angular and .NET build dependencies installed.
2. Use a dedicated site at the root of a hostname and bind it to HTTPS with a certificate trusted by clinic workstations. Give the IIS pool a dedicated Windows identity and grant it the required runtime access in SQL Server. Apply migrations with a separate deployment identity.
3. Build and publish the API and copy the Angular browser build to its published web root.

```powershell
npm.cmd ci
npm.cmd run build
dotnet publish Backend/ClinicManagementSystem.API -c Release -o deploy/clinic
New-Item -ItemType Directory -Force deploy/clinic/wwwroot | Out-Null
Copy-Item dist/clinic-management/browser/* deploy/clinic/wwwroot -Recurse -Force
```

4. Point the IIS site at `deploy/clinic`, use **No Managed Code** for the app pool, and configure `ConnectionStrings__Clinic` and `Authentication__SigningKey` in protected server configuration. Use a trusted SQL Server certificate and set `TrustServerCertificate=false`. Set `Authentication__SetupKey` only during authorized enrollment, then remove it and restart the application.
5. Allow HTTPS from the intended clinic network. Open the same HTTPS site on desktop and mobile. Angular assets and the API share the origin. Development proxy settings and development certificates are for localhost.

IIS and SQL Server Express are supported deployment targets. The verified environment used a local Windows SQL Server default instance, not an IIS deployment.

## Backup and recovery

Run the backup as an authorized SQL operator. The database service writes the backup into its configured backup directory. Restrict access to the directory and copy backups to encrypted, access-controlled storage. The backup script creates a timestamped file and runs `RESTORE VERIFYONLY` with checksums.

```powershell
sqlcmd -S localhost -E -C -b -v ClinicDatabase=ClinicManagementSystemDB -i Database/Scripts/BackupClinic.sql
```

SQL Server Express does not need SQL Server Agent for this command. Create a Windows Task Scheduler task that runs the command under a dedicated Windows identity with backup rights. Use the task history and SQL command exit code for monitoring. Document directories, if added later, need an independent backup schedule.

Test restores into a separate database and file paths. Use `RESTORE FILELISTONLY` to find the logical names, then restore with `WITH MOVE` for each file and `CHECKSUM`. Use a new database name without `WITH REPLACE`. Verify counts and application access in isolation before planning a production change. See `RestoreIntegrationSmoke.sql` for the restore exercised against fictional fixture data.

