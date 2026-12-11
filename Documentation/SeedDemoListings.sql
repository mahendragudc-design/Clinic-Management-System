-- SSMS or sqlcmd, local development only. Existing demo clinic and logins are preserved.
USE [ClinicManagementSystemDB];
SET ANSI_DEFAULTS ON;
SET IMPLICIT_TRANSACTIONS OFF;
SET ARITHABORT ON;
SET NOCOUNT ON;
SET XACT_ABORT ON;
BEGIN TRANSACTION;
DECLARE @clinic uniqueidentifier, @actor nvarchar(80)='Demo listings v1', @lock int;
EXEC @lock=sys.sp_getapplock @Resource='Clinic Test Workspace - demo listings v1',@LockMode='Exclusive',@LockOwner='Transaction';
IF @lock<0 THROW 50000,'Could not acquire demo seed lock.',1;
IF (SELECT COUNT(*) FROM dbo.Clinics WHERE Name='Clinic Test Workspace')<>1
    THROW 50001,'Expected one Clinic Test Workspace demo clinic.',1;
SELECT @clinic=Id FROM dbo.Clinics WHERE Name='Clinic Test Workspace';
IF EXISTS(SELECT 1 FROM dbo.RegistryAudit WHERE ClinicId=@clinic AND Actor=@actor)
BEGIN
    COMMIT;
    PRINT 'Demo batch already installed.';
    RETURN;
END;
DECLARE @now datetimeoffset=SWITCHOFFSET(SYSDATETIMEOFFSET(),'+05:30'),@today date;
SET @today=CONVERT(date,@now);
DECLARE @rows TABLE(n int PRIMARY KEY, firstName nvarchar(40), patient uniqueidentifier DEFAULT NEWID(),
 doctor nvarchar(36) DEFAULT CONVERT(nvarchar(36),NEWID()), pregnancy uniqueidentifier DEFAULT NEWID(),
 rx uniqueidentifier DEFAULT NEWID(), snapshot uniqueidentifier DEFAULT NEWID(), planId uniqueidentifier DEFAULT NEWID(),
 bill uniqueidentifier DEFAULT NEWID(), upi uniqueidentifier DEFAULT NEWID(), billed datetimeoffset,
 seen date, lmp date, charge decimal(18,2), paid decimal(18,2));
INSERT @rows(n,firstName) VALUES (1,'Aarohi'),(2,'Diya'),(3,'Isha'),(4,'Kiara'),(5,'Meera'),
 (6,'Naina'),(7,'Pari'),(8,'Rhea'),(9,'Tara'),(10,'Vani');
UPDATE @rows SET billed=DATEADD(month,-CASE WHEN n>5 THEN n-5 ELSE 0 END,DATEADD(day,-CASE WHEN n BETWEEN 3 AND 5 THEN n-2 ELSE 0 END,@now)),
 seen=DATEADD(day,-CASE WHEN n<4 THEN 0 ELSE n END,@today),
 lmp=DATEADD(week,-CHOOSE(n,8,10,12,16,18,22,25,30,33,36),@today),
 charge=700+100*n,paid=CASE WHEN n=2 THEN 0 WHEN n%3=0 THEN 700+100*n ELSE 200+20*n END;
-- Fictional staff directory entries have no sign-in credential.
INSERT dbo.AspNetUsers(Id,ClinicId,DisplayName,ClinicRole,UserName,NormalizedUserName,Email,NormalizedEmail,
 EmailConfirmed,PhoneNumberConfirmed,TwoFactorEnabled,LockoutEnabled,AccessFailedCount,SecurityStamp,ConcurrencyStamp)
SELECT doctor,@clinic,CONCAT('Dr. ',firstName,' Shah (Demo)'),'Doctor',v.email,UPPER(v.email),v.email,UPPER(v.email),
 0,0,0,1,0,NEWID(),NEWID() FROM @rows CROSS APPLY(SELECT CONCAT('demo.',doctor,'@example.invalid'))v(email);
INSERT dbo.Patients(Id,ClinicId,Number,FirstName,LastName,DateOfBirth,Gender,Mobile,Email,Address,BloodGroup,CreatedAt,Archived)
SELECT patient,@clinic,CONCAT('DEMO-LIST-',RIGHT(CONCAT('0',n),2)),firstName,'Demo',DATEFROMPARTS(1989+n,n,10),'Female',
 CONCAT('0000007',RIGHT(CONCAT('00',n),3)),CONCAT(firstName,'.demo@example.invalid'),'Demo address, Ahmedabad',
 CHOOSE(1+(n-1)%4,'A+','B+','O+','AB+'),IIF(CONVERT(date,billed)<=seen,billed,TODATETIMEOFFSET(CONVERT(datetime2,seen),'+05:30')),0 FROM @rows;
INSERT dbo.Appointments(Id,ClinicId,PatientId,DoctorId,StartsAt,Type,Specialty,Status,SlotReleased)
SELECT NEWID(),@clinic,patient,doctor,DATEADD(minute,540+20*n,TODATETIMEOFFSET(CONVERT(datetime2,CASE WHEN n<=5 THEN @today ELSE seen END),'+05:30')),
 CHOOSE(1+n%3,'Consultation','ANC checkup','Dental review'),CHOOSE(1+n%3,'general','gynecology','dental'),
 CHOOSE(n,'Scheduled','Confirmed','Waiting','In Progress','Cancelled','Completed','Completed','Completed','Completed','Completed'),IIF(n=5,1,0) FROM @rows;
INSERT dbo.Consultations(Id,ClinicId,PatientId,DoctorId,Date,Complaints,Examination,Diagnosis,[Plan],FollowUp,Completed)
SELECT NEWID(),@clinic,patient,doctor,seen,'Routine demonstration visit','Demo examination','Demo assessment','Follow-up review',DATEADD(day,n,@today),1 FROM @rows;
INSERT dbo.Prescriptions(Id,ClinicId,PatientId,DoctorName,IssuedAt)
SELECT rx,@clinic,patient,CONCAT('Dr. ',firstName,' Shah (Demo)'),TODATETIMEOFFSET(CONVERT(datetime2,seen),'+05:30') FROM @rows;
INSERT dbo.PrescriptionItem(Id,PrescriptionId,Medicine,Strength,Dosage,Frequency,Duration,Instructions)
SELECT NEWID(),rx,CONCAT('Demo item ',n),'Sample','Demo','Demo','Demo','Software demonstration only' FROM @rows;
INSERT dbo.Pregnancies(Id,ClinicId,PatientId,RegisteredOn,Lmp,ExpectedDelivery,Risk,IsActive)
SELECT pregnancy,@clinic,patient,seen,lmp,DATEADD(day,280,lmp),CHOOSE(1+n%3,'Low','Moderate','High'),1 FROM @rows;
INSERT dbo.AncVisits(Id,ClinicId,PregnancyId,Date,Type,Complaints,Weight,BloodPressure,Pulse,Temperature,Hemoglobin,
 UrineProtein,UrineSugar,FetalAssessment,Examination,Diagnosis,Advice,NextVisit,HighRiskReview,Completed)
SELECT NEWID(),@clinic,pregnancy,seen,'ANC Checkup','Demo review',55+n,'110/70',72+n,98.4,11.5,'Negative','Negative',
 'Demo observation','Demo examination','Demo assessment','Demo follow-up',DATEADD(day,n,@today),IIF(n%3=2,1,0),IIF(n=10,0,1) FROM @rows;
INSERT dbo.DentalSnapshots(Id,ClinicId,PatientId,RecordedBy,Dentition,RecordedAt)
SELECT snapshot,@clinic,patient,doctor,'Adult',TODATETIMEOFFSET(CONVERT(datetime2,seen),'+05:30') FROM @rows;
INSERT dbo.DentalFindings(Id,ClinicId,SnapshotId,Tooth,Surface,Condition,Notes)
SELECT NEWID(),@clinic,snapshot,11+n%7,'Whole tooth',CHOOSE(1+n%3,'Caries','Filled','Crown'),'Demo finding' FROM @rows;
INSERT dbo.DentalPlans(Id,ClinicId,PatientId,DentistId,StartsOn,ExpectedCompletion,Notes)
SELECT planId,@clinic,patient,doctor,seen,DATEADD(day,21,@today),'Demo treatment plan' FROM @rows;
INSERT dbo.DentalPlanItem(Id,DentalPlanId,Tooth,[Procedure],PlannedSessions,Estimate)
SELECT NEWID(),planId,11+n%7,CHOOSE(1+n%3,'Filling','Cleaning','Crown'),2,800+100*n FROM @rows;
INSERT dbo.DentalSessions(Id,ClinicId,DentalPlanId,StartsAt,Status,Notes)
SELECT NEWID(),@clinic,planId,IIF(n%2=0,DATEADD(day,n,@now),TODATETIMEOFFSET(CONVERT(datetime2,seen),'+05:30')),IIF(n%2=0,'Scheduled','Completed'),'Demo session' FROM @rows;
INSERT dbo.Bills(Id,ClinicId,PatientId,CreatedAt,Total,Paid,Cancelled)
SELECT bill,@clinic,patient,billed,charge,paid,0 FROM @rows;
INSERT dbo.BillItem(Id,BillId,Description,Amount)
SELECT NEWID(),bill,CHOOSE(1+n%3,'Consultation fee','Dental treatment','ANC checkup'),charge FROM @rows;
-- One invoice has two payments and one remains unpaid. Ten payment records in total.
INSERT dbo.Payments(Id,ClinicId,BillId,ReceivedAt,Method,Amount)
SELECT NEWID(),@clinic,bill,billed,IIF(n%2=0,'Debit Card','Cash'),IIF(n=1,paid/2,paid) FROM @rows WHERE paid>0
UNION ALL SELECT NEWID(),@clinic,bill,billed,'Cash',paid/2 FROM @rows WHERE n=1;
-- Historical rejected/failed attempts only. Do not route funds or simulate bank verification.
INSERT dbo.UpiOrder(Id,ClinicId,RequestId,BillId,SubscriptionMonths,Amount,Merchant,Vpa,Mcc,Status,Created)
SELECT upi,@clinic,NEWID(),bill,0,charge,'Demo Clinic - Test Only','demo@fiction','8011',IIF(n%2=0,'Rejected','Failed'),billed FROM @rows;
INSERT dbo.UpiAudit(ClinicId,OrderId,At,Actor,Action,Evidence)
SELECT @clinic,upi,billed,@actor,IIF(n%2=0,'Rejected','Failed'),'Fictional historical attempt. No bank transaction.' FROM @rows;
INSERT dbo.RegistryAudit(ClinicId,RecordId,Actor,Action,At)
SELECT @clinic,patient,@actor,'Demo records imported',@now FROM @rows;
COMMIT;
PRINT 'Inserted ten linked fictional examples per operational listing.';
