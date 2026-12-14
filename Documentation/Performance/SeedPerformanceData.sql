SET ANSI_DEFAULTS ON;
SET IMPLICIT_TRANSACTIONS OFF;
SET ARITHABORT ON;
SET NOCOUNT ON;
SET XACT_ABORT ON;
IF DB_NAME()<>'ClinicManagementSystemDB_PerformanceTest' THROW 51000,'Run only on performance test database.',1;
DECLARE @clinic uniqueidentifier,@admin nvarchar(450),@now datetimeoffset=SYSDATETIMEOFFSET(),@today date=CONVERT(date,GETDATE());
SELECT @clinic=Id FROM Clinics WHERE Name='Clinic Performance Test';
SELECT TOP(1) @admin=Id FROM AspNetUsers WHERE ClinicId=@clinic AND ClinicRole='Clinic Admin';
IF @clinic IS NULL OR @admin IS NULL THROW 51001,'Provision the isolated performance test clinic first.',1;
IF EXISTS(SELECT 1 FROM Patients WHERE ClinicId=@clinic AND Number LIKE 'PERF-%') THROW 51002,'Performance seed already exists.',1;
BEGIN TRANSACTION;
CREATE TABLE #Rows(n int PRIMARY KEY,PatientId uniqueidentifier,InvoiceId uniqueidentifier);
WITH N AS(SELECT 1 n UNION ALL SELECT n+1 FROM N WHERE n<10000)
INSERT #Rows SELECT n,NEWID(),NEWID() FROM N OPTION (MAXRECURSION 0);
INSERT Patients(Id,ClinicId,Number,FirstName,LastName,DateOfBirth,Gender,Mobile,Email,Address,BloodGroup,CreatedAt,Archived)
SELECT PatientId,@clinic,CONCAT('PERF-',FORMAT(n,'00000')),CONCAT('Load',n),'Patient','1990-01-01','Other',
CONCAT('90000',FORMAT(n,'00000')),CONCAT('load',n,'@example.invalid'),'Test data','O+',DATEADD(day,-n%180,@now),0 FROM #Rows;
INSERT Appointments(Id,ClinicId,PatientId,StartsAt,Type,Specialty,Status,SlotReleased)
SELECT NEWID(),@clinic,PatientId,DATEADD(minute,n*2,DATEADD(day,n%14,@now)),'Performance consultation','general','Scheduled',0 FROM #Rows CROSS APPLY(VALUES(1),(2)) x(copy);
INSERT Consultations(Id,ClinicId,PatientId,DoctorId,Date,Complaints,Examination,Diagnosis,[Plan],FollowUp,Completed)
SELECT NEWID(),@clinic,PatientId,@admin,DATEADD(day,-n%30,@today),'Synthetic load','Synthetic load','Synthetic load','Synthetic load',DATEADD(day,30,@today),1 FROM #Rows;
INSERT Prescriptions(Id,ClinicId,PatientId,DoctorName,IssuedAt)
SELECT NEWID(),@clinic,PatientId,'Performance Test Doctor',DATEADD(day,-n%30,@now) FROM #Rows;
INSERT Bills(Id,ClinicId,PatientId,CreatedAt,Total,Paid,Cancelled,Discount,TaxRate,TaxAmount,Integrated)
SELECT InvoiceId,@clinic,PatientId,DATEADD(day,-n%30,@now),500,0,0,0,0,0,0 FROM #Rows;
INSERT BillItem(Id,BillId,Description,Amount) SELECT NEWID(),InvoiceId,'Load consultation',500 FROM #Rows;
COMMIT;
SELECT 'Patients' Category,COUNT(*) RowsAdded FROM Patients WHERE ClinicId=@clinic AND Number LIKE 'PERF-%'
UNION ALL SELECT 'Appointments',COUNT(*) FROM Appointments WHERE ClinicId=@clinic AND Type='Performance consultation'
UNION ALL SELECT 'Consultations',COUNT(*) FROM Consultations WHERE ClinicId=@clinic AND Complaints='Synthetic load'
UNION ALL SELECT 'Prescriptions',COUNT(*) FROM Prescriptions WHERE ClinicId=@clinic AND DoctorName='Performance Test Doctor'
UNION ALL SELECT 'Invoices',COUNT(*) FROM Bills WHERE ClinicId=@clinic AND PatientId IN(SELECT PatientId FROM #Rows);
