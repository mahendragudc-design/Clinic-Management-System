-- Select the correct clinic database in SSMS.
-- Enter the clinic ID, staff email and actual mobile number. No schema migration is needed.
-- Find the clinic ID: SELECT Id, Name FROM dbo.Clinics ORDER BY Name;
SET NOCOUNT ON;
SET XACT_ABORT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
SET ANSI_PADDING ON;
SET ANSI_WARNINGS ON;
SET CONCAT_NULL_YIELDS_NULL ON;
SET ARITHABORT ON;
SET NUMERIC_ROUNDABORT OFF;
DECLARE @ClinicId uniqueidentifier = NULL;
DECLARE @Email nvarchar(254) = N'';
DECLARE @Mobile nvarchar(32) = N'';

IF @ClinicId IS NULL OR @Email = N'' OR @Mobile = N''
    THROW 51000, 'Set @ClinicId, @Email and @Mobile before running this script.', 1;
IF NOT ((LEN(@Mobile) = 10 AND @Mobile NOT LIKE '%[^0-9]%') OR (
    LEN(@Mobile) BETWEEN 11 AND 16 AND @Mobile LIKE '+[1-9]%' AND SUBSTRING(@Mobile, 2, 32) NOT LIKE '%[^0-9]%'))
    THROW 51001, 'Enter a 10-digit mobile number or a number with +country code.', 1;

BEGIN TRANSACTION;
UPDATE dbo.AspNetUsers
SET PhoneNumber = @Mobile, PhoneNumberConfirmed = 0, ConcurrencyStamp = CONVERT(nvarchar(36), NEWID())
WHERE ClinicId = @ClinicId AND NormalizedEmail = UPPER(LTRIM(RTRIM(@Email)));

IF @@ROWCOUNT <> 1
BEGIN
    ROLLBACK;
    THROW 51002, 'Expected one matching staff user in the selected clinic. No changes were saved.', 1;
END;
COMMIT;
SELECT DisplayName, Email, PhoneNumber FROM dbo.AspNetUsers
WHERE ClinicId = @ClinicId AND NormalizedEmail = UPPER(LTRIM(RTRIM(@Email)));
