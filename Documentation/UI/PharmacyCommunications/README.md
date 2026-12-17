# Pharmacy and Communications verification

This change implements stock receipt tracking and staff-initiated appointment communication. The screenshots and PDF in this folder use fictional records in an isolated SQL Server database.

## Implemented

- **Communications:** appointment confirmation or booking, reminder, rescheduling and cancellation previews. The system retrieves the clinic and patient details, formats appointment time in India Standard Time, and normalizes Indian mobile numbers. Staff review the preview and attest to consent before starting Click-to-Chat. The server rejects a stale preview if its content or recipient changed. The history distinguishes initiation from staff confirmation.
- **Pharmacy:** searchable paginated medicine directory, confirmed stock receipts, batch history, expiry and low-stock filters, and an A4 batch stock PDF. The recorded inventory covers incoming stock. A repeated submission with the same request ID cannot increase stock again.

## API and permissions

| Method and route | Permission |
| --- | --- |
| GET /api/communications/appointments/{id}?kind=… | Clinic Admin, Doctor, Receptionist |
| POST /api/communications/appointments/{id}/opened | Clinic Admin, Doctor, Receptionist |
| GET /api/communications/history?page=… | Clinic Admin, Doctor, Receptionist |
| POST /api/communications/history/{id}/confirm | Clinic Admin, Doctor, Receptionist |
| GET or POST /api/pharmacy/medicines | Clinic Admin |
| GET or POST /api/pharmacy/receipts | Clinic Admin |
| GET /api/pharmacy/stock-report | Clinic Admin |

These routes use the existing authenticated clinic context. The migration creates the MedicineStock, StockReceipt, and AppointmentCommunication tables with clinic-scoped foreign keys and indexes. The SQL script assumes the previous PerformanceIndexes migration is already applied. Apply the migration to a backed-up database using the usual deployment process. It was applied to ClinicManagementSystemDB_PharmacyCommsTest only.

## Verified

- Angular production build and .NET 10 Release build passed. .NET tests passed 6 of 6.
- The Chrome and SQL regression checked expired stock receipt rejection, duplicate medicine and receipt rejection, role restrictions, cross-clinic protection, confirmation of an additional batch, resulting stock, stock PDF download, consent, stale preview rejection, and manual sent confirmation.
- Chrome intercepted the wa.me navigation locally and checked the destination and message text. No message or request reached WhatsApp during testing.
- Desktop and 390-pixel mobile screenshots are included. The stock PDF was downloaded from the existing application and inspected after rendering.

## Pending

- Scheduler, follow-up and payment reminders, persistent patient communication preferences, translation and editable templates, and authenticated expiring document sharing.
- Full medicine and supplier master, draft purchases and purchase line items, Pharmacist role, prescription inventory linkage, FEFO dispensing, returns and adjustments, inventory-to-invoice reconciliation, configured alerts, CSV/Excel and additional finance reports.
- Clinical and financial workflows were kept on their existing paths. The complete proposed pharmacy-to-payment workflow cannot be verified until dispensing and invoicing integration are implemented.
