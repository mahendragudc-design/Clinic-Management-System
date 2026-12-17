# Live clinic regression — 15 December 2026

Chrome ran against the existing Angular application at http://localhost:4320 and .NET API at https://localhost:7220. The API used ClinicManagementSystemDB_PharmacyCommsTest. No production data was changed. SQL Server validated COPY_ONLY and CHECKSUM backups with RESTORE VERIFYONLY before applying both incremental migrations.

| Feature | Result | Evidence |
| --- | --- | --- |
| Supplier and stock receipt | PASS | An admin created the supplier and medicine in Chrome, selected the supplier from the directory on both receipts, and verified 100 available units. |
| Prescription and dispensing | PASS | A doctor selected the stock medicine and prescribed 10 units in Chrome. A Pharmacist dispensed 4 and then 6 units. Stock fell from 100 to 90. |
| FEFO and billing reconciliation | PASS | SQL Server recorded 4 and 2 units from the earlier batch DEMO-12, then 4 from DEMO-25. The three billed rows totaled ₹250. Chrome showed the ₹250 invoice, the cash payment, and generated both PDFs. |
| Pharmacist access | PASS | Chrome exposed stock and dispensing and hid medicine creation and Billing. Separate regressions checked server-side clinic isolation and rejection of a Doctor attempting to read the pharmacy. |
| Stock filters and expiry | PASS | Chrome and the API regression checked low stock, stock receipt PDF, the 30-day expiry count, duplicate medicine and receipt rejection, and expired receipt rejection. |
| WhatsApp appointment workflow | PASS | A fictional appointment was seeded through the API, then reviewed through the Appointments action in Chrome. Missing consent and stale previews were rejected. Playwright intercepted the WhatsApp link and checked the prefilled message. Staff confirmation appeared in history. No real WhatsApp request or message was sent. |
| Responsiveness | PASS within scope | No page-level overflow on the pharmacy stock and communications history screens at 1920×1080, 1366×768, 768×1024 and 390×844. Individual dialogs were exercised during the desktop workflows. |
| Builds and tests | PASS | Angular production and .NET Release builds, 6 .NET tests, and the pharmacy and appointment communication Chrome scripts. No uncaught browser page errors in the passing runs. |
| Auth rate limit during retries | Recovered | Consecutive fixture logins hit expected HTTP 429. The final WhatsApp regression ran in a fresh API process with the same isolated database. |
| Other requested workflows | PENDING | Multi-item draft purchases, authorized returns and adjustments, dedicated inventory ledger UI, scheduled stock alerts, scheduled follow-up and payment reminders, multilingual editing, persistent patient consent and opt-out, secure document links, and the complete report catalog. |

## API additions

- GET, POST /api/pharmacy/suppliers and PUT /api/pharmacy/suppliers/{id} for Clinic Admin.
- GET, POST /api/pharmacy/dispensing for Clinic Admin and Pharmacist.
- GET /api/prescriptions/stock-options for Doctor.
- Existing pharmacy read endpoints calculate stock after confirmed issue. Purchase-cost history, supplier management, stock receipts and PDF exports require Clinic Admin.
- The existing invoice API bills confirmed dispensing for linked prescription lines. Untagged legacy supplied lines follow their established path.

## Changed source

Backend: ClinicExtensions.cs, CommonCare.cs, ClinicRecords.cs, ClinicAuth.cs, ClinicDb.cs, and the Domain CommonCare.cs and ClinicExtensions.cs models. The two migration classes, designers and ClinicDbModelSnapshot were regenerated. Frontend: clinic-extensions.ts, pharmacy.html, patient-care.ts and patient-care.html, app.ts and app.html. Regression scripts: pharmacy-dispensing.cjs and clinic-extensions.cjs.

The recordings in this folder came from the three Playwright browser contexts used by the pharmacy run. The appointment communication recording is in the sibling PharmacyCommunications folder. The custom app tab could not be opened in the interactive desktop because the desktop launch was blocked and the Chrome control helper reported Windows error 267. The local test server was left running for review.
