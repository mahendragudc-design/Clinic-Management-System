using ClinicManagementSystem.Application;
using ClinicManagementSystem.Domain;
using ClinicManagementSystem.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace ClinicManagementSystem.Tests;

public sealed class ClinicIsolationTests
{
    [Theory]
    [InlineData(typeof(Patient))]
    [InlineData(typeof(Pregnancy))]
    [InlineData(typeof(AncVisit))]
    [InlineData(typeof(Appointment))]
    public void TenantRecordsHaveQueryFilters(Type entity)
    {
        using var db = CreateDb(Guid.NewGuid());
        Assert.NotEmpty(db.Model.FindEntityType(entity)!.GetDeclaredQueryFilters());
        Assert.Contains("[ClinicId]", db.Patients.ToQueryString());
    }

    [Fact]
    public async Task RejectsForeignClinicBeforeSendingChangesToSql()
    {
        using var db = CreateDb(Guid.NewGuid());
        db.Patients.Add(new Patient
        {
            ClinicId = Guid.NewGuid(), Number = "FICTIONAL", FirstName = "Fictional",
            LastName = "Record", Gender = "Unspecified", Mobile = "0000"
        });
        await Assert.ThrowsAsync<InvalidOperationException>(() => db.SaveChangesAsync());
    }

    [Fact]
    public void SpecialtyModuleRemainsOptional()
    {
        Assert.DoesNotContain(ClinicModules.Enabled(""), module => !module.Core);
        Assert.Contains(ClinicModules.Enabled("pregnancy"), module => module.Code == "pregnancy");
        Assert.Contains(ClinicModules.Enabled("unknown"), module => module.Code == "dashboard");
    }

    private static ClinicDb CreateDb(Guid tenant) => new(
        new DbContextOptionsBuilder<ClinicDb>().UseSqlServer(
            "Server=localhost;Database=ClinicManagementSystemDB;Integrated Security=true").Options, new Tenant(tenant));

    private sealed record Tenant(Guid? Id) : ICurrentClinic;
}
