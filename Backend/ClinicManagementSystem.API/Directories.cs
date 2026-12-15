using System.Security.Claims;
using ClinicManagementSystem.Domain;
using ClinicManagementSystem.Infrastructure;
using Microsoft.EntityFrameworkCore;

static partial class ClinicRecords
{
    private record DirectoryFilter(string? Search, string? Status, string? Sort, string? Doctor,
        DateOnly? From, DateOnly? To, int? Page, int? Size,Guid? PatientId);
    private record Branding(string? Address,string? ContactMobile,string? ContactEmail,string? Logo,string? DoctorId,string? RegistrationNumber);
    private record Revision(byte[] Version);
    private record EditPatient(PatientInput Patient, byte[] Version);
    private record Charge(string Description, decimal Amount);
    private record InvoiceChange(byte[] Version, Charge[]? Items);
    private static readonly TimeSpan India = TimeSpan.FromMinutes(330);
    private static DateTimeOffset Midnight(DateOnly date) => new(date.ToDateTime(TimeOnly.MinValue), India);
    private static bool InvalidPatient(PatientInput i) => !Text(i.FirstName,80) || !Text(i.LastName,80)
        || !Text(i.Mobile,24) || !Text(i.Gender,32) || i.Email?.Length > 254 || i.Address?.Length > 500
        || i.BloodGroup?.Length > 12 || i.DateOfBirth.Year < 1900 || i.DateOfBirth > DateOnly.FromDateTime(DateTime.UtcNow.Add(India));
    private static void LogChange(ClinicDb db, ClaimsPrincipal user, Guid id, string action) =>
        db.Add(new RegistryAudit { ClinicId=db.CurrentClinicId!.Value, RecordId=id, Actor=user.FindFirstValue("sub")!, Action=action });

    private static void MapDirectories(this RouteGroupBuilder api)
    {
        api.MapPut("/settings/branding",async(Branding i,ClinicDb db,ClaimsPrincipal actor)=>{
            if(i.Address?.Length>500||i.ContactMobile?.Length>32||i.ContactEmail?.Length>254||i.RegistrationNumber?.Length>100||i.Logo?.Length>350000)return Results.BadRequest();
            if(!string.IsNullOrEmpty(i.Logo)&&!i.Logo.StartsWith("data:image/png;base64,iVBORw0KGgo"))return Results.BadRequest();
            var c=await db.Clinics.SingleAsync(c=>c.Id==db.CurrentClinicId);c.Address=i.Address;c.ContactMobile=i.ContactMobile;c.ContactEmail=i.ContactEmail;c.Logo=i.Logo;
            if(!string.IsNullOrEmpty(i.DoctorId)){var doctor=await db.Users.SingleOrDefaultAsync(u=>u.ClinicId==c.Id&&u.Id==i.DoctorId&&u.ClinicRole=="Doctor");if(doctor==null)return Results.BadRequest();doctor.RegistrationNumber=i.RegistrationNumber;}
            LogChange(db,actor,c.Id,"Document settings updated");await db.SaveChangesAsync();return Results.NoContent();
        }).RequireAuthorization("Admin");
        var group=api.MapGroup("/directory");
        group.AddEndpointFilter(async (ctx,next)=>{
            try{return await next(ctx);}
            catch(DbUpdateConcurrencyException){return Results.Conflict(new {error="The record changed. Refresh before editing."});}
        });
        group.MapGet("/patients",PatientDirectory).RequireAuthorization("Registry");
        group.MapPut("/patients/{id:guid}",UpdatePatient).RequireAuthorization("Registry");
        group.MapPost("/patients/{id:guid}/archive",ArchivePatient).RequireAuthorization("Admin");
        group.MapGet("/appointments",AppointmentDirectory).RequireAuthorization("Registry");
        group.MapGet("/invoices",InvoiceDirectory).RequireAuthorization("Admin");
        group.MapPut("/invoices/{id:guid}",async (Guid id,InvoiceChange input, ClinicDb db,ClaimsPrincipal user)=>await ChangeInvoice(id,input,false,db,user)).RequireAuthorization("Admin");
        group.MapPost("/invoices/{id:guid}/cancel",async (Guid id,InvoiceChange input, ClinicDb db,ClaimsPrincipal user)=>await ChangeInvoice(id,input,true,db,user)).RequireAuthorization("Admin");
        group.MapGet("/invoices/{id:guid}",async(Guid id,ClinicDb db)=>await (from b in db.Bills join p in db.Patients on b.PatientId equals p.Id where b.Id==id select new {b.Id,b.PatientId,patient=p.FirstName+" "+p.LastName,number=p.Number,p.DateOfBirth,p.Gender,b.CreatedAt,b.Total,b.Paid,b.Cancelled,b.Integrated,b.Discount,b.TaxRate,b.TaxAmount,b.Version,items=b.Items.Select(i=>new {i.Description,i.Amount}).ToArray()}).SingleOrDefaultAsync() is {} row ? Results.Ok(row):Results.NotFound()).RequireAuthorization("Admin");
        group.MapGet("/invoices/{id:guid}/clinicians",async(Guid id,ClinicDb db)=> await (from v in db.Consultations join u in db.Users on v.DoctorId equals u.Id where v.BilledInvoiceId==id && u.ClinicId==db.CurrentClinicId select new{u.DisplayName,u.RegistrationNumber}).Distinct().ToListAsync()).RequireAuthorization("Admin");
        group.MapGet("/invoices/{id:guid}/history",async(Guid id,ClinicDb db)=>await db.Payments.Where(p=>p.BillId==id)
            .OrderByDescending(p=>p.ReceivedAt).Select(p=>new {p.Id,p.Amount,p.Method,p.Reference,p.ReceivedAt}).ToListAsync()).RequireAuthorization("Admin");
        group.MapGet("/patients/{id:guid}/payments",async(Guid id,ClinicDb db)=>await (from p in db.Payments join b in db.Bills on p.BillId equals b.Id where b.PatientId==id orderby p.ReceivedAt descending select new{p.Id,p.BillId,p.ReceivedAt,p.Amount,p.Method,p.Reference}).ToListAsync()).RequireAuthorization("Admin");
        group.MapGet("/users",async (ClinicDb db)=>await db.Users.Where(u=>u.ClinicId==db.CurrentClinicId)
            .OrderBy(u=>u.DisplayName).Select(u=>new {u.Id,u.DisplayName,u.Email,u.ClinicRole,u.PhoneNumber}).ToListAsync()).RequireAuthorization("Admin");
    }

    private static async Task<IResult> PageResult<T>(IQueryable<T> query,DirectoryFilter f,object stats) {
        var size=f.Size is 10 or 25 or 50 or 100 ? f.Size.Value : 10;
        var count=await query.CountAsync();
        var page=Math.Clamp(f.Page??1,1,Math.Max(1,(int)Math.Ceiling((double)count/size)));
        var rows=await query.Skip((page-1)*size).Take(size).ToListAsync();
        return Results.Ok(new {rows,count,page,stats});
    }
    private static async Task<IResult> PatientDirectory([AsParameters]DirectoryFilter f,ClinicDb db) {
        var today=DateOnly.FromDateTime(DateTime.UtcNow.Add(India));
        var start=Midnight(today); var month=Midnight(new DateOnly(today.Year,today.Month,1));
        var all=db.Patients.AsNoTracking();
        var stats=new {total=await all.CountAsync(p=>!p.Archived),month=await all.CountAsync(p=>!p.Archived && p.CreatedAt>=month),today=await all.CountAsync(p=>!p.Archived && p.CreatedAt>=start)};
        var q=all.Where(p=>p.Archived==(f.Status=="Archived"));
        if(f.From.HasValue){var from=Midnight(f.From.Value);q=q.Where(p=>p.CreatedAt>=from);}
        if(f.To.HasValue){var to=Midnight(f.To.Value).AddDays(1);q=q.Where(p=>p.CreatedAt<to);}
        if(!string.IsNullOrWhiteSpace(f.Search)) {var term=f.Search.Trim();q=q.Where(p=>p.Number.Contains(term)||(p.FirstName+" "+p.LastName).Contains(term)||p.Mobile.Contains(term));}
        var ordered=f.Sort switch {"name-desc"=>q.OrderByDescending(p=>p.LastName).ThenByDescending(p=>p.FirstName),"recent"=>q.OrderByDescending(p=>p.CreatedAt),_=>q.OrderBy(p=>p.LastName).ThenBy(p=>p.FirstName)};
        return await PageResult(ordered.ThenBy(p=>p.Id).Select(p=>new {p.Id,p.Number,p.FirstName,p.LastName,p.DateOfBirth,p.Gender,p.Mobile,p.Email,p.Address,p.BloodGroup,p.Archived,p.Version,
            lastVisit=db.Consultations.Where(v=>v.PatientId==p.Id && v.Completed).Max(v=>(DateOnly?)v.Date)}),f,stats);
    }
    private static async Task<IResult> UpdatePatient(Guid id,EditPatient input,ClinicDb db,ClaimsPrincipal user) {
        if(input.Patient==null||InvalidPatient(input.Patient))return Bad("Enter valid patient details.");
        var p=await db.Patients.SingleOrDefaultAsync(x=>x.Id==id); if(p==null)return Results.NotFound();
        if(p.Archived||input.Version==null||!p.Version.SequenceEqual(input.Version))return Results.Conflict();
        var i=input.Patient;
        if(await db.Patients.AnyAsync(x=>x.Id!=id && x.FirstName==i.FirstName.Trim() && x.LastName==i.LastName.Trim() && x.Mobile==i.Mobile.Trim() && x.DateOfBirth==i.DateOfBirth))return Bad("A matching patient already exists.");
        p.FirstName=i.FirstName.Trim();p.LastName=i.LastName.Trim();p.DateOfBirth=i.DateOfBirth;p.Mobile=i.Mobile.Trim();p.Gender=i.Gender.Trim();p.Address=i.Address;p.Email=i.Email;p.BloodGroup=i.BloodGroup;
        LogChange(db,user,id,"Patient updated");await db.SaveChangesAsync();return Results.NoContent();
    }
    private static async Task<IResult> ArchivePatient(Guid id,Revision input,ClinicDb db,ClaimsPrincipal user) {
        var p=await db.Patients.SingleOrDefaultAsync(x=>x.Id==id);if(p==null)return Results.NotFound();
        if(input.Version==null||!p.Version.SequenceEqual(input.Version))return Results.Conflict();
        p.Archived=true;LogChange(db,user,id,"Patient archived");await db.SaveChangesAsync();return Results.NoContent();
    }
    private static async Task<IResult> AppointmentDirectory([AsParameters]DirectoryFilter f,ClinicDb db) {
        var start=Midnight(DateOnly.FromDateTime(DateTime.UtcNow.Add(India))); var end=start.AddDays(1);
        var all=db.Appointments.AsNoTracking();if(f.PatientId.HasValue)all=all.Where(a=>a.PatientId==f.PatientId);var counts=await all.GroupBy(x=>x.Status).Select(g=>new {key=g.Key,count=g.Count()}).ToDictionaryAsync(x=>x.key,x=>x.count);
        counts["Today"]=await all.CountAsync(x=>x.StartsAt>=start && x.StartsAt<end);
        if(f.From.HasValue){var from=Midnight(f.From.Value);all=all.Where(a=>a.StartsAt>=from);}
        if(f.To.HasValue){var to=Midnight(f.To.Value).AddDays(1);all=all.Where(a=>a.StartsAt<to);}
        if(!string.IsNullOrEmpty(f.Doctor))all=all.Where(a=>a.DoctorId==f.Doctor);
        if(!string.IsNullOrEmpty(f.Status))all=all.Where(a=>a.Status==f.Status);
        if(!string.IsNullOrWhiteSpace(f.Search)){var t=f.Search.Trim();all=all.Where(a=>db.Patients.Any(p=>p.Id==a.PatientId && ((p.FirstName+" "+p.LastName).Contains(t)||p.Number.Contains(t)||p.Mobile.Contains(t)))||a.Id.ToString().Contains(t));}
        return await PageResult(AppointmentRows(db,all),f,counts);
    }
    private static async Task<IResult> InvoiceDirectory([AsParameters]DirectoryFilter f,ClinicDb db) {
        var all=db.Bills.AsNoTracking();if(f.PatientId.HasValue)all=all.Where(b=>b.PatientId==f.PatientId);var active=all.Where(b=>!b.Cancelled);
        var total=await active.SumAsync(b=>b.Total);var paid=await active.SumAsync(b=>b.Paid);
        var stats=new {total,paid,pending=total-paid,invoices=await all.CountAsync()};
        if(f.From.HasValue){var from=Midnight(f.From.Value);all=all.Where(a=>a.CreatedAt>=from);}
        if(f.To.HasValue){var to=Midnight(f.To.Value).AddDays(1);all=all.Where(a=>a.CreatedAt<to);}
        all=f.Status switch {"Cancelled"=>all.Where(b=>b.Cancelled),"Paid"=>all.Where(b=>!b.Cancelled && b.Total==b.Paid),"Partial"=>all.Where(b=>!b.Cancelled && b.Paid>0 && b.Paid<b.Total),"Unpaid"=>all.Where(b=>!b.Cancelled && b.Paid==0),"Pending"=>all.Where(b=>!b.Cancelled && b.Paid<b.Total),_=>all};
        var q=from b in all join p in db.Patients on b.PatientId equals p.Id select new {b,p};
        if(!string.IsNullOrWhiteSpace(f.Search)){var t=f.Search.Trim();var number=t.Replace("INV-","",StringComparison.OrdinalIgnoreCase).Replace("-","");q=q.Where(x=>(x.p.FirstName+" "+x.p.LastName).Contains(t)||x.p.Number.Contains(t)||x.p.Mobile.Contains(t)||x.b.Id.ToString().Replace("-","").Contains(number));}
        return await PageResult(q.OrderByDescending(x=>x.b.CreatedAt).ThenBy(x=>x.b.Id).Select(x=>new {x.b.Id,x.b.PatientId,patient=x.p.FirstName+" "+x.p.LastName,number=x.p.Number,x.p.DateOfBirth,x.p.Gender,x.b.CreatedAt,x.b.Total,x.b.Paid,x.b.Cancelled,x.b.Integrated,x.b.Discount,x.b.TaxRate,x.b.TaxAmount,x.b.Version,
            items=x.b.Items.Select(i=>new {i.Description,i.Amount}).ToList()}),f,stats);
    }
    private static async Task<IResult> ChangeInvoice(Guid id,InvoiceChange input,bool cancel,ClinicDb db,ClaimsPrincipal user) {
        var bill=await db.Bills.Include(b=>b.Items).SingleOrDefaultAsync(b=>b.Id==id);if(bill==null)return Results.NotFound();
        if(input.Version==null||!bill.Version.SequenceEqual(input.Version))return Results.Conflict();
        if(bill.Integrated||bill.Cancelled||bill.Paid!=0||await db.Payments.AnyAsync(p=>p.BillId==id)||await db.Set<UpiOrder>().AnyAsync(o=>o.BillId==id && o.Status!="Failed" && o.Status!="Rejected"))
            return Bad("This invoice is closed or has payment activity. Reconcile payments before changing it.");
        if(cancel)bill.Cancelled=true;
        else{
            if(input.Items is not {Length:>0 and <=50} || input.Items.Any(i=>i==null||!Text(i.Description,160)||i.Amount<=0||i.Amount>10000000||decimal.Round(i.Amount,2)!=i.Amount))return Bad("Enter valid charges.");
            db.RemoveRange(bill.Items);bill.Items=input.Items.Select(i=>new BillItem {BillId=id,Description=i.Description.Trim(),Amount=i.Amount}).ToList();
            db.AddRange(bill.Items);bill.Total=bill.Items.Sum(i=>i.Amount);db.Entry(bill).Property(b=>b.Total).IsModified=true;
        }
        LogChange(db,user,id,cancel?"Invoice cancelled":"Invoice edited");await db.SaveChangesAsync();return Results.NoContent();
    }
}

