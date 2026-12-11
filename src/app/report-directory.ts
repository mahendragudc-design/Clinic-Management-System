import {Component,input,inject,signal,effect} from '@angular/core';
import {firstValueFrom} from 'rxjs';
import {CrudModal} from './crud-modal';
import {ClinicApi} from './clinic-api';
interface Report {id:string;name:string;testType:string;date:string;findings:string;remarks:string;charge:number;mediaType:string;}
@Component({selector:'clinic-report-directory',imports:[CrudModal],template:`
<header class="crud-header"><h2>Patient reports</h2><button class="solid" (click)="adding.set(true)">+ Add report</button></header>
<p role="status">{{message()}}</p>
<input type="search" aria-label="Search reports" placeholder="Search reports" (input)="search.set($any($event.target).value);page.set(1)">
<div class="crud-scroll"><table><thead><tr><th>Date</th><th>Report</th><th>Test</th><th>Findings</th><th>Doctor remarks</th><th>Charge</th><th>Actions</th></tr></thead>
<tbody>@for(r of filtered.slice((page()-1)*10,page()*10);track r.id){<tr><td>{{r.date}}</td><td>{{r.name}}</td><td>{{r.testType}}</td><td>{{r.findings}}</td><td>{{r.remarks}}</td><td>{{r.charge}}</td><td><button (click)="file(r,false)">View / Print</button><button (click)="file(r,true)">Download</button></td></tr>}@empty{<tr><td colspan="7">No reports found.</td></tr>}</tbody></table></div>
<button [disabled]="page()<=1" (click)="page.set(page()-1)">Previous</button> {{page()}} <button [disabled]="page()*10>=filtered.length" (click)="page.set(page()+1)">Next</button>
@if(adding()){<clinic-crud-modal title="Add patient report" formId="patient-report" [busy]="busy()" (closed)="adding.set(false)">
<form #f id="patient-report" class="crud-form" (submit)="$event.preventDefault();save(f)">
<label>Report name<input name="name" required maxlength="150"></label><label>Test type<input name="testType" required maxlength="120"></label>
<label>Date<input type="date" name="date" required></label><label>Consultation<select name="visit"><option value="">Patient history only</option>@for(v of visits();track v.id){<option [value]="v.id">{{v.date}} · {{v.complaints}}</option>}</select></label>
<label>Findings<textarea name="findings" maxlength="3000"></textarea></label><label>Doctor remarks<textarea name="remarks" maxlength="3000"></textarea></label>
<label>Laboratory charge<input name="charge" type="number" min="0" step=".01" value="0"></label><label>Report file (up to 4 MB)<input name="file" type="file" accept="application/pdf,image/png,image/jpeg" required></label><p>{{message()}}</p></form></clinic-crud-modal>}
`})
export class ReportDirectory {
 patientId=input.required<string>();visits=input.required<{id?:string;date:string;complaints:string}[]>();api=inject(ClinicApi);
 rows=signal<Report[]>([]);page=signal(1);search=signal('');message=signal('');busy=signal(false);adding=signal(false);refresh=signal(0);
 get filtered(){return this.rows().filter(r=>(r.name+' '+r.testType).toLowerCase().includes(this.search().toLowerCase()));}
 constructor(){effect(cleanup=>{this.refresh();this.rows.set([]);const req=this.api.get<Report[]>('/patient-reports/'+this.patientId()).subscribe({next:r=>this.rows.set(r),error:()=>this.message.set('Could not load reports.')});cleanup(()=>req.unsubscribe());});}
 async save(f:HTMLFormElement){if(this.busy()||!f.reportValidity())return;const d=new FormData(f),file=d.get('file') as File;
 if(file.size>4194304){this.message.set('Choose a file up to 4 MB.');return;}this.busy.set(true);
 try{const reader=new FileReader();const content=await new Promise<string>((ok,no)=>{reader.onload=()=>ok(String(reader.result).split(',')[1]);reader.onerror=no;reader.readAsDataURL(file);});
 await firstValueFrom(this.api.post('/patient-reports/'+this.patientId(),{name:d.get('name'),testType:d.get('testType'),date:d.get('date'),findings:d.get('findings'),remarks:d.get('remarks'),charge:Number(d.get('charge')),consultationId:d.get('visit')||null,content}));
 this.adding.set(false);this.message.set('Report saved.');this.refresh.update(n=>n+1);}catch{this.message.set('Could not save the report. Check its format and fields.');}finally{this.busy.set(false);}}
 async file(r:Report,download:boolean){const w=download?null:window.open('about:blank','_blank');if(w)w.opener=null;
 try{const blob=await firstValueFrom(this.api.file('/patient-reports/'+this.patientId()+'/'+r.id)),url=URL.createObjectURL(blob);
 if(download){const a=document.createElement('a');a.href=url;a.download=r.name+(r.mediaType==='application/pdf'?'.pdf':r.mediaType==='image/png'?'.png':'.jpg');a.click();}else if(w){w.location.replace(url);}setTimeout(()=>URL.revokeObjectURL(url),120000);
 }catch{w?.close();this.message.set('Could not open report.');}}
}