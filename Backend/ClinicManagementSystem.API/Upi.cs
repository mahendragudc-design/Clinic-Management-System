using System.Globalization;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using ClinicManagementSystem.Application;
using ClinicManagementSystem.Domain;
using ClinicManagementSystem.Infrastructure;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using Microsoft.Data.SqlClient;
using QRCoder;

public record MerchantInput(string Name, string Vpa, string Mcc, bool Enabled);
public record OrderInput(Guid RequestId, Guid? BillId, decimal Amount);

public record BankReview(string Status, string Note, string? StatementUtr, decimal? StatementAmount, string? StatementVpa);
public interface IBankPaymentVerifier
{
    Task<bool> Matches(UpiOrder order, BankReview review, CancellationToken ct);
}
public sealed class ManualStatementVerifier : IBankPaymentVerifier
{
    public Task<bool> Matches(UpiOrder order, BankReview review, CancellationToken ct) =>
        Task.FromResult(review.StatementAmount == order.Amount &&
            string.Equals(review.StatementVpa?.Trim(), order.Vpa, StringComparison.OrdinalIgnoreCase) &&
            Upi.ValidUtr(review.StatementUtr) && (review.Status == "Refunded"
                ? review.StatementUtr != order.Utr : review.StatementUtr == order.Utr));
}

public static class Upi
{
    private sealed record Tenant(Guid? Id) : ICurrentClinic;

    internal static bool ValidUtr(string? value) => Regex.IsMatch(value ?? "", @"\A[0-9]{12}\z");
    private static bool ValidMerchant(MerchantInput m) => !string.IsNullOrWhiteSpace(m.Name) &&
        m.Name.Trim().Length <= 80 && Regex.IsMatch(m.Vpa ?? "", @"\A[A-Za-z0-9][A-Za-z0-9._-]{1,95}@[A-Za-z0-9]{2,23}\z") &&
        Regex.IsMatch(m.Mcc ?? "", @"\A[0-9]{4}\z");
    private static MerchantInput Platform(IConfiguration c) => new(
        c["Upi:Platform:Name"] ?? "", c["Upi:Platform:Vpa"] ?? "", c["Upi:Platform:Mcc"] ?? "",
        bool.TryParse(c["Upi:Platform:Enabled"], out var enabled) && enabled);
    private static decimal Price(IConfiguration c) => decimal.TryParse(c["Upi:MonthlyPrice"], NumberStyles.AllowDecimalPoint, CultureInfo.InvariantCulture, out var price) ? price : 0;
    private static bool Money(decimal n) => n > 0 && n <= 10000000 && decimal.Round(n, 2) == n;
    private static bool Reviewer(ClaimsPrincipal user, IConfiguration c) =>
        (c.GetSection("Upi:PlatformReviewerIds").Get<string[]>() ?? []).Contains(user.FindFirstValue("sub"));
    private static string Actor(ClaimsPrincipal user) => user.FindFirstValue("sub")!;
    private static IResult Bad(string message) => Results.BadRequest(new { error = message });
    private static void Audit(ClinicDb db, Guid? order, string actor, string action, string evidence = "", string? settledReference = null) =>
        db.Add(new UpiAudit { ClinicId = db.CurrentClinicId!.Value, OrderId = order, Actor = actor, Action = action, Evidence = evidence, SettledBankReference = settledReference });
    private static object Row(UpiOrder o) => new { o.Id, o.BillId, invoice = Invoice(o), o.Amount, o.Merchant, o.Vpa, o.Status, o.Utr, o.RefundUtr, o.Created, o.VerifiedAt };
    private static string Invoice(UpiOrder o) => o.BillId is Guid bill ? $"INV-{bill:N}" : $"SUB-{o.Id:N}";
    private static async Task<MerchantInput> Merchant(ClinicDb db, IConfiguration config, bool subscription)
    {
        if (subscription) return Platform(config);
        return await db.Set<MerchantSettings>().Select(x => new MerchantInput(x.Name,x.Vpa,x.Mcc,x.Enabled)).SingleOrDefaultAsync() ?? new("", "", "", false);
    }
    public static void MapUpi(this WebApplication app)
    {
        var api = app.MapGroup("/api/upi").RequireAuthorization("Admin");
        api.AddEndpointFilter(async (context, next) =>
        {
            try { return await next(context); }
            catch (DbUpdateConcurrencyException) { return Results.Conflict(new { error = "Payment or balance changed. Reload and retry." }); }
            catch (DbUpdateException e) when (e.InnerException is SqlException { Number: 2601 or 2627 })
            { return Results.Conflict(new { error = "This request or bank reference has already been recorded." }); }
        });
        api.MapGet("/settings", async (ClinicDb db, IConfiguration c) => await Merchant(db,c,false));
        api.MapPut("/settings", async (MerchantInput input, ClinicDb db, ClaimsPrincipal user, IConfiguration c) =>
        {
            if (input.Enabled && (!ValidMerchant(input) || string.Equals(input.Vpa, Platform(c).Vpa,StringComparison.OrdinalIgnoreCase)))
                return Bad("Enter bank-issued clinic merchant details and a four-digit MCC. The platform account is reserved.");
            var m = await db.Set<MerchantSettings>().SingleOrDefaultAsync();
            if (m == null) { m = new() { ClinicId = db.CurrentClinicId!.Value }; db.Add(m); }
            if (ValidMerchant(input)) { m.Name = input.Name.Trim(); m.Vpa = input.Vpa.ToLowerInvariant(); m.Mcc = input.Mcc; }
            m.Enabled = input.Enabled;
            Audit(db,null,Actor(user),"Merchant settings",$"{m.Name} {m.Vpa} {m.Mcc} enabled={m.Enabled}");
            await db.SaveChangesAsync(); return Results.NoContent();
        });
        api.MapGet("/subscriptions", async (ClinicDb db, IConfiguration c, ClaimsPrincipal user) =>
        {
            var orders = await db.Set<UpiOrder>().Where(x => x.BillId == null).OrderBy(x => x.VerifiedAt).ThenBy(x => x.Created).ToListAsync();
            DateTimeOffset? until = null;
            foreach (var o in orders.Where(x => x.Status == "Verified"))
                until = (until > o.VerifiedAt ? until.Value : o.VerifiedAt!.Value).AddMonths(o.SubscriptionMonths);
            var p = Platform(c);
            return new { enabled = p.Enabled && ValidMerchant(p) && Money(Price(c)), price = Price(c), until, reviewer = Reviewer(user,c), orders = orders.OrderByDescending(x=>x.Created).Select(Row) };
        });
        api.MapGet("/platform-queue", async (ClinicDb db, IConfiguration c, ClaimsPrincipal user) =>
            !Reviewer(user,c) ? Results.Forbid() : Results.Ok((await db.Set<UpiOrder>().IgnoreQueryFilters()
                .Where(x => x.BillId == null).OrderByDescending(x=>x.Created).ToListAsync()).Select(Row)));
        api.MapGet("/bill/{id:guid}", async (Guid id, ClinicDb db) => (await db.Set<UpiOrder>().Where(x => x.BillId == id).OrderByDescending(x=>x.Created).ToListAsync()).Select(Row));
        api.MapPost("/orders", Create);
        api.MapGet("/orders/{id:guid}/link", async (Guid id, ClinicDb db, IDataProtectionProvider keys) =>
        {
            var o = await db.Set<UpiOrder>().SingleOrDefaultAsync(x => x.Id == id);
            return o == null ? Results.NotFound() : Results.Ok(new { token = Protector(keys).Protect($"{o.ClinicId:N}/{o.Id:N}",TimeSpan.FromDays(7)) });
        });
        api.MapGet("/orders/{id:guid}/audit", async (Guid id, ClinicDb db) =>
            await db.Set<UpiAudit>().Where(x=>x.OrderId == id).OrderBy(x=>x.Id).Select(x=>new { x.At,x.Actor,x.Action,x.Evidence }).ToListAsync());
        api.MapGet("/settings/audit", async (ClinicDb db) => await db.Set<UpiAudit>().Where(x=>x.OrderId == null)
            .OrderByDescending(x=>x.Id).Select(x=>new { x.At,x.Actor,x.Action,x.Evidence }).ToListAsync());
        api.MapPost("/orders/{id:guid}/review", Review);
        app.MapPost("/api/upi/checkout", Checkout).RequireRateLimiting("upi-checkout");
    }
    private static async Task<IResult> Create(OrderInput input, ClinicDb db, IConfiguration c, ClaimsPrincipal user)
    {
        var amount = input.BillId == null ? Price(c) : input.Amount;
        if (input.RequestId == Guid.Empty || !Money(amount) || input.Amount != amount) return Bad("Invalid request or amount. Check the current price.");
        var orders = db.Set<UpiOrder>();
        var existing = await orders.SingleOrDefaultAsync(x=>x.RequestId == input.RequestId);
        if (existing != null) return existing.BillId == input.BillId && existing.Amount == amount ? Results.Ok(Row(existing)) : Results.Conflict();
        var merchant = await Merchant(db,c,input.BillId == null);
        if (!merchant.Enabled || !ValidMerchant(merchant) || (input.BillId != null && string.Equals(merchant.Vpa,Platform(c).Vpa,StringComparison.OrdinalIgnoreCase)))
            return Bad("The receiving merchant is unavailable.");
        if (input.BillId != null)
        {
            var bill = await db.Bills.SingleOrDefaultAsync(x=>x.Id == input.BillId);
            if (bill == null) return Results.NotFound();
            if (bill.Cancelled) return Bad("This invoice is cancelled.");
            if (amount > bill.Total-bill.Paid) return Bad("Amount exceeds the invoice balance.");
        }
        var o = new UpiOrder { ClinicId = db.CurrentClinicId!.Value, RequestId = input.RequestId, BillId = input.BillId,
            SubscriptionMonths = input.BillId == null ? 1 : 0, Amount = amount, Merchant = merchant.Name, Vpa = merchant.Vpa, Mcc = merchant.Mcc };
        db.Add(o); Audit(db,o.Id,Actor(user),"Pending"); await db.SaveChangesAsync(); return Results.Ok(Row(o));
    }
    private static ITimeLimitedDataProtector Protector(IDataProtectionProvider keys) => keys.CreateProtector("Clinic.Upi.Checkout.v1").ToTimeLimitedDataProtector();
    public record CheckoutInput(string Token, string? Utr);
    private static async Task<IResult> Checkout(CheckoutInput input, IDataProtectionProvider keys, DbContextOptions<ClinicDb> options, IConfiguration c)
    {
        string[] parts;
        try { parts = Protector(keys).Unprotect(input.Token ?? "").Split('/'); }
        catch (Exception e) when (e is CryptographicException or FormatException) { return Results.NotFound(); }
        await using var db = new ClinicDb(options,new Tenant(Guid.ParseExact(parts[0],"N")));
        var id = Guid.ParseExact(parts[1],"N");
        var o = await db.Set<UpiOrder>().SingleOrDefaultAsync(x => x.Id == id);
        if (o == null) return Results.NotFound();
        var m = await Merchant(db,c,o.BillId == null);
        var available = (o.BillId == null || !string.Equals(m.Vpa, Platform(c).Vpa, StringComparison.OrdinalIgnoreCase)) &&
            m.Enabled && string.Equals(m.Vpa,o.Vpa,StringComparison.OrdinalIgnoreCase) && m.Mcc == o.Mcc &&
            (o.BillId == null || await db.Bills.AnyAsync(b=>b.Id == o.BillId && !b.Cancelled && b.Total-b.Paid >= o.Amount));
        if (input.Utr != null)
        {
            if (!ValidUtr(input.Utr)) return Bad("Enter the 12-digit UPI reference.");
            if (o.Status == "Pending Verification" && o.Utr == input.Utr) return Results.Ok(new { o.Status });
            if (o.Status != "Pending") return Results.Conflict();
            o.Utr = input.Utr; o.Status = "Pending Verification"; Audit(db,o.Id,"Checkout holder",o.Status,o.Utr);
            try { await db.SaveChangesAsync(); }
            catch (DbUpdateConcurrencyException) { return Results.Conflict(); }
            catch (DbUpdateException e) when (e.InnerException is SqlException { Number: 2601 or 2627 }) { return Results.Conflict(); }
        }
        string? intent = null, qr = null;
        if (available && o.Status == "Pending")
        {
            intent = "upi://pay" + QueryString.Create(new Dictionary<string,string?> {
                ["pa"]=o.Vpa, ["pn"]=o.Merchant, ["mc"]=o.Mcc, ["tr"]=o.Id.ToString("N"),
                ["am"]=o.Amount.ToString("0.00",CultureInfo.InvariantCulture), ["cu"]="INR" }).ToUriComponent();
            using var data = QRCodeGenerator.GenerateQrCode(intent, QRCodeGenerator.ECCLevel.M);
            using var png = new PngByteQRCode(data);
            qr = "data:image/png;base64," + Convert.ToBase64String(png.GetGraphic(6));
        }
        var items = await db.Bills.Where(b => b.Id == o.BillId).SelectMany(b => b.Items)
            .OrderBy(i => i.Id).Select(i => new { i.Description, i.Amount }).ToListAsync();
        return Results.Ok(new { invoice = Invoice(o), items, o.Amount, o.Status, o.Merchant, o.Vpa, utr = o.Status == "Verified" ? o.Utr : null, o.VerifiedAt, intent, qr, reference = o.Id.ToString("N") });
    }
    private static async Task<IResult> Review(Guid id, BankReview input, ClinicDb caller, ClaimsPrincipal user,
    DbContextOptions<ClinicDb> options, IConfiguration c, IBankPaymentVerifier verifier, CancellationToken ct)
    {
        var clinic = caller.CurrentClinicId;
        if (Reviewer(user,c))
        {
            var owner = await caller.Set<UpiOrder>().IgnoreQueryFilters().Where(x=>x.Id == id && x.BillId == null)
                .Select(x=>(Guid?)x.ClinicId).SingleOrDefaultAsync(ct);
            clinic = owner ?? clinic;
        }
        await using var db = new ClinicDb(options,new Tenant(clinic));
        var o = await db.Set<UpiOrder>().SingleOrDefaultAsync(x=>x.Id == id,ct);
        if (o == null) return Results.NotFound();
        if (o.BillId == null && !Reviewer(user,c)) return Results.Forbid();
        if (string.IsNullOrWhiteSpace(input.Note) || input.Note.Length > 400) return Bad("Record a bank statement locator or reason, up to 400 characters.");
        var valid = input.Status switch {
            "Failed" => o.Status is "Pending" or "Pending Verification",
            "Rejected" or "Verified" => o.Status == "Pending Verification",
            "Refunded" => o.Status == "Verified",
            _ => false };
        if (!valid) return Results.Conflict(new { error = "Invalid transition. Reload the payment." });
        if (input.Status is "Verified" or "Refunded")
        {
            if (!await verifier.Matches(o,input,ct)) return Bad("Statement reference, merchant and INR amount must match.");
            bool refund = input.Status == "Refunded";
            if (o.BillId != null)
            {
                var bill = await db.Bills.SingleAsync(x=>x.Id == o.BillId,ct);
                if (bill.Cancelled) return Bad("This invoice is cancelled.");
                if (!refund && o.Amount > bill.Total-bill.Paid) return Bad("Outstanding balance has changed. Reconcile the excess credit with the bank.");
                decimal delta = refund ? -o.Amount : o.Amount;
                bill.Paid += delta;
                db.Payments.Add(new Payment { ClinicId = o.ClinicId, BillId = bill.Id, Amount = delta, Reference=input.StatementUtr, Method = refund ? "UPI refund" : "UPI" });
            }
            if (refund) o.RefundUtr = input.StatementUtr;
            else o.VerifiedAt = DateTimeOffset.UtcNow;
        }
        Audit(db,o.Id,Actor(user),input.Status,$"{input.Note.Trim()} | {input.StatementUtr ?? o.Utr} {input.StatementVpa} {input.StatementAmount}",
            input.Status is "Verified" or "Refunded" ? input.StatementUtr : null);
        if (input.Status is "Rejected" or "Failed") o.Utr = null; // Preserve the disputed claim in audit while releasing it for its rightful invoice.
        o.Status = input.Status;
        await db.SaveChangesAsync(ct);
        return Results.Ok(Row(o));
    }
}
