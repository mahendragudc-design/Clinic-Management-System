-- Select the migrated clinic database in SSMS, then set @ClinicId to a TEST clinic.
-- Find the test clinic ID: SELECT Id, Name FROM dbo.Clinics ORDER BY Name;
SET NOCOUNT ON;
SET XACT_ABORT ON;

DECLARE @ClinicId uniqueidentifier = NULL; -- Set the fictional clinic ID here.
IF @ClinicId IS NULL
    THROW 51000, 'Set @ClinicId to the intended test clinic ID before running this script.', 1;
IF OBJECT_ID(N'dbo.MedicineStock', N'U') IS NULL OR OBJECT_ID(N'dbo.StockReceipt', N'U') IS NULL
    THROW 51001, 'Apply the pharmacy migration before seeding test records.', 1;
IF NOT EXISTS (SELECT 1 FROM dbo.Clinics WHERE Id = @ClinicId)
    THROW 51002, 'Clinic ID not found in the selected database.', 1;

DECLARE @Demo TABLE (N int PRIMARY KEY, MedicineName nvarchar(140), BatchNumber nvarchar(64));
WITH Digits AS (
    SELECT n FROM (VALUES (0),(1),(2),(3),(4),(5),(6),(7),(8),(9)) AS d(n)
), Numbered AS (
    SELECT 10*a.n+b.n+1 AS n FROM Digits a CROSS JOIN Digits b
)
INSERT @Demo
SELECT n, CONCAT('Demo Pharmacy Medicine ', RIGHT(CONCAT('000', n), 3)),
          CONCAT('DEMO-PHARM-', RIGHT(CONCAT('000', n), 3))
FROM Numbered;

DECLARE @Today date = CONVERT(date, SWITCHOFFSET(SYSDATETIMEOFFSET(), '+05:30'));
BEGIN TRANSACTION;
DECLARE @LockResult int;
DECLARE @LockResource nvarchar(255) = CONCAT(N'SeedPharmacy100:', CONVERT(nvarchar(36), @ClinicId));
EXEC @LockResult = sys.sp_getapplock @Resource = @LockResource, @LockMode = 'Exclusive',
    @LockOwner = 'Transaction', @LockTimeout = 10000;
IF @LockResult < 0 THROW 51003, 'Could not lock the clinic seed. Retry after the other seed finishes.', 1;

INSERT dbo.MedicineStock (Id, ClinicId, Name, Strength, MinimumStock)
SELECT NEWID(), @ClinicId, d.MedicineName, N'Demo pack', 10
FROM @Demo d
WHERE NOT EXISTS (SELECT 1 FROM dbo.MedicineStock m WHERE m.ClinicId = @ClinicId AND m.Name = d.MedicineName AND m.Strength = N'Demo pack');
DECLARE @MedicinesAdded int = @@ROWCOUNT;

-- Leave ten medicines without a receipt to exercise the Out of Stock filter.
INSERT dbo.StockReceipt (Id, ClinicId, MedicineId, Batch, Supplier, Expiry, Quantity, UnitCost, ReceivedAt, Actor)
SELECT NEWID(), @ClinicId, m.Id, d.BatchNumber, N'Fictional Pharmacy Supplier',
    DATEADD(day, CASE WHEN d.N <= 15 THEN 15 ELSE 120 + d.N END, @Today),
    CASE WHEN d.N % 5 = 0 THEN 5 ELSE 100 + d.N END,
    CONVERT(decimal(12,2), 10 + d.N * 0.25), SYSDATETIMEOFFSET(), N'Pharmacy SQL demo seed'
FROM @Demo d
JOIN dbo.MedicineStock m ON m.ClinicId = @ClinicId AND m.Name = d.MedicineName AND m.Strength = N'Demo pack'
WHERE d.N <= 90 AND NOT EXISTS (
    SELECT 1 FROM dbo.StockReceipt r WHERE r.ClinicId = @ClinicId AND r.MedicineId = m.Id AND r.Batch = d.BatchNumber);
DECLARE @ReceiptsAdded int = @@ROWCOUNT;
COMMIT;

SELECT @MedicinesAdded AS MedicinesAdded, @ReceiptsAdded AS BatchReceiptsAdded,
    (SELECT COUNT(*) FROM @Demo d JOIN dbo.MedicineStock m ON m.ClinicId = @ClinicId AND m.Name = d.MedicineName AND m.Strength = N'Demo pack') AS DemoMedicineCount;
