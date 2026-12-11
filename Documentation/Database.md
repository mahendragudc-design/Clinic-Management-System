# Database

The database targets SQL Server and uses EF Core Code First migrations. Use `dotnet ef database update`, or run `CreateClinicDatabase.sql` and then the consolidated idempotent `ClinicSchema.sql` in the clinic database. Review generated schema changes before applying them to an existing clinic database. The mergeable migration sources are in `Backend/ClinicManagementSystem.Infrastructure/Migrations`.

```mermaid
erDiagram
    CLINICS ||--o{ ASP_NET_USERS : enrolls
    CLINICS ||--o{ PATIENTS : registers
    PATIENTS ||--o{ APPOINTMENTS : books
    ASP_NET_USERS o|--o{ APPOINTMENTS : attends
    PATIENTS ||--o{ CONSULTATIONS : receives
    PATIENTS ||--o{ PREGNANCIES : has
    PREGNANCIES ||--o{ ANC_VISITS : tracks
    PATIENTS ||--o{ DENTAL_SNAPSHOTS : has
    DENTAL_SNAPSHOTS ||--|{ DENTAL_FINDINGS : contains
    PATIENTS ||--o{ DENTAL_PLANS : has
    DENTAL_PLANS ||--|{ DENTAL_PLAN_ITEMS : contains
    DENTAL_PLANS ||--o{ DENTAL_SESSIONS : schedules
    PATIENTS ||--o{ PRESCRIPTIONS : receives
    PRESCRIPTIONS ||--|{ PRESCRIPTION_ITEMS : contains
    PATIENTS ||--o{ BILLS : receives
    BILLS ||--|{ BILL_ITEMS : contains
    BILLS ||--o{ PAYMENTS : settles
```

- Tenant-owned tables carry `ClinicId`. Queries filter by the authenticated clinic, and dependent clinical records use composite tenant foreign keys. Line items inherit ownership from their parent and have no direct resource API.
- Patient numbers are generated on the server and unique within a clinic. They are opaque identifiers. An active pregnancy and an open ANC draft are each protected by unique filtered indexes.
- SQL Server row versions protect consultation drafts, ANC drafts, appointments and bill balances. Payments and their updated balance are saved together. Doctor appointments are unique at the same instant while the slot is held.
- Dental chart snapshots are append-only. Disabling a specialty leaves records in the database.
- ASP.NET Core Identity stores password hashes and account metadata. Only the hash of the current refresh token is stored in the database.

