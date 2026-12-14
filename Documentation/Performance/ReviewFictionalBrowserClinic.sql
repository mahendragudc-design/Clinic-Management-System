/* REVIEW ONLY. This script is read-only and does not delete or update records.
   Run against the clinic's configured database after confirming the database name.
   A cleanup DELETE script will be prepared only after the owner approves the
   exact clinic and record scope. */
IF DB_NAME() <> N'ClinicManagementSystemDB'
    THROW 51000, 'Wrong database. This review script is scoped to ClinicManagementSystemDB.', 1;
DECLARE @ClinicName nvarchar(150) = N'Fictional Browser Clinic';
DECLARE @ClinicId uniqueidentifier;
SELECT @ClinicId = Id FROM dbo.Clinics WHERE Name = @ClinicName;
IF @ClinicId IS NULL
    THROW 51001, 'The exact fictional clinic was not found; no records were changed.', 1;
SELECT DB_NAME() AS DatabaseName, @ClinicName AS ClinicName, @ClinicId AS ClinicId;
CREATE TABLE #Counts (TableName sysname NOT NULL, RecordCount bigint NOT NULL);
DECLARE @sql nvarchar(max) = N'';
SELECT @sql = @sql + N'INSERT #Counts(TableName,RecordCount) SELECT N''' + REPLACE(t.name,'''','''''') + N''',COUNT_BIG(*) FROM dbo.' + QUOTENAME(t.name) + N' WHERE ClinicId=@id;'
FROM sys.tables t
JOIN sys.schemas s ON s.schema_id=t.schema_id
JOIN sys.columns c ON c.object_id=t.object_id
WHERE s.name=N'dbo' AND c.name=N'ClinicId'
ORDER BY t.name;
EXEC sys.sp_executesql @sql, N'@id uniqueidentifier', @id=@ClinicId;
SELECT TableName, RecordCount FROM #Counts WHERE RecordCount > 0 ORDER BY TableName;
DROP TABLE #Counts;
