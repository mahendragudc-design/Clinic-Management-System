using System.Security.Claims;
using System.Text;
using System.Threading.RateLimiting;
using ClinicManagementSystem.Application;
using ClinicManagementSystem.Infrastructure;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;

var builder = WebApplication.CreateBuilder(args);
builder.Logging.AddFilter("Microsoft.AspNetCore.Hosting.Diagnostics", LogLevel.Warning);
var key = builder.Configuration["Authentication:SigningKey"];
if (key is null || Encoding.UTF8.GetByteCount(key) < 32)
    throw new InvalidOperationException("Set Authentication:SigningKey to a random secret of at least 32 bytes.");
var signingKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(key));
builder.Services.AddSingleton(signingKey);
builder.Services.AddHttpContextAccessor();
builder.Services.AddScoped<ICurrentClinic, CurrentClinic>();
var connection = builder.Configuration.GetConnectionString("Clinic");
if (string.IsNullOrWhiteSpace(connection))
{
    if (!builder.Environment.IsDevelopment())
        throw new InvalidOperationException("Configure ConnectionStrings:Clinic before starting the API.");
    connection = "Server=localhost;Database=ClinicManagementSystemDB;Integrated Security=true;Encrypt=true;TrustServerCertificate=true";
}
builder.Services.AddDbContext<ClinicDb>(options => options.UseSqlServer(connection));
builder.Services.AddIdentityCore<ClinicUser>(options =>
{
    options.Password.RequiredLength = 12;
    options.Lockout.MaxFailedAccessAttempts = 5;
}).AddEntityFrameworkStores<ClinicDb>().AddSignInManager();
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme).AddJwtBearer(options =>
{
    options.MapInboundClaims = false;
    options.TokenValidationParameters = new TokenValidationParameters
    {
        ValidateIssuer = true, ValidIssuer = "ClinicManagementSystem",
        ValidateAudience = true, ValidAudience = "ClinicManagementSystem.Web",
        ValidateIssuerSigningKey = true, IssuerSigningKey = signingKey,
        ValidateLifetime = true, ClockSkew = TimeSpan.FromSeconds(10),
        NameClaimType = "sub", RoleClaimType = "role"
    };
    options.Events = new JwtBearerEvents
    {
        OnTokenValidated = async context =>
        {
            var principal = context.Principal!;
            var users = context.HttpContext.RequestServices.GetRequiredService<UserManager<ClinicUser>>();
            var user = await users.FindByIdAsync(principal.FindFirstValue("sub") ?? "");
            if (user is null || user.ClinicId.ToString() != principal.FindFirstValue("clinic") ||
                user.ClinicRole != principal.FindFirstValue("role") ||
                user.SecurityStamp != principal.FindFirstValue("stamp"))
                context.Fail("Session no longer valid.");
        }
    };
});
builder.Services.AddAuthorization(options =>
{
    options.AddPolicy("Admin", policy => policy.RequireRole("Clinic Admin"));
    options.AddPolicy("Registry", policy => policy.RequireRole("Clinic Admin", "Doctor", "Receptionist"));
    options.AddPolicy("Clinical", policy => policy.RequireRole("Doctor"));
});
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.AddPolicy("upi-checkout", context => RateLimitPartition.GetFixedWindowLimiter(
        context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = 120, Window = TimeSpan.FromMinutes(1) }));
    options.AddPolicy("auth", context => RateLimitPartition.GetFixedWindowLimiter(
        context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = 15, Window = TimeSpan.FromMinutes(1) }));
});
builder.Services.AddDataProtection();
builder.Services.AddScoped<IBankPaymentVerifier, ManualStatementVerifier>();
builder.Services.AddProblemDetails();
builder.Services.AddOpenApi();
var app = builder.Build();
app.UseExceptionHandler();
app.Use(async (context, next) =>
{
    if (context.Request.Path.StartsWithSegments("/api")) context.Response.Headers.CacheControl = "no-store";
    await next(context);
});
if (!app.Environment.IsDevelopment()) app.UseHsts();
app.UseHttpsRedirection();
app.UseStaticFiles();
app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();
if (app.Environment.IsDevelopment()) app.MapOpenApi();
app.MapUpi();
app.MapClinicAuth();
app.MapClinicRecords();
app.MapFallback("/api/{**path}", () => Results.NotFound());
app.MapFallbackToFile("index.html");
app.Run();

sealed class CurrentClinic(IHttpContextAccessor accessor) : ICurrentClinic
{
    public Guid? Id => Guid.TryParse(accessor.HttpContext?.User.FindFirstValue("clinic"), out var id) ? id : null;
}
