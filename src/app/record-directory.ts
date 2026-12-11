import {PatientCare} from './patient-care';
import {downloadClinicalPdf} from './clinical-pdf';
import { Component, OnDestroy, OnInit, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom, Subscription } from 'rxjs';
import { ClinicApi, Patient, Session } from './clinic-api';
import { ClinicCalendar } from './clinic-calendar';
import { ClinicIcon, DisplayPreferences } from './clinic-ui';
import { CrudModal } from './crud-modal';
import { ConfirmAction } from './clinic-confirm';
import { UpiPanel } from './upi';

type Section='Patients'|'Appointments'|'Billing';
type Action='New'|'View'|'Edit'|'Archive'|'Book appointment'|'Medical history'|'Reschedule'|'Start consultation'|'Cancel appointment'|'Record payment'|'Pay via UPI'|'Payment history'|'Print invoice'|'Download invoice'|'Cancel invoice';
interface Line {description:string;amount:number}
interface Row extends Patient {
  archived:boolean;version:string;lastVisit:string|null;patientId:string;patient:string;doctorId:string;doctorName:string;startsAt:string;status:string;specialty:string;type:string;
  createdAt:string;total:number;paid:number;cancelled:boolean;integrated:boolean;discount:number;taxAmount:number;taxRate:number;items:Line[];
}
interface Result {rows:Row[];count:number;page:number;stats:Record<string,number>}
@Component({selector:'clinic-record-directory',imports:[PatientCare,RecordDirectory,FormsModule,ClinicCalendar,ClinicIcon,CrudModal,UpiPanel],templateUrl:'./record-directory.html'})
export class RecordDirectory implements OnInit,OnDestroy {
  readonly section=input.required<Section>();readonly session=input.required<Session>();readonly prefill=input<Patient|null>(null);readonly historyContext=input(false);
  readonly move=output<{page:string;patient:Patient}>();readonly notice=output<string>();
  protected api=inject(ClinicApi);protected ui=inject(DisplayPreferences);private confirm=inject(ConfirmAction);
  readonly rows=signal<Row[]>([]);readonly stats=signal<Partial<Record<string,number>>>({});readonly count=signal(0);readonly page=signal(1);
  readonly active=signal<Action|null>(null);readonly selected=signal<Row|null>(null);readonly menuRow=signal<Row|null>(null);menuX=0;menuY=0;
  readonly upiStatus=signal<'loading'|'enabled'|'disabled'|'error'>('loading');
  showActions(event:MouseEvent,r:Row){const box=(event.currentTarget as HTMLElement).getBoundingClientRect();this.menuX=Math.max(8,Math.min(window.innerWidth-190,box.right-180));this.menuY=Math.max(8,Math.min(window.innerHeight-this.actions(r).length*37-18,box.bottom+4));this.menuRow.set(r);}
  refreshSelected(id:string){this.reload();this.api.get<Row>('/directory/invoices/'+id).subscribe({next:r=>{if(this.selected()?.id===id)this.selected.set(r);}});}
  readonly busy=signal(false);readonly loading=signal(true);
  readonly error=signal('');readonly modalError=signal('');readonly patients=signal<Patient[]>([]);readonly doctors=signal<{id:string;displayName:string}[]>([]);
  readonly ledger=signal<{id:string;receivedAt:string;method:string;reference?:string;amount:number}[]>([]);readonly lines=signal<Line[]>([]);
  readonly states=['Scheduled','Confirmed','Waiting','In Progress','Completed','Cancelled','No Show'];
  term='';status='';sort='recent';from='';to='';doctor='';size=10;filters=false;pick='';patientId='';
  private list?:Subscription;private lookup?:Subscription;private timer?:ReturnType<typeof setTimeout>;
  ngOnInit(){const patient=this.prefill();if(patient && (this.section()!=='Appointments'||this.historyContext()))this.term=patient.number;this.reload();if(patient&&this.section()==='Patients')this.api.get<Result>(this.path,{search:patient.number}).subscribe(data=>{const match=data.rows.find(row=>row.id===patient.id);if(match)this.open('View',match);});if(this.section()==='Billing')this.api.get<{enabled:boolean}>('/upi/settings').subscribe({next:m=>this.upiStatus.set(m.enabled?'enabled':'disabled'),error:()=>this.upiStatus.set('error')});if(this.section()==='Appointments')this.api.get<{id:string;displayName:string}[]>('/doctors').subscribe(d=>this.doctors.set(d));if(this.prefill()&&this.section()==='Appointments'&&!this.historyContext())this.open('New');}
  ngOnDestroy(){this.list?.unsubscribe();this.lookup?.unsubscribe();clearTimeout(this.timer);}
  get path(){return '/directory/'+({Patients:'patients',Appointments:'appointments',Billing:'invoices'}[this.section()]);}
  get heading(){return this.section()==='Billing'?'Invoice Management':this.section();}
  get addLabel(){return {Patients:'New Registration',Appointments:'New Appointment',Billing:'Create Invoice'}[this.section()];}
  get tableTitle(){return {Patients:'Patient Directory',Appointments:'Appointment Directory',Billing:'Invoice Directory'}[this.section()];}
  get pages(){return Math.max(1,Math.ceil(this.count()/this.size));}
  get pageButtons(){const start=Math.max(1,Math.min(this.page()-1,this.pages-2));return Array.from({length:Math.min(3,this.pages)},(_,i)=>start+i);}
  get cards():string[][]{return this.section()==='Patients'?[['total','Total Patients','Patients'],['month','New This Month','user-round-plus'],['today',"Today's Patients",'calendar-check']]:this.section()==='Appointments'?[['Today',"Today's Appointments",'Appointments'],...this.states.filter(s=>!['Confirmed','No Show'].includes(s)).map(s=>[s,s,'clock'])]:[['total','Total Billing','Billing'],['paid','Received Payments','circle-check'],['pending','Pending Dues','clock'],['invoices','Total Invoices','clipboard-list']];}
  get editForm(){return ['New','Edit','Reschedule','Record payment'].includes(this.active()??'');}
  get modalTitle(){const a=this.active();if(a==='New')return this.addLabel;if(a==='Edit'||a==='View')return a+' '+({Patients:'Patient',Appointments:'Appointment',Billing:'Invoice'}[this.section()]);return a??'';}
  get saveLabel(){return this.active()==='New'?({Patients:'Register Patient',Appointments:'Book appointment',Billing:'Create Invoice'}[this.section()]):this.active()==='Edit'?'Update '+({Patients:'Patient',Appointments:'Appointment',Billing:'Invoice'}[this.section()]):this.active()==='Reschedule'?'Save appointment':'Record payment';}
  get clinical(){return this.session().modules.some(m=>m.name==='Visits');}
  invoice(r:Row){return 'INV-'+r.id.replaceAll('-','').toUpperCase();}
  money(n:number){return this.ui.amount(n);}
  date(iso:string,time=false){return iso?new Intl.DateTimeFormat(this.ui.locale(),{timeZone:'Asia/Kolkata',...(time?{timeStyle:'short' as const}:{dateStyle:'medium' as const})}).format(new Date(iso)):'—';}
  localDate(iso:string){return iso?new Date(new Date(iso).getTime()+19800000).toISOString().slice(0,16):'';}
  billStatus(r:Row){return r.cancelled?'Cancelled':r.paid===r.total?'Paid':r.paid>0?'Partial':'Unpaid';}
  filterSoon(){clearTimeout(this.timer);this.timer=setTimeout(()=>this.reload(1),200);}
  reload(page=this.page()){this.list?.unsubscribe();this.menuRow.set(null);this.error.set('');
    if(this.from&&this.to&&this.from>this.to){this.error.set('Choose an end date on or after the start date.');this.loading.set(false);return;}
    this.loading.set(true);this.list=this.api.get<Result>(this.path,{...(this.historyContext()&&this.prefill()?{patientId:this.prefill()!.id}:{}),search:this.term,status:this.status,sort:this.sort,doctor:this.doctor,...(this.from?{from:this.from}:{}),...(this.to?{to:this.to}:{}),page,size:this.size}).subscribe({
    next:d=>{this.rows.set(d.rows);this.count.set(d.count);this.page.set(d.page);this.stats.set(d.stats);this.loading.set(false);},
    error:()=>{this.loading.set(false);this.error.set('Could not load records. Please refresh the directory.');}});}
  findPatients(){this.lookup?.unsubscribe();this.lookup=this.api.search(this.pick).subscribe({next:d=>this.patients.set(d.patients),error:()=>this.modalError.set('Patient search failed.')});}
  actions(r:Row):Action[]{
    if(this.section()==='Patients')return ['View',...(!r.archived?['Edit','Book appointment'] as Action[]:[]),...(this.clinical?['Medical history'] as Action[]:[]),...(!r.archived&&this.session().clinicRole==='Clinic Admin'?['Archive'] as Action[]:[])];
    if(this.section()==='Appointments')return ['View',...(!['Completed','Cancelled','No Show'].includes(r.status)?['Edit','Reschedule',...(this.clinical?['Start consultation']:[]),'Cancel appointment'] as Action[]:[])];
    return ['View',...(!r.integrated&&!r.cancelled&&r.paid===0?['Edit'] as Action[]:[]),...(!r.cancelled&&r.paid<r.total?['Record payment','Pay via UPI'] as Action[]:[]),'Payment history','Print invoice','Download invoice',...(!r.integrated&&!r.cancelled&&r.paid===0?['Cancel invoice'] as Action[]:[])];
  }
  readonly profileTab=signal('Overview');
  readonly profilePayments=signal<{id:string;billId:string;receivedAt:string;method:string;amount:number;reference?:string}[]>([]);
  get profileTabs(){const mods=this.session().modules.map(m=>m.name);return ['Overview',...['Appointments','Visits','Prescriptions','Patient Reports','Billing'].filter(m=>mods.includes(m)),...(mods.includes('Billing')?['Payment History']:[])];}
  profileLabel(t:string){return t==='Visits'?'Consultation History':t==='Billing'?'Invoices':t;}
  changeTab(t:string,r:Row){this.profileTab.set(t);if(t==='Payment History'){this.profilePayments.set([]);this.api.get<ReturnType<typeof this.profilePayments>>('/directory/patients/'+r.id+'/payments').subscribe({next:v=>this.profilePayments.set(v),error:()=>this.modalError.set('Could not load payment history.')});}}
  async profileReceipt(p:ReturnType<typeof this.profilePayments>[number]){const bill=await firstValueFrom(this.api.get<Row>('/directory/invoices/'+p.billId));await this.receipt(bill,p,'download');}
  private paymentRequest=crypto.randomUUID();
  async open(action:Action,row?:Row){
    this.menuRow.set(null);this.modalError.set('');if(this.busy())return;this.profileTab.set('Overview');
    if(row&&(action==='Book appointment'||action==='Medical history')){this.move.emit({page:action==='Book appointment'?'Appointments':'Visits',patient:row});return;}
    if(row&&(action==='Download invoice'||action==='Print invoice')){await this.download(row,action==='Print invoice'?'print':'download');return;}
    if(row&&['Archive','Cancel invoice','Cancel appointment','Start consultation'].includes(action)){
      if(!await this.confirm.ask(action+' for this record?'))return;
      await this.mutate(async()=>{
        if(action==='Archive')await firstValueFrom(this.api.post(this.path+'/'+row.id+'/archive',{version:row.version}));
        else if(action==='Cancel invoice')await firstValueFrom(this.api.post(this.path+'/'+row.id+'/cancel',{version:row.version}));
        else {const patient=action==='Start consultation'?await firstValueFrom(this.api.get<Patient>('/patients/'+row.patientId)):null;
          await firstValueFrom(this.api.put('/appointments/'+row.id,{status:patient?'In Progress':'Cancelled',version:row.version}));
          if(patient)this.move.emit({page:'Visits',patient});}
      },action==='Archive'?'Patient archived.':action==='Start consultation'?'Consultation started.':'Record cancelled.');return;
    }
    if(action==='Record payment')this.paymentRequest=crypto.randomUUID();
    this.selected.set(row??null);this.active.set(action);this.lines.set(row?.items?.map(i=>({...i}))??[{description:'',amount:0}]);
    if(action==='New'&&this.section()!=='Patients'){this.pick='';this.patientId=this.prefill()?.id??'';this.findPatients();}
    if(action==='Payment history'&&row){this.ledger.set([]);try{const data=await firstValueFrom(this.api.get<ReturnType<typeof this.ledger>>('/directory/invoices/'+row.id+'/history'));if(this.selected()?.id===row.id)this.ledger.set(data);}catch{this.modalError.set('Could not load payment history.');}}

  }
  close(){this.active.set(null);this.selected.set(null);this.modalError.set('');}
  async mutate(fn:()=>Promise<void>,message:string){if(this.busy())return;this.busy.set(true);
    try{await fn();this.close();this.reload();this.notice.emit(message);}catch(e){const err=e as {status?:number;error?:{error?:string}};const msg=err.error?.error??(err.status===409?'Record changed. Close and refresh before continuing.':'Could not save. Check the fields and try again.');(this.active()?this.modalError:this.error).set(msg);}
    finally{this.busy.set(false);}}
  addLine(){this.lines.update(l=>[...l,{description:'',amount:0}]);}
  removeLine(i:number){this.lines.update(l=>l.filter((_,n)=>n!==i));}
  async save(form:HTMLFormElement){if(!form.reportValidity())return;
    const v=Object.fromEntries(new FormData(form)) as Record<string,string>, r=this.selected(), mode=this.active();
    await this.mutate(async()=>{
      if(this.section()==='Patients'){
        await firstValueFrom(r?this.api.put(this.path+'/'+r.id,{patient:v,version:r.version}):this.api.post('/patients',v));}
      else if(this.section()==='Appointments'){
        const startsAt=v['startsAt']?v['startsAt']+':00+05:30':null;
        await firstValueFrom(r?this.api.put('/appointments/'+r.id,{...v,startsAt:startsAt&&this.localDate(r.startsAt)!==v['startsAt']?startsAt:null,status:v['status']??r.status,version:r.version}):this.api.post('/appointments',{...v,startsAt}));}
      else if(mode==='Record payment'&&r){await firstValueFrom(this.api.post('/billing/'+r.id+'/payments',{amount:Number(v['amount']),method:v['method'],requestId:this.paymentRequest,reference:v['reference']}));}
      else{const items=this.lines().filter(i=>i.description||i.amount).map(i=>({description:i.description,amount:Number(i.amount)}));await firstValueFrom(r?this.api.put(this.path+'/'+r.id,{items,version:r.version}):this.api.post('/billing/'+v['patientId'],{items,includeClinical:v['includeClinical']==='on',discount:Number(v['discount']||0),taxRate:Number(v['taxRate']||0)}));}
    },mode==='New'?this.addLabel+' saved.':mode==='Record payment'?'Payment recorded.':'Record updated.');}
  receipt(r:Row,p:{id:string;receivedAt:string;method:string;reference?:string;amount:number},mode:'view'|'print'|'download'){
    return downloadClinicalPdf(this.session().name,'Payment receipt',[this.invoice(r),r.patient+' · '+r.number,
      'Receipt reference: '+p.id,'Payment date: '+this.date(p.receivedAt)+' '+this.date(p.receivedAt,true),
      'Payment method: '+p.method,'Transaction reference: '+(p.reference||p.id),'Amount received: '+this.money(p.amount),'Invoice total: '+this.money(r.total),
      'Current outstanding: '+this.money(r.total-r.paid),'Authorized signature __________________'],'Receipt-'+p.id,mode);
  }
  private async download(r:Row,mode:'download'|'print'='download'){
    try{
      const [people,ledger]=await Promise.all([firstValueFrom(this.api.get<{displayName:string;registrationNumber?:string}[]>('/directory/invoices/'+r.id+'/clinicians')),firstValueFrom(this.api.get<ReturnType<typeof this.ledger>>('/directory/invoices/'+r.id+'/history'))]);
      const issued=new Date(r.createdAt),birth=new Date(r.dateOfBirth);
      const age=issued.getUTCFullYear()-birth.getUTCFullYear()-(issued.toISOString().slice(5,10)<birth.toISOString().slice(5,10)?1:0);
      const clinic=this.session();const amounts=(n:number)=>'INR '+n.toFixed(2);
      await downloadClinicalPdf(clinic.name,'Final invoice',[...[clinic.address,clinic.contactMobile,clinic.contactEmail].filter((v):v is string=>!!v),
       'Invoice: '+this.invoice(r),'Issued: '+this.date(r.createdAt),r.patient+' | '+r.number+' | '+age+' years | '+r.gender,
       ...people.map(p=>'Doctor: '+p.displayName+(p.registrationNumber?' | Reg. '+p.registrationNumber:'')),'ITEMIZED CHARGES',
       ...r.items.map(i=>i.description+'     '+amounts(i.amount)),'Subtotal: '+amounts(r.total+r.discount-r.taxAmount),'Discount: '+amounts(r.discount),
       'Tax ('+r.taxRate+'%): '+amounts(r.taxAmount),'Grand total: '+amounts(r.total),'Paid: '+amounts(r.paid),'Outstanding: '+amounts(r.cancelled?0:r.total-r.paid),'Status: '+this.billStatus(r),
       ...ledger.map(p=>this.date(p.receivedAt)+' | '+p.method+' | '+(p.reference||p.id)+' | '+amounts(p.amount)),'Authorized signature __________________'],this.invoice(r),mode,clinic.logo);
    }catch{this.error.set('Could not generate invoice. Refresh and try again.');}
  }
  exportPage(){const csv=[['Patient ID','Patient name','Gender','Mobile','Blood group'],...this.rows().map(r=>[r.number,r.firstName+' '+r.lastName,r.gender,r.mobile,r.bloodGroup??''])];
    const quote=(v:string)=>'"'+(/^[\s]*[=+@-]/.test(v)?"'":'')+v.replaceAll('"','""')+'"';const url=URL.createObjectURL(new Blob(['\uFEFF'+csv.map(row=>row.map(quote).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
    const a=document.createElement('a');a.href=url;a.download='patient-directory-page-'+this.page()+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
}

