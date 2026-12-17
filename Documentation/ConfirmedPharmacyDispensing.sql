BEGIN TRANSACTION;
IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215065411_ConfirmedPharmacyDispensing'
)
BEGIN
    ALTER TABLE [PrescriptionItem] ADD [StockMedicineId] uniqueidentifier NULL;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215065411_ConfirmedPharmacyDispensing'
)
BEGIN
    ALTER TABLE [StockReceipt] ADD CONSTRAINT [AK_StockReceipt_ClinicId_Id] UNIQUE ([ClinicId], [Id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215065411_ConfirmedPharmacyDispensing'
)
BEGIN
    CREATE TABLE [StockDispense] (
        [Id] uniqueidentifier NOT NULL,
        [ClinicId] uniqueidentifier NOT NULL,
        [RequestId] uniqueidentifier NOT NULL,
        [StockReceiptId] uniqueidentifier NOT NULL,
        [PrescriptionItemId] uniqueidentifier NOT NULL,
        [BillId] uniqueidentifier NULL,
        [Quantity] int NOT NULL,
        [Amount] decimal(18,2) NOT NULL,
        [At] datetimeoffset NOT NULL,
        [Actor] nvarchar(450) NOT NULL,
        CONSTRAINT [PK_StockDispense] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_StockDispense_Clinics_ClinicId] FOREIGN KEY ([ClinicId]) REFERENCES [Clinics] ([Id]) ON DELETE NO ACTION,
        CONSTRAINT [FK_StockDispense_PrescriptionItem_PrescriptionItemId] FOREIGN KEY ([PrescriptionItemId]) REFERENCES [PrescriptionItem] ([Id]) ON DELETE NO ACTION,
        CONSTRAINT [FK_StockDispense_StockReceipt_ClinicId_StockReceiptId] FOREIGN KEY ([ClinicId], [StockReceiptId]) REFERENCES [StockReceipt] ([ClinicId], [Id]) ON DELETE NO ACTION
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215065411_ConfirmedPharmacyDispensing'
)
BEGIN
    CREATE INDEX [IX_StockDispense_ClinicId_PrescriptionItemId] ON [StockDispense] ([ClinicId], [PrescriptionItemId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215065411_ConfirmedPharmacyDispensing'
)
BEGIN
    CREATE INDEX [IX_StockDispense_ClinicId_RequestId] ON [StockDispense] ([ClinicId], [RequestId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215065411_ConfirmedPharmacyDispensing'
)
BEGIN
    CREATE INDEX [IX_StockDispense_ClinicId_StockReceiptId] ON [StockDispense] ([ClinicId], [StockReceiptId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215065411_ConfirmedPharmacyDispensing'
)
BEGIN
    CREATE INDEX [IX_StockDispense_PrescriptionItemId] ON [StockDispense] ([PrescriptionItemId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215065411_ConfirmedPharmacyDispensing'
)
BEGIN
    INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion])
    VALUES (N'20261215065411_ConfirmedPharmacyDispensing', N'10.0.16');
END;

COMMIT;
GO

