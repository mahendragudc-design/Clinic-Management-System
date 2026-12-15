using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;


using ClinicManagementSystem.Application;
using ClinicManagementSystem.Domain;
using ClinicManagementSystem.Infrastructure;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;

static class ClinicAuth
{
    internal static void MapClinicAuth(this WebApplication app)
    {
        var auth = app.MapGroup("/api/auth").RequireRateLimiting("auth");
        auth.MapPost("/setup", Setup);
        auth.MapPost("/login", Login);
        auth.MapPost("/refresh", Refresh);
        auth.MapPost("/logout", Logout).RequireAuthorization();
        auth.MapGet("/session", Session).RequireAuthorization();
    }

    private static async Task<IResult> Setup(SetupRequest request, IConfiguration configuration, ClinicDb db,
        UserManager<ClinicUser> users, CancellationToken ct)
    {
        var configured = configuration["Authentication:SetupKey"];
        if (string.IsNullOrWhiteSpace(configured) || configured.Length < 32 ||
            !CryptographicOperations.FixedTimeEquals(
                SHA256.HashData(Encoding.UTF8.GetBytes(configured)),
                SHA256.HashData(Encoding.UTF8.GetBytes(request.SetupKey ?? ""))))
            return Results.Unauthorized();

        var specialty = request.Specialties?.Distinct().ToArray() ?? [];
        if (string.IsNullOrWhiteSpace(request.ClinicName) || request.ClinicName.Length > 150 ||
            string.IsNullOrWhiteSpace(request.DisplayName) || request.DisplayName.Length > 150 ||
            !ValidCredentials(request.Email, request.Password) || specialty.Length == 0 ||
            specialty.Except(ClinicModules.Specialties).Any() ||
            (request.EnablePregnancy && !specialty.Contains("gynecology")))
            return Results.BadRequest(new { error = "Provide valid clinic, administrator, and module settings." });

        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var clinic = new Clinic
        {
            Name = request.ClinicName.Trim(), SpecialtyCodes = string.Join(',', specialty),
            ModuleCodes = string.Join(',', ClinicModules.Available.Where(module =>
                !module.Core && (module.Code != "pregnancy" || request.EnablePregnancy) &&
                module.Specialties.Any(specialty.Contains)).Select(module => module.Code))
        };
        db.Clinics.Add(clinic);
        await db.SaveChangesAsync(ct);
        var user = new ClinicUser
        {
            ClinicId = clinic.Id, DisplayName = request.DisplayName.Trim(), UserName = request.Email.Trim(),
            Email = request.Email.Trim(), ClinicRole = "Clinic Admin", LockoutEnabled = true
        };
        var result = await users.CreateAsync(user, request.Password);
        if (!result.Succeeded)
            return Results.BadRequest(new { error = string.Join(" ", result.Errors.Select(error => error.Description)) });
        await transaction.CommitAsync(ct);
        return Results.Ok(new { clinic.Id });
    }

    private static async Task<IResult> Login(LoginRequest request, UserManager<ClinicUser> users,
        SignInManager<ClinicUser> signIn, SymmetricSecurityKey key, HttpContext context)
    {
        if (!ValidCredentials(request.Email, request.Password)) return Results.Unauthorized();
        var user = await users.FindByNameAsync(request.Email.Trim());
        if (user is null || !(await signIn.CheckPasswordSignInAsync(user, request.Password, true)).Succeeded)
            return Results.Unauthorized();
        user.RefreshExpiresAt = DateTimeOffset.UtcNow.AddHours(8);
        return await IssueSession(user, users, key, context);
    }

    private const string RefreshCookie = "__Secure-clinic-refresh";

    private static async Task<IResult> Refresh(ClinicDb db, UserManager<ClinicUser> users,
        SymmetricSecurityKey key, HttpContext context, CancellationToken ct)
    {
        var raw = context.Request.Cookies[RefreshCookie];
        if (raw is not { Length: 64 }) return Results.Unauthorized();
        var hash = Hash(raw);
        var user = await db.Users.SingleOrDefaultAsync(x => x.RefreshHash == hash, ct);
        if (user is null || user.RefreshExpiresAt is not { } expires || expires <= DateTimeOffset.UtcNow ||
            await users.IsLockedOutAsync(user))
            return Results.Unauthorized();
        return await IssueSession(user, users, key, context);
    }

    private static async Task<IResult> IssueSession(ClinicUser user, UserManager<ClinicUser> users,
        SymmetricSecurityKey key, HttpContext context)
    {
        var raw = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
        user.RefreshHash = Hash(raw);
        if (!(await users.UpdateAsync(user)).Succeeded) return Results.Conflict();
        context.Response.Cookies.Append(RefreshCookie, raw, CookieOptions(user.RefreshExpiresAt));
        var token = new JwtSecurityToken("ClinicManagementSystem", "ClinicManagementSystem.Web",
        [
            new("sub", user.Id), new("clinic", user.ClinicId.ToString()),
            new("role", user.ClinicRole), new("stamp", user.SecurityStamp!)
        ], expires: DateTime.UtcNow.AddMinutes(15), signingCredentials: new SigningCredentials(key, SecurityAlgorithms.HmacSha256));
        return Results.Ok(new { accessToken = new JwtSecurityTokenHandler().WriteToken(token) });
    }

    private static async Task<IResult> Logout(ClaimsPrincipal principal, UserManager<ClinicUser> users, HttpContext context)
    {
        var user = await users.FindByIdAsync(principal.FindFirstValue("sub")!);
        if (user is null) return Results.Unauthorized();
        user.RefreshHash = null;
        user.RefreshExpiresAt = null;
        if (!(await users.UpdateSecurityStampAsync(user)).Succeeded) return Results.Conflict();
        context.Response.Cookies.Delete(RefreshCookie, CookieOptions(null));
        return Results.NoContent();
    }

    private static async Task<IResult> Session(ClaimsPrincipal principal, ICurrentClinic tenant,
        ClinicDb db, CancellationToken ct)
    {
        var clinic = await db.Clinics.SingleAsync(x => x.Id == tenant.Id, ct);
        var user = await db.Users.SingleAsync(x => x.Id == principal.FindFirstValue("sub")!, ct);
        var modules = ClinicModules.Enabled(clinic.ModuleCodes).Where(module => module.Code switch
        {
            "settings" or "billing" or "reports" => user.ClinicRole == "Clinic Admin",
            "pharmacy" => user.ClinicRole is "Clinic Admin" or "Pharmacist",
            "dashboard" => user.ClinicRole != "Pharmacist",
            "pregnancy" or "dental-chart" or "visits" or "prescriptions" or "patient-reports" or "follow-ups" => user.ClinicRole == "Doctor",
            "patients" or "appointments" or "communications" => user.ClinicRole is "Clinic Admin" or "Doctor" or "Receptionist",
            _ => true
        });
        return Results.Ok(new
        {
            clinic.Name,clinic.Address,clinic.ContactMobile,clinic.ContactEmail,clinic.Logo, user.DisplayName, user.ClinicRole, modules,
            specialties = clinic.SpecialtyCodes.Split(','),
            pregnancyEnabled = ClinicModules.Enabled(clinic.ModuleCodes).Any(m => m.Code == "pregnancy"),
            dentalEnabled = ClinicModules.Enabled(clinic.ModuleCodes).Any(m => m.Code == "dental-chart")
        });
    }

    private static string Hash(string value) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(value)));

    private static CookieOptions CookieOptions(DateTimeOffset? expires) =>
        new() { HttpOnly = true, Secure = true, SameSite = SameSiteMode.Strict, Path = "/api/auth", Expires = expires };

    private static bool ValidCredentials(string? email, string? password) =>
        !string.IsNullOrWhiteSpace(email) && email.Trim().Length <= 254 &&
        System.Net.Mail.MailAddress.TryCreate(email.Trim(), out var address) &&
        address.Address == email.Trim() && password is { Length: > 0 and <= 128 };

    private record SetupRequest(string SetupKey, string ClinicName, string DisplayName, string Email,
        string Password, string[] Specialties, bool EnablePregnancy);
    private record LoginRequest(string Email, string Password);
}









