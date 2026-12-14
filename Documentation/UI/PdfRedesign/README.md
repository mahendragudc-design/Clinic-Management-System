# PDF redesign verification

The samples in this folder came from the existing application in Chrome, using fictional clinics and isolated SQL Server databases. Files named **-rendered.png** show the first page of a downloaded PDF rendered with Poppler. Files named **-Chrome.png** are browser screenshots.

| Document | Sample | What was verified |
| --- | --- | --- |
| Registration | Registration-slip.pdf | Download from patient details and mobile dialog screenshot |
| Appointment | Appointment-slip.pdf | Download from a saved appointment |
| Consultation | Consultation.pdf | Download after completing a consultation |
| Prescription | Prescription.pdf | Download and browser print popup |
| Medicine slip | Medicine-slip.pdf | Download from the prescription dialog |
| Invoice | Invoice.pdf, Invoice-multipage.pdf | Download, print popup, clinic branding, 50 items, mixed Hindi and Gujarati text, and repeated headers |
| Cash receipt | Cash-partial-receipt.pdf, Cash-final-receipt.pdf | Partial and final payment receipts, with separate current payment, cumulative payment, and outstanding balances |
| Card receipt | Card-partial-receipt.pdf | Download and transaction reference from recorded card payment |
| UPI receipt | UPI-receipt.pdf | Download after simulated bank-record verification in the isolated UPI workflow |
| Subscription receipt | Subscription-receipt.pdf | Download after simulated bank-record verification |
| Collections | Collections.pdf | Download of the selected reporting period |

Angular production and .NET Release builds passed. The .NET test suite passed 6 of 6. The Angular build reports the initial bundle budget and the PDF dependency CommonJS warnings. The isolated UPI browser run produced both receipts before its later directory regression stopped at a test helper import in the temporary runner.

Uploaded laboratory documents still use the original file. Standalone dental, pregnancy, and pharmacy PDF exports were outside the existing generators that were migrated. Invoice line items store a description and a net amount. The invoice PDF uses those values. The medicine slip includes separate quantity, unit price and discount from its structured medicine records. Registration or qualification details appear where the existing API provides them. Public UPI receipts only contain the details available from the verified checkout response.

Chrome confirmed that print opens the generated PDF. Physical printer output was not inspected. English text uses PDF text where supported by the built-in font. Browser-shaped Indic text and the rupee symbol are drawn as images so their appearance is preserved.
