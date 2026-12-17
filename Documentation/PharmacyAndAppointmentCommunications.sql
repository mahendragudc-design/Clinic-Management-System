BEGIN TRANSACTION;
IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215063123_PharmacyAndAppointmentCommunications'
)
BEGIN
    ALTER TABLE [Appointments] ADD CONSTRAINT [AK_Appointments_ClinicId_Id] UNIQUE ([ClinicId], [Id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215063123_PharmacyAndAppointmentCommunications'
)
BEGIN
    CREATE TABLE [AppointmentCommunication] (
        [Id] uniqueidentifier NOT NULL,
        [ClinicId] uniqueidentifier NOT NULL,
        [AppointmentId] uniqueidentifier NOT NULL,
        [Kind] nvarchar(24) NOT NULL,
        [InitiatedBy] nvarchar(450) NOT NULL,
        [ConfirmedBy] nvarchar(450) NULL,
        [OpenedAt] datetimeoffset NOT NULL,
        [ConfirmedAt] datetimeoffset NULL,
        CONSTRAINT [PK_AppointmentCommunication] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_AppointmentCommunication_Appointments_ClinicId_AppointmentId] FOREIGN KEY ([ClinicId], [AppointmentId]) REFERENCES [Appointments] ([ClinicId], [Id]) ON DELETE NO ACTION,
        CONSTRAINT [FK_AppointmentCommunication_Clinics_ClinicId] FOREIGN KEY ([ClinicId]) REFERENCES [Clinics] ([Id]) ON DELETE NO ACTION
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215063123_PharmacyAndAppointmentCommunications'
)
BEGIN
    CREATE TABLE [MedicineStock] (
        [Id] uniqueidentifier NOT NULL,
        [ClinicId] uniqueidentifier NOT NULL,
        [Name] nvarchar(140) NOT NULL,
        [Strength] nvarchar(80) NOT NULL,
        [MinimumStock] int NOT NULL,
        CONSTRAINT [PK_MedicineStock] PRIMARY KEY ([Id]),
        CONSTRAINT [AK_MedicineStock_ClinicId_Id] UNIQUE ([ClinicId], [Id]),
        CONSTRAINT [FK_MedicineStock_Clinics_ClinicId] FOREIGN KEY ([ClinicId]) REFERENCES [Clinics] ([Id]) ON DELETE NO ACTION
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215063123_PharmacyAndAppointmentCommunications'
)
BEGIN
    CREATE TABLE [StockReceipt] (
        [Id] uniqueidentifier NOT NULL,
        [ClinicId] uniqueidentifier NOT NULL,
        [MedicineId] uniqueidentifier NOT NULL,
        [Batch] nvarchar(64) NOT NULL,
        [Supplier] nvarchar(140) NOT NULL,
        [Expiry] date NOT NULL,
        [Quantity] int NOT NULL,
        [UnitCost] decimal(12,2) NOT NULL,
        [ReceivedAt] datetimeoffset NOT NULL,
        [Actor] nvarchar(450) NOT NULL,
        CONSTRAINT [PK_StockReceipt] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_StockReceipt_Clinics_ClinicId] FOREIGN KEY ([ClinicId]) REFERENCES [Clinics] ([Id]) ON DELETE NO ACTION,
        CONSTRAINT [FK_StockReceipt_MedicineStock_ClinicId_MedicineId] FOREIGN KEY ([ClinicId], [MedicineId]) REFERENCES [MedicineStock] ([ClinicId], [Id]) ON DELETE NO ACTION
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215063123_PharmacyAndAppointmentCommunications'
)
BEGIN
    CREATE INDEX [IX_AppointmentCommunication_ClinicId_AppointmentId] ON [AppointmentCommunication] ([ClinicId], [AppointmentId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215063123_PharmacyAndAppointmentCommunications'
)
BEGIN
    CREATE INDEX [IX_AppointmentCommunication_ClinicId_OpenedAt] ON [AppointmentCommunication] ([ClinicId], [OpenedAt]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215063123_PharmacyAndAppointmentCommunications'
)
BEGIN
    CREATE UNIQUE INDEX [IX_MedicineStock_ClinicId_Name_Strength] ON [MedicineStock] ([ClinicId], [Name], [Strength]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215063123_PharmacyAndAppointmentCommunications'
)
BEGIN
    CREATE INDEX [IX_StockReceipt_ClinicId_MedicineId_ReceivedAt] ON [StockReceipt] ([ClinicId], [MedicineId], [ReceivedAt]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215063123_PharmacyAndAppointmentCommunications'
)
BEGIN
    INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion])
    VALUES (N'20261215063123_PharmacyAndAppointmentCommunications', N'10.0.16');
END;

COMMIT;
GO

