# Implementation status

## Implemented workflows

| Area | Working scope |
| --- | --- |
| Clinic registration | Setup key, administrator account, independent clinic and one or more specialty selections |
| Sign-in | Identity password hashing and lockout, JWT, rotating HTTP-only refresh cookie, session expiry and logout revocation |
| Module management | Core registry and role-based navigation, per-clinic pregnancy and dental enablement enforced by the API |
| Dashboard | SQL-backed registrations and appointments, clinician visit counts and upcoming follow-ups, gynecology aggregates, administrator balances and collections |
| Patient directory | Shared registration, duplicate matching, search, pagination and basic profile |
| Appointments | Doctor selection, booking, status changes, rescheduling and cancellation with exact-time conflict detection |
| Consultation | Initial visit notes, clinician-entered diagnosis and plan, draft and completed states |
| Pregnancy tracking | Existing profile, timeline and ANC layouts, clinician-entered LMP/EDD and risk, SQL-backed ANC drafts and completed history |
| Dental | Adult, primary and mixed FDI chart, surface-specific findings, immutable snapshots, multi-procedure treatment plans and session entries |
| Prescriptions | Clinician-entered items, issue, history and browser printing |
| Billing | Itemized bills, partial payments and balances with transactional balance updates |
| Reports | Date-filtered collections by method and total clinic receivables |
| Follow-ups | Upcoming consultation and ANC dates derived from completed records |

## Access

| Role | Access |
| --- | --- |
| Clinic Admin | Clinic configuration, staff provisioning, patient registry, appointments, billing and collections |
| Doctor | Patient registry, appointments, consultations, prescriptions, follow-ups, and clinical specialty modules available in the clinic |
| Receptionist | Dashboard, patient registry and appointments |

Accounts belong to a single clinic. Clinical access is clinic-wide for doctors of that clinic and requires specialty module enablement where applicable. The current implementation does not assign patients or specialties to individual doctors. ASP.NET Core Identity verifies the account, and the API validates its current clinic, role and security stamp when authenticating the bearer token. The database adds clinic-aware foreign keys for tenant-owned records.

## API groups

All records routes require a bearer token. Tenant identity comes from the verified account. The OpenAPI contract is available at `/openapi/v1.json` in Development.

| Path | Operations |
| --- | --- |
| `/api/auth` | Setup, login, refresh, session metadata, logout |
| `/api/settings/modules`, `/api/users` | Configure specialty access and provision staff |
| `/api/dashboard`, `/api/follow-ups` | Clinic metrics and clinician follow-ups |
| `/api/patients`, `/api/doctors` | Patient list, search, create and read; clinic doctor directory |
| `/api/appointments` | List, book and update |
| `/api/visits/{patientId}` | List and create visits; update a draft at `/{visitId}` |
| `/api/prescriptions/{patientId}` | List and issue |
| `/api/pregnancies` | Register pregnancy, read patient pregnancy profile, update ANC via `/{pregnancyId}/anc` |
| `/api/dental/chart` | Catalog, patient snapshots and chart history |
| `/api/dental/treatment-plans` | Patient plan creation and list, session entry at `/{planId}/sessions` |
| `/api/billing`, `/api/reports/collections` | Patient bills, payments and collections reports |

## Remaining work

- Setup is a single form. Branches, doctor scheduling and individual specialty assignments, branding uploads, configurable numbering and a production setup wizard are pending.
- Authorization uses three roles. Custom permissions, administrative separation, consent, access audits, password change and recovery are pending. Refresh sessions are one per account and logout revokes all bearer tokens for the account.
- Patient edits, archives, exports, additional profile tabs and clinical documents are pending. The current UI keeps screenshot-compatible hash links.
- Appointment booking checks identical start times per doctor. Availability calendars, slot duration and overlap handling, and visit conversion are pending. Dashboard cards open the relevant module.
- General consultations use a compact visit form. Separate vital-sign and investigation workflows, document upload, and authorized amendments to completed records are pending.
- Remaining gynecology workflows such as pregnancy dating revisions, fetal records, menstrual and obstetric histories, pregnancy closure, delivery, newborn and postnatal care are pending. Gestational display uses recorded LMP and the visit date.
- Dental charting and treatment entries work. Dental examination, periodontal measurements, imaging, plan lifecycle, procedure masters and specialty reports are pending.
- Pediatric and other specialty registrations share the common workflow. Dedicated specialty records, vaccination and growth workflows, and a versioned clinical form builder are pending.
- Prescription catalog, medication cautions, approval and template workflows, billing refunds, receipts and invoice numbering, broader reports, exports and translations are pending.
- Follow-ups are derived from saved records. Manual follow-up lifecycle, notifications and background processing are pending. Backup scripts are supported from local scheduling. Application-managed backup history and downloads are pending.

Before using the application for patient care, the requested clinical, security and legal reviews are still required.
