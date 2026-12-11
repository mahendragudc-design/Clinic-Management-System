# Direct UPI payments

## Enable a clinic

Apply the EF Core migrations following the project README and deploy the matching API and Angular build together. Existing cash, card and historical UPI ledger entries retain their original amounts. Direct checkout starts disabled. Sign in as **Clinic Admin**, open **Settings → Direct UPI merchant settings**, enter the registered merchant name, the clinic's bank-issued merchant VPA and four-digit MCC, then enable payments. Check the beneficiary displayed by the payer app against the clinic's bank onboarding letter before accepting live funds.

Each acquiring bank must onboard its own merchant, link the beneficiary account, assign the merchant category and approve the channels used. This implementation supports banks that accept unsigned merchant `upi://pay` requests with `pa`, `pn`, `mc`, `tr`, `am` and `cu=INR`. The PNG and app link encode the same server-generated URI. Confirm the exact parameters, merchant reference length, any signature or bank-issued dynamic QR requirement, supported devices, payment instruments and settlement reporting with the acquirer. Keep checkout disabled for profiles requiring a different protocol until the approved adapter is integrated. The application cannot establish VPA ownership or certify a merchant account. [NPCI merchant onboarding and integration FAQ](https://www.npci.org.in/what-we-do/upi/faqs)

QRCoder 1.9.0 generates PNGs locally under the MIT license. The application adds no gateway or per-transaction software fee. Obtain the bank's written pricing for your merchant category, funding instruments, settlement, reconciliation APIs, refunds and account services. Bank contracts and availability determine actual charges. [QRCoder package and license](https://www.nuget.org/packages/QRCoder/1.9.0) · [NPCI merchant FAQ](https://www.npci.org.in/what-we-do/upi/faqs)

## Collect and reconcile an invoice

1. Under **Billing**, select the patient, expand a bill, enter all or part of its balance under **Direct UPI payments**, then click **Create payment link** to open the QR checkout popup. Each installment gets its own merchant transaction reference. The invoice number is stable across installments, including bills created before this feature.
2. Show the QR in the popup to the payer. Close it with **×** or Escape to return to the same bill. Use **Checkout** in the payment history to reopen it.
3. After paying, the payer enters the 12-digit UPI bank reference from the transaction details. The record moves to **Pending Verification**. Reopening the app, presenting a screenshot or submitting a UTR cannot credit an invoice.
4. A clinic administrator opens **Review bank record** and independently locates the posted incoming credit in the receiving account's statement or official bank portal. Check the direction, date, amount, beneficiary, bank reference and merchant reference where available. Enter the matching fields and a statement entry locator. An unmatched transfer can be rejected. An abandoned or bank-failed attempt can be marked failed. An unresolved transaction should remain pending.
5. Verification updates the installment, bill, collections and audit in one database transaction. Use **View receipt → Print receipt** for the verified payment. A second installment can be verified up to the remaining balance. If another payment settled the bill first, reconcile any excess directly with the bank before allocating funds.
6. For a refund, first complete the actual return through your bank. After the outgoing debit posts, enter its separate reference, amount and merchant under **Refunded**. This records a full reversal of that installment and adjusts the balance and collections. It does not send money. Audit history retains the original verification.

Checkout links grant access to a single installment for seven days. The URL fragment contains a protected capability. Treat it as private. Open **View receipt** from billing to access an older verified receipt. Use a persistent, access-controlled ASP.NET Data Protection key ring shared across replicas. Disabling payments or changing the merchant VPA suppresses new QR displays. Previously copied intents may still be payable outside the application. A payer can still report an already-sent transfer for reconciliation.

## Platform purchases and renewals

Use a separately onboarded software merchant account. Configure these server settings for the platform deployment. Keep merchant details, monthly price and reviewer IDs under operator control.

| Setting | Value |
| --- | --- |
| `Upi__Platform__Enabled` | `true` after acquirer acceptance |
| `Upi__Platform__Name` | Registered platform merchant name |
| `Upi__Platform__Vpa` | Platform merchant UPI ID |
| `Upi__Platform__Mcc` | Four-digit code assigned to this merchant |
| `Upi__MonthlyPrice` | Operator-selected monthly INR price, up to two decimal places |
| `Upi__PlatformReviewerIds__0` | Exact ASP.NET Identity user ID of a designated platform operator with the Clinic Admin role |
| `Upi__PlatformReviewerIds__1` | Additional operator ID if needed |

Under **Settings → Clinic subscription**, purchase or renew a month at the displayed price. Each order preserves its payee and price. Only a server-designated platform reviewer can use the platform reconciliation queue. A verified purchase starts a month from verification or extends the existing paid-through date by a calendar month. Refunding an order removes that month from the entitlement calculation. Subscription money is excluded from patient bills and clinic revenue. This is a manually purchased term. Automatic debits and application access suspension are outside this workflow.

## Bank adapters and verification

`IBankPaymentVerifier` in the API is the reconciliation extension point. The installed implementation accepts an authorized reviewer's manually transcribed statement match. Integrate an official bank adapter only after obtaining the bank's documentation, merchant credentials, test environment, permissions and pricing. An inbound webhook additionally requires bank-specific signature verification, replay protection, an authenticated event identity and mapping to the existing order before it can enter reconciliation. App redirects supply no settlement evidence.

## Repeat the isolated workflow test

From the repository root, build the Angular frontend and Release backend. Apply migrations to the dedicated local SQL Server database, then run the test.

```powershell
npm.cmd run build
dotnet build Backend/ClinicManagementSystem.sln -c Release
$env:ASPNETCORE_ENVIRONMENT = 'Development'
$env:ConnectionStrings__Clinic = 'Server=localhost;Database=ClinicManagementSystemDB_UpiWorkflowTest;Integrated Security=true;Encrypt=true;TrustServerCertificate=true'
dotnet ef database update --project Backend/ClinicManagementSystem.Infrastructure --startup-project Backend/ClinicManagementSystem.API --configuration Release --no-build
node Backend/ClinicManagementSystem.Tests/upi-workflow.mjs
dotnet test Backend/ClinicManagementSystem.sln -c Release
```

Set `PLAYWRIGHT_CORE` to the absolute path of a local Playwright Core package to include the Chrome checkout and receipt checks. The test starts its own loopback API, creates fictional clinics, supplies synthetic bank-statement entries and stops the test API on exit. A live acceptance transfer and refund with the acquiring bank are separate deployment checks.

