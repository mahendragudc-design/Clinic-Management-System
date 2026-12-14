import {Component,input,inject,signal,effect} from '@angular/core';
import {firstValueFrom} from 'rxjs';
import {CrudModal} from './crud-modal';
import {ClinicApi} from './clinic-api';
import {ClinicCalendar} from './clinic-calendar';
interface Report {id:string;name:string;testType:string;date:string;findings:string;remarks:string;charge:number;mediaType:string;}
@Component({selector:'clinic-report-directory',imports:[CrudModal,ClinicCalendar],template:`
<section class="card crud-list report-list"><header><div><h2>Patient Reports</h2><small>{{filtered.length}} report records</small></div><button class="solid" type="button" (click)="adding.set(true)">+ Add report</button></header>
<p role="status" class="status-message">{{message()}}</p>
<div class="crud-toolbar"><label class="crud-search"><input type="search" aria-label="Search patient reports" placeholder="Search name, test, date, findings or remarks…" [value]="search()" (input)="search.set($any($event.target).value);page.set(1)"></label><button class="outline" type="button" [attr.aria-expanded]="filters()" (click)="filters.set(!filters())">Advanced filters</button></div>
@if(filters()){<div class="crud-filters"><label>Report type<input type="search" placeholder="Filter by test type" [value]="testType()" (input)="testType.set($any($event.target).value);page.set(1)"></label><label>Date from<input type="date" [value]="from()" (change)="from.set($any($event.target).value);page.set(1)"></label><label>Date to<input type="date" [value]="to()" (change)="to.set($any($event.target).value);page.set(1)"></label><button class="link" type="button" (click)="search.set('');testType.set('');from.set('');to.set('');page.set(1)">Clear all</button></div>}
<div class="crud-scroll"><table><thead><tr><th>Date</th><th>Report</th><th>Test</th><th>Findings</th><th>Doctor remarks</th><th>Charge</th><th>Actions</th></tr></thead>
<tbody>@for(r of filtered.slice((page()-1)*size(),page()*size());track r.id){<tr><td>{{r.date}}</td><td>{{r.name}}</td><td>{{r.testType}}</td><td>{{r.findings||'—'}}</td><td>{{r.remarks||'—'}}</td><td>₹{{r.charge}}</td><td><div class="prescription-actions"><button class="outline" type="button" (click)="file(r,false)">View / Print</button><button class="outline" type="button" (click)="file(r,true)">Download</button></div></td></tr>}@empty{<tr><td colspan="7" class="empty-note">{{busy()?'Loading reports…':'No reports match these filters.'}}</td></tr>}</tbody></table></div>
<footer class="crud-pager"><span>Showing {{filtered.length?(page()-1)*size()+1:0}}–{{showingEnd}} of {{filtered.length}} reports</span><label>Rows<select aria-label="Rows per page" [value]="size()" (change)="size.set(+$any($event.target).value);page.set(1)"><option value="10">10</option><option value="25">25</option><option value="50">50</option></select></label><button class="outline" [disabled]="page()<=1" (click)="page.set(page()-1)">Previous</button><span>Page {{page()}} of {{pages}}</span><button class="outline" [disabled]="page()>=pages" (click)="page.set(page()+1)">Next</button></footer></section>
@if(adding()){<clinic-crud-modal title="Add patient report" formId="patient-report" [busy]="busy()" (closed)="adding.set(false)">
<form #f id="patient-report" class="crud-form" (submit)="$event.preventDefault();save(f)">
<label>Report name<input name="name" required maxlength="150"></label><label>Test type<input name="testType" required maxlength="120"></label>
<label>Date<input type="date" name="date" required></label><label>Consultation<select name="visit"><option value="">Patient history only</option>@for(v of visits();track v.id){<option [value]="v.id">{{v.date}} · {{v.complaints}}</option>}</select></label>
<label>Findings<textarea name="findings" maxlength="3000"></textarea></label><label>Doctor remarks<textarea name="remarks" maxlength="3000"></textarea></label>
<label>Laboratory charge<input name="charge" type="number" min="0" step=".01" value="0"></label><label>Report file (up to 4 MB)<input name="file" type="file" accept="application/pdf,image/png,image/jpeg" required></label><p>{{message()}}</p></form></clinic-crud-modal>}
`})
export class ReportDirectory {
 patientId=input.required<string>();visits=input.required<{id?:string;date:string;complaints:string}[]>();api=inject(ClinicApi);
 rows=signal<Report[]>([]);page=signal(1);size=signal(10);search=signal('');testType=signal('');from=signal('');to=signal('');filters=signal(false);message=signal('');busy=signal(false);adding=signal(false);refresh=signal(0);
 get filtered(){const term=this.search().trim().toLocaleLowerCase(),type=this.testType().trim().toLocaleLowerCase();return this.rows().filter(r=>(!this.from()||r.date>=this.from())&&(!this.to()||r.date<=this.to())&&(!type||r.testType.toLocaleLowerCase().includes(type))&&(!term||[r.date,r.name,r.testType,r.findings,r.remarks,String(r.charge)].some(v=>String(v??'').toLocaleLowerCase().includes(term)))).sort((a,b)=>b.date.localeCompare(a.date));}
 get pages(){return Math.max(1,Math.ceil(this.filtered.length/this.size()));}
 get showingEnd(){return Math.min(this.page()*this.size(),this.filtered.length);}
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
