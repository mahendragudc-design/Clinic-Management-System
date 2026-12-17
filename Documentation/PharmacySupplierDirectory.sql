BEGIN TRANSACTION;
IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215070055_PharmacySupplierDirectory'
)
BEGIN
    ALTER TABLE [StockReceipt] ADD [SupplierId] uniqueidentifier NULL;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215070055_PharmacySupplierDirectory'
)
BEGIN
    CREATE TABLE [PharmacySupplier] (
        [Id] uniqueidentifier NOT NULL,
        [ClinicId] uniqueidentifier NOT NULL,
        [Name] nvarchar(140) NOT NULL,
        [Contact] nvarchar(140) NULL,
        [Mobile] nvarchar(32) NULL,
        [Email] nvarchar(254) NULL,
        [Address] nvarchar(500) NULL,
        [TaxNumber] nvarchar(20) NULL,
        [Active] bit NOT NULL,
        [Version] rowversion NOT NULL,
        CONSTRAINT [PK_PharmacySupplier] PRIMARY KEY ([Id]),
        CONSTRAINT [AK_PharmacySupplier_ClinicId_Id] UNIQUE ([ClinicId], [Id]),
        CONSTRAINT [FK_PharmacySupplier_Clinics_ClinicId] FOREIGN KEY ([ClinicId]) REFERENCES [Clinics] ([Id]) ON DELETE NO ACTION
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215070055_PharmacySupplierDirectory'
)
BEGIN
    CREATE INDEX [IX_StockReceipt_ClinicId_SupplierId] ON [StockReceipt] ([ClinicId], [SupplierId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215070055_PharmacySupplierDirectory'
)
BEGIN
    CREATE UNIQUE INDEX [IX_PharmacySupplier_ClinicId_Name] ON [PharmacySupplier] ([ClinicId], [Name]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215070055_PharmacySupplierDirectory'
)
BEGIN
    ALTER TABLE [StockReceipt] ADD CONSTRAINT [FK_StockReceipt_PharmacySupplier_ClinicId_SupplierId] FOREIGN KEY ([ClinicId], [SupplierId]) REFERENCES [PharmacySupplier] ([ClinicId], [Id]) ON DELETE NO ACTION;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261215070055_PharmacySupplierDirectory'
)
BEGIN
    INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion])
    VALUES (N'20261215070055_PharmacySupplierDirectory', N'10.0.16');
END;

COMMIT;
GO

