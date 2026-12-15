using System.Security.Claims;
using ClinicManagementSystem.Domain;
using ClinicManagementSystem.Infrastructure;
using Microsoft.EntityFrameworkCore;

static class PatientReports
{
    private record ReportInput(string Name,string TestType,string Findings,string Remarks,DateOnly Date,decimal Charge,Guid? ConsultationId,byte[] Content);
    internal static void MapPatientReports(this RouteGroupBuilder api)
    {
        var group=api.MapGroup("/patient-reports/{patientId:guid}").RequireAuthorization("Clinical");
        group.MapGet("",async(Guid patientId,ClinicDb db)=>await db.Set<PatientReport>().Where(r=>r.PatientId==patientId).OrderByDescending(r=>r.Date).ThenBy(r=>r.Id)
            .Select(r=>new{r.Id,r.Name,r.TestType,r.Date,r.Findings,r.Remarks,r.Charge,r.ConsultationId,r.MediaType}).ToListAsync());
        group.MapGet("/{id:guid}",async(Guid patientId,Guid id,ClinicDb db,HttpContext ctx)=>{
            var r=await db.Set<PatientReport>().SingleOrDefaultAsync(r=>r.Id==id && r.PatientId==patientId);
            ctx.Response.Headers["X-Content-Type-Options"]="nosniff";
            ctx.Response.Headers.ContentSecurityPolicy="sandbox";
            return r==null?Results.NotFound():Results.File(r.Content,r.MediaType,"report-"+r.Id+(r.MediaType=="application/pdf"?".pdf":r.MediaType=="image/png"?".png":".jpg"));
        });
        group.MapPost("",async(Guid patientId,ReportInput input,ClinicDb db,ClaimsPrincipal user)=>{
            if(input.Content is not {Length:>8 and <=4194304} || string.IsNullOrWhiteSpace(input.Name)||input.Name.Length>150 ||
                string.IsNullOrWhiteSpace(input.TestType)||input.TestType.Length>120||input.Findings is null||input.Findings.Length>3000||input.Remarks is null||input.Remarks.Length>3000||
                input.Charge is <0 or >10000000||decimal.Round(input.Charge,2)!=input.Charge||input.Date.Year<1900)return Results.BadRequest();
            var data=input.Content;
            string? type=data.AsSpan().StartsWith("%PDF-"u8)?"application/pdf":data.AsSpan().StartsWith(new byte[]{137,80,78,71,13,10,26,10})?"image/png":data[0]==255&&data[1]==216&&data[2]==255?"image/jpeg":null;
            if(type==null)return Results.BadRequest();
            if(!await db.Patients.AnyAsync(p=>p.Id==patientId&&!p.Archived))return Results.NotFound();
            if(input.ConsultationId is Guid visit&&!await db.Consultations.AnyAsync(c=>c.Id==visit&&c.PatientId==patientId))return Results.BadRequest();
            var r=new PatientReport{ClinicId=db.CurrentClinicId!.Value,PatientId=patientId,Name=input.Name.Trim(),Date=input.Date,TestType=input.TestType,Findings=input.Findings,Remarks=input.Remarks,ConsultationId=input.ConsultationId,Charge=input.Charge,MediaType=type,Content=data};
            db.Add(r);
            db.Add(new RegistryAudit{ClinicId=r.ClinicId,RecordId=r.Id,Actor=user.FindFirstValue("sub")!,Action="Report uploaded"});
            await db.SaveChangesAsync();
            return Results.Created($"/api/patient-reports/{patientId}/{r.Id}",new{r.Id});
        });
    }
}