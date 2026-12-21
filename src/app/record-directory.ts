import { ClinicLoader, ClinicToasts } from './clinic-feedback';
import { patientProfileText } from './patient-profile-language';
import {PatientCare} from './patient-care';
import { documentMoney, renderClinicalDocument, type DocumentMode, type ClinicalDocument, type DocumentField } from './clinical-pdf';
import { Component, OnDestroy, OnInit, effect, untracked, inject, input, output, signal } from '@angular/core';
import { FormControl, FormsModule, Validators } from '@angular/forms';
import { firstValueFrom, Subscription } from 'rxjs';
import { ClinicApi, Patient, Session } from './clinic-api';
import { ClinicCalendar } from './clinic-calendar';
import { AppDateTimePickerComponent } from './date-controls';
import { ClinicIcon, DisplayPreferences, SearchSelect, SearchSelectOption } from './clinic-ui';
import { CrudModal } from './crud-modal';
import { ConfirmAction } from './clinic-confirm';
import { UpiPanel } from './upi';

type Section='Patients'|'Appointments'|'Billing';
type Action='View Patient 360°'|'New'|'View'|'Edit'|'Archive'|'Book appointment'|'Medical history'|'Reschedule'|'Start consultation'|'Cancel appointment'|'Record payment'|'Pay via UPI'|'Payment history'|'Print invoice'|'Download invoice'|'Cancel invoice'|'WhatsApp message';
interface Line {description:string;amount:number}
interface Row extends Patient {
  archived:boolean;version:string;lastVisit:string|null;patientId:string;patient:string;doctorId:string;doctorName:string;startsAt:string;status:string;specialty:string;type:string;
  createdAt:string;total:number;paid:number;cancelled:boolean;integrated:boolean;discount:number;taxAmount:number;taxRate:number;items:Line[];
}
interface PatientProfile {
  createdAt: string;
  clinical?: {
    consultations: number; prescriptions: number; reports: number; treatments:number; conditions:string[]; alerts:{name:string;reaction?:string;severity:string;verified:boolean}[];
    height?: {value:number;date:string}; bmi?: {value:number;date:string};
    vitals: {label:string;value:string;date:string}[];
    latest?: {date:string;diagnosis:string;medicalHistory?:string;plan?:string;followUp?:string};
    latestPrescription?: {issuedAt:string;medicines:{medicine:string;strength:string;dosage:string;frequency:string;duration:string}[]};
    recentReports: {id:string;name:string;date:string}[];
  };
  billing?: {invoices:number;billed:number;paid:number;outstanding:number};
  upcoming?: {startsAt:string;type:string;specialty:string};
}
interface TreatmentRow {
  id:string;date:string;doctor?:string;notes?:string;followUp?:string;
  type?:string;diagnosis?:string;examination?:string;advice?:string;nextVisit?:string;
  procedures?:{procedure:string;tooth:number;plannedSessions:number}[];
  sessions?:{id:string;startsAt:string;status:string;notes:string}[];
}
interface Result {rows:Row[];count:number;page:number;stats:Record<string,number>}
@Component({selector:'clinic-record-directory',imports:[ClinicLoader,PatientCare,RecordDirectory,FormsModule,ClinicCalendar,AppDateTimePickerComponent,ClinicIcon,SearchSelect,CrudModal,UpiPanel],templateUrl:'./record-directory.html'})
export class RecordDirectory implements OnInit,OnDestroy {
  readonly section=input.required<Section>();readonly session=input.required<Session>();readonly prefill=input<Patient|null>(null);readonly historyContext=input(false);
  readonly openNew=input(0);
  readonly scanToken=input('');
  readonly profileDirectory=input(false);
  readonly digitalId=signal<{qr:string;url:string;expiresAt:string}|null>(null);
  readonly digitalIdBusy=signal(false);
  readonly profilePdfBusy=signal(false);
  private patientDocumentFields(row:Row):DocumentField[]{
    return [['Patient',row.firstName+' '+row.lastName],['Patient ID',row.number]];
  }
  private async exportProfileDocument(document:ClinicalDocument){
    if(this.profilePdfBusy())return;
    this.profilePdfBusy.set(true);
    try{await renderClinicalDocument(document);}
    catch{this.toasts.show('Could not prepare the PDF. Please try again.','error');}
    finally{this.profilePdfBusy.set(false);}
  }
  downloadDigitalId(row:Row){
    const card=this.digitalId();
    if(!card||this.profile()?.id!==row.id||row.archived)return;
    if(Date.parse(card.expiresAt)<=Date.now()){
      this.toasts.show('The digital ID expired. Generate a new card to download it.','warning');
      this.digitalId.set(null);
      return;
    }
    return this.exportProfileDocument({
      brand:this.session(),title:'Digital Patient ID',filename:'Patient-ID-'+row.number,
      fields:[...this.patientDocumentFields(row),['QR expires (IST)',this.date(card.expiresAt)+' '+this.date(card.expiresAt,true)]],
      qr:{png:'data:image/png;base64,'+card.qr,caption:'Scan and sign in with an authorized clinic account.'}
    });
  }
  downloadPatientProfile(row:Row){
    const data=this.profileData();
    if(!data||this.profile()?.id!==row.id)return;
    const fields:DocumentField[]=[...this.patientDocumentFields(row),['Date of birth',this.date(row.dateOfBirth)],
      ['Gender',row.gender],['Registered',this.date(data.createdAt)],['Last visit',this.date(row.lastVisit||'')],
      ['Status',row.archived?'Archived':'Active']];
    if(row.bloodGroup)fields.push(['Blood group',row.bloodGroup]);
    if(data.upcoming)fields.push(['Upcoming appointment (IST)',this.date(data.upcoming.startsAt)+' '+this.date(data.upcoming.startsAt,true)+' · '+data.upcoming.type]);
    const tables:NonNullable<ClinicalDocument['tables']>=[];
    const clinical=data.clinical;
    if(clinical){
      const vitals=clinical.vitals.map(v=>[v.label,v.value+' '+this.vitalUnit(v.label),this.date(v.date)]);
      if(clinical.height)vitals.push(['Height',this.formatVital(clinical.height.value)+' cm',this.date(clinical.height.date)]);
      if(clinical.bmi)vitals.push(['BMI',this.formatVital(clinical.bmi.value)+' kg/m²',this.date(clinical.bmi.date)]);
      tables.push({columns:['Clinical measurement','Value','Recorded'],widths:[65,58,50],rows:vitals});
      tables.push({columns:['Recorded allergy','Severity','Reaction','Verification'],widths:[45,30,63,35],
        rows:clinical.alerts.map(a=>[a.name,a.severity,a.reaction||'—',a.verified?'Verified':'Unverified'])});
      tables.push({columns:['Recent report','Date'],widths:[123,50],rows:clinical.recentReports.map(r=>[r.name,this.date(r.date)])});
      if(clinical.conditions.length)fields.push(['Chronic conditions',clinical.conditions.join(', ')]);
      if(clinical.latest){
        const visit=clinical.latest;
        fields.push(['Latest consultation',this.date(visit.date)+' · '+(visit.diagnosis||'—')]);
        if(visit.followUp)fields.push(['Follow-up',this.date(visit.followUp)]);
      }
    }
    const billing=data.billing;
    const totals:DocumentField[]|undefined=billing?[
      ['Total billed',documentMoney(billing.billed)],['Total paid',documentMoney(billing.paid)],['Outstanding',documentMoney(billing.outstanding)]
    ]:undefined;
    return this.exportProfileDocument({brand:this.session(),title:'Patient 360° summary',filename:'Patient-360-'+row.number,
      fields,tables,totals,footer:'Confidential · Patient profile summary'});
  }
  readonly treatments=signal<{rows:TreatmentRow[];page:number;hasMore:boolean}|null>(null);
  readonly treatmentDetail=signal<TreatmentRow|null>(null);
  readonly treatmentError=signal(false);
  treatmentKind='dental';
  private treatmentRequest?:Subscription;
  private scanRequest?:Subscription;
  t(value:string){return patientProfileText(this.ui.locale(),value);}
  formatVital(value:number){return new Intl.NumberFormat(this.ui.locale(),{maximumFractionDigits:2}).format(value);}
  async createDigitalId(row:Row){
    if(this.digitalIdBusy())return;
    this.digitalIdBusy.set(true);
    this.profileError.set('');
    try{
      const card=await firstValueFrom(this.api.post<NonNullable<ReturnType<typeof this.digitalId>>>('/directory/patients/'+row.id+'/digital-id',{}));
      if(this.profile()?.id===row.id)this.digitalId.set(card);
    }catch{this.profileError.set('Could not generate a digital patient ID.');}
    finally{this.digitalIdBusy.set(false);}
  }
  loadTreatments(page=1){
    const row=this.profile();
    if(!row)return;
    this.treatmentRequest?.unsubscribe();
    this.treatments.set(null);
    this.treatmentDetail.set(null);
    this.treatmentError.set(false);
    this.treatmentRequest=this.api.get<NonNullable<ReturnType<typeof this.treatments>>>('/directory/patients/'+row.id+'/treatments',{kind:this.treatmentKind,page}).subscribe({
      next:data=>this.treatments.set(data),error:()=>this.treatmentError.set(true)
    });
  }
  readonly quickRequest=signal(0);
  constructor(){effect(()=>{if(this.openNew())untracked(()=>this.open('New'));});}
  quickStart(tab:string,row:Row){this.changeTab(tab,row);this.quickRequest.update(n=>n+1);}
  readonly communication=output<string>();
  readonly move=output<{page:string;patient:Patient}>();readonly notice=output<string>();
  protected api=inject(ClinicApi);protected ui=inject(DisplayPreferences);private confirm=inject(ConfirmAction);
  readonly rows=signal<Row[]>([]);readonly stats=signal<Partial<Record<string,number>>>({});readonly count=signal(0);readonly page=signal(1);
  readonly active=signal<Action|null>(null);readonly selected=signal<Row|null>(null);readonly menuRow=signal<Row|null>(null);menuX=0;menuY=0;
  readonly upiStatus=signal<'loading'|'enabled'|'disabled'|'error'>('loading');
  showActions(event:MouseEvent,r:Row){const box=(event.currentTarget as HTMLElement).getBoundingClientRect();this.menuX=Math.max(8,Math.min(window.innerWidth-190,box.right-180));this.menuY=Math.max(8,Math.min(window.innerHeight-this.actions(r).length*37-18,box.bottom+4));this.menuRow.set(r);}
  refreshSelected(id:string){this.reload();this.api.get<Row>('/directory/invoices/'+id).subscribe({next:r=>{if(this.selected()?.id===id)this.selected.set(r);}});}
  private readonly toasts=inject(ClinicToasts);
  readonly patientInvalid=signal(false);
  readonly busy=signal(false);readonly loading=signal(true);readonly patientSearchLoading=signal(false);
  readonly error=signal('');readonly modalError=signal('');readonly patients=signal<Patient[]>([]);readonly doctors=signal<{id:string;displayName:string}[]>([]);
  readonly ledger=signal<{id:string;receivedAt:string;method:string;reference?:string;amount:number}[]>([]);readonly lines=signal<Line[]>([]);
  readonly states=['Scheduled','Confirmed','Waiting','In Progress','Completed','Cancelled','No Show'];
  term='';status='';sort='recent';from='';to='';doctor='';size=10;filters=false;pick='';
  private readonly patientSelection=new FormControl('',{nonNullable:true,validators:[Validators.required]});
  get patientId(){return this.patientSelection.value;}
  set patientId(value:string){this.patientSelection.setValue(value);}
  private list?:Subscription;private lookup?:Subscription;private timer?:ReturnType<typeof setTimeout>;private lookupTimer?:ReturnType<typeof setTimeout>;
  ngOnInit(){
    const patient=this.prefill();
    if(patient && (this.section()!=='Appointments'||this.historyContext()))this.term=patient.number;
    this.reload();
    if(this.section()==='Patients' && this.scanToken()){
      this.scanRequest=this.api.post<Row>('/directory/patients/digital-id/resolve',{token:this.scanToken()}).subscribe({
        next:row=>{history.replaceState(null,'',location.pathname+location.search+'#Patients');this.loadProfile(row);},
        error:()=>{history.replaceState(null,'',location.pathname+location.search+'#Patients');this.error.set(this.t('This patient ID is invalid, expired, or unavailable to your clinic.'));}
      });
    }
    if(patient&&this.section()==='Patients')this.api.get<Result>(this.path,{search:patient.number}).subscribe(data=>{
      const match=data.rows.find(row=>row.id===patient.id);
      if(match)this.open('View',match);
    });
    if(this.section()==='Billing')this.api.get<{enabled:boolean}>('/upi/settings').subscribe({
      next:m=>this.upiStatus.set(m.enabled?'enabled':'disabled'),error:()=>this.upiStatus.set('error')
    });
    if(this.section()==='Appointments'){
      if(patient&&!this.historyContext())this.open('New');
      else this.fetchDoctors();
    }
  }
  ngOnDestroy(){this.scanRequest?.unsubscribe();this.treatmentRequest?.unsubscribe();this.profileRequest?.unsubscribe();this.timelineRequest?.unsubscribe();this.list?.unsubscribe();this.lookup?.unsubscribe();clearTimeout(this.timer);clearTimeout(this.lookupTimer);}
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
  get patientOptions():SearchSelectOption[]{const found=this.patients().map(p=>({value:p.id,label:`${p.firstName} ${p.lastName} · ${p.number}`,detail:p.mobile}));const p=this.prefill();return p&&!found.some(o=>o.value===p.id)?[{value:p.id,label:`${p.firstName} ${p.lastName} · ${p.number}`,detail:p.mobile},...found]:found;}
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
  findPatients(query=this.pick){this.pick=query;this.lookup?.unsubscribe();clearTimeout(this.lookupTimer);const term=query.trim();if(term.length<2){this.patients.set([]);this.patientSearchLoading.set(false);return;}this.patientSearchLoading.set(true);this.lookupTimer=setTimeout(()=>{this.lookup=this.api.search(term,1,'name').subscribe({next:d=>{this.patients.set(d.patients);this.patientSearchLoading.set(false);},error:()=>{this.patientSearchLoading.set(false);this.modalError.set('Patient search failed. Please try again.');}});},300);}
  selectCard(key:string){
    const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(new Date());
    if(this.section()==='Appointments'){
      if(key==='Today'){const active=this.from===today&&this.to===today;this.from=active?'':today;this.to=active?'':today;this.status='';}
      else{this.status=this.status===key?'':key;this.from='';this.to='';}
    }else if(this.section()==='Billing'){
      const filter=key==='paid'?'Paid':key==='pending'?'Pending':'';this.status=this.status===filter?'':filter;
    }else if(this.section()==='Patients'){
      const range=key==='today'?today:key==='month'?today.slice(0,7)+'-01':'';if(range){const active=this.from===range&&this.to===today;this.from=active?'':range;this.to=active?'':today;}else{this.from='';this.to='';}
    }
    this.reload(1);
  }
  cardActive(key:string){if(this.section()==='Appointments')return key==='Today'?this.from===new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(new Date())&&!!this.to:this.status===key;if(this.section()==='Billing')return key==='paid'?this.status==='Paid':key==='pending'?this.status==='Pending':false;return key==='month'?!!this.from&&this.from.endsWith('-01'):key==='today'?this.from===new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(new Date()):false;}
  actions(r:Row):Action[]{
    if(this.section()==='Patients')return ['View Patient 360°',...(!r.archived?['Edit','Book appointment'] as Action[]:[]),...(this.clinical?['Medical history'] as Action[]:[]),...(!r.archived&&this.session().clinicRole==='Clinic Admin'?['Archive'] as Action[]:[])];
    if(this.section()==='Appointments')return ['View',...(!['Completed','No Show'].includes(r.status)?['WhatsApp message'] as Action[]:[]),...(!['Completed','Cancelled','No Show'].includes(r.status)?['Edit','Reschedule',...(this.clinical?['Start consultation']:[]),'Cancel appointment'] as Action[]:[])];
    return ['View',...(!r.integrated&&!r.cancelled&&r.paid===0?['Edit'] as Action[]:[]),...(!r.cancelled&&r.paid<r.total?['Record payment','Pay via UPI'] as Action[]:[]),'Payment history','Print invoice','Download invoice',...(!r.integrated&&!r.cancelled&&r.paid===0?['Cancel invoice'] as Action[]:[])];
  }
  readonly profileTab=signal('Overview');
  readonly profile=signal<Row|null>(null);
  readonly profileData=signal<PatientProfile|null>(null);
  readonly profileError=signal('');
  readonly profileLoading=signal(false);
  private profileRequest?:Subscription;
  leaveProfile(){
    this.profileRequest?.unsubscribe();this.timelineRequest?.unsubscribe();
    this.treatmentRequest?.unsubscribe();this.digitalId.set(null);
    this.profile.set(null);
    this.profileData.set(null);
    this.profileLoading.set(false);
  }
  private loadProfile(row:Row,tab='Overview'){
    this.profileRequest?.unsubscribe();this.timelineRequest?.unsubscribe();
    this.profile.set(row);this.timeline.set(null);this.timelineKind=this.timelineFrom=this.timelineTo='';this.timelineSort='newest';
    this.profileTab.set(tab);this.history.set(null);this.historyForm.set(false);
    this.profileData.set(null);
    this.profileError.set('');
    this.profileLoading.set(true);
    this.profileRequest=this.api.get<PatientProfile>('/directory/patients/'+row.id+'/profile').subscribe({
      next:data=>{this.profileData.set(data);this.profileLoading.set(false);},
      error:()=>{this.profileError.set('Could not load the patient summary.');this.profileLoading.set(false);}
    });
  }
  age(birth:string){
    const [year,month,day]=birth.split('-').map(Number);
    const now = new Date();
    return now.getFullYear()-year-Number(now.getMonth()+1<month || (now.getMonth()+1===month && now.getDate()<day));
  }
  vitalUnit(label:string){return ({'Blood pressure':'mmHg','Heart rate':'bpm','Temperature':'°C','Weight':'kg'} as Record<string,string>)[label]??'';}
  readonly profilePayments=signal<{id:string;billId:string;receivedAt:string;method:string;amount:number;reference?:string}[]>([]);
  readonly history=signal<{rows:{id:string;category:string;name:string;reaction?:string;severity?:string;verified:boolean;notes?:string;recordedAt:string}[];page:number;hasMore:boolean}|null>(null);
  readonly historyError=signal('');
  readonly historySaving=signal(false);
  readonly historyForm=signal(false);
  readonly historyCategories=['Medicine allergy','Food allergy','Other allergy','Chronic condition','Previous surgery','Family history','Previous condition'];
  historyCategory='Medicine allergy';
  get historyPath(){return '/directory/patients/'+this.profile()?.id+'/clinical-history';}
  loadHistory(page=1){
    const id=this.profile()?.id;
    this.historyError.set('');
    this.api.get<NonNullable<ReturnType<typeof this.history>>>(this.historyPath,{page}).subscribe({
      next:rows=>{if(this.profile()?.id===id)this.history.set(rows);},
      error:()=>this.historyError.set('Could not load clinical history.')
    });
  }
  async addHistory(form:HTMLFormElement){
    const row=this.profile();
    if(!row||this.historySaving()||!form.reportValidity())return;
    const data=new FormData(form), allergy=this.historyCategory.endsWith(' allergy');
    this.historySaving.set(true);this.historyError.set('');
    try{
      await firstValueFrom(this.api.post(this.historyPath,{category:this.historyCategory,name:data.get('name'),
        reaction:allergy?data.get('reaction')||null:null,severity:allergy?data.get('severity'):null,
        notes:data.get('notes')||null,verified:data.has('verified')}));
      this.historyForm.set(false);
      this.loadProfile(row,'Clinical History');
      this.loadHistory();
      this.notice.emit('Clinical history entry recorded.');
    }catch{this.historyError.set('Could not record this entry. Check the fields and try again.');}
    finally{this.historySaving.set(false);}
  }
  readonly timeline=signal<{rows:{id:string;kind:string;occurredAt:string;hasTime:boolean;description:string}[];page:number;hasMore:boolean}|null>(null);
  readonly timelineLoading=signal(false);
  readonly timelineError=signal('');
  private timelineRequest?:Subscription;
  timelineKind='';timelineFrom='';timelineTo='';timelineSort='newest';
  get timelineKinds(){
    return ['Registration','Appointment',
      ...(this.clinical?['Consultation','Follow-up','Prescription','Report','Dental treatment','Pregnancy visit','Clinical history','Medicine dispensing']:[]),
      ...(this.session().clinicRole==='Clinic Admin'?['Invoice','Payment']:[])];
  }
  loadTimeline(page=1){
    const row=this.profile();
    if(!row)return;
    this.timelineRequest?.unsubscribe();
    this.timelineLoading.set(true);
    this.timelineError.set('');
    this.timelineRequest=this.api.get<NonNullable<ReturnType<typeof this.timeline>>>('/directory/patients/'+row.id+'/timeline',{
      page,oldest:String(this.timelineSort==='oldest'),
      ...(this.timelineFrom?{from:this.timelineFrom}:{}),...(this.timelineTo?{to:this.timelineTo}:{}),
      ...(this.timelineKind?{kind:this.timelineKind}:{})
    }).subscribe({
      next:data=>{this.timeline.set(data);this.timelineLoading.set(false);},
      error:error=>{this.timeline.set(null);this.timelineError.set(error.error?.error||'Could not load the patient timeline.');this.timelineLoading.set(false);}
    });
  }
  get profileTabs(){const mods=this.session().modules.map(m=>m.name);return ['Overview',...['Appointments','Visits','Prescriptions','Patient Reports','Billing'].filter(m=>mods.includes(m)),...(mods.includes('Billing')?['Payment History']:[]),...(this.clinical?['Clinical History','Treatments','Pharmacy Dispensing']:[]),'Timeline'];}
  profileLabel(t:string){return this.t(t==='Visits'?'Consultation History':t==='Billing'?'Invoices':t);}
  changeTab(t:string,r:Row){this.quickRequest.set(0);this.profileTab.set(t);if(t==='Timeline'||t==='Pharmacy Dispensing'){this.timelineKind=t==='Pharmacy Dispensing'?'Medicine dispensing':'';this.loadTimeline();}if(t==='Treatments')this.loadTreatments();if(t==='Clinical History')this.loadHistory();if(t==='Payment History'){this.profilePayments.set([]);this.api.get<ReturnType<typeof this.profilePayments>>('/directory/patients/'+r.id+'/payments').subscribe({next:v=>this.profilePayments.set(v),error:()=>this.modalError.set('Could not load payment history.')});}}
  async profileReceipt(p:ReturnType<typeof this.profilePayments>[number]){const bill=await firstValueFrom(this.api.get<Row>('/directory/invoices/'+p.billId));await this.receipt(bill,p,'download');}
  private paymentRequest=crypto.randomUUID();
  readonly doctorLoading = signal(false);
  readonly doctorLoadError = signal(false);
  private fetchDoctors(){
    if(this.doctorLoading())return;
    this.doctorLoading.set(true);this.doctorLoadError.set(false);
    this.api.get<{id:string;displayName:string}[]>('/doctors').subscribe({
      next: rows=>{this.doctors.set(rows);this.doctorLoading.set(false);},
      error:()=>{this.doctorLoadError.set(true);this.doctorLoading.set(false);}
    });
  }
  async open(action:Action,row?:Row){
    this.menuRow.set(null);this.modalError.set('');if(this.busy())return;
    if(this.section()==='Patients' && (action==='View'||action==='View Patient 360°') && row){this.loadProfile(row);return;}
    if(row && action==='WhatsApp message'){this.communication.emit(row.id);return;}
    if(row&&(action==='Book appointment'||action==='Medical history')){this.move.emit({page:action==='Book appointment'?'Appointments':'Visits',patient:row});return;}
    if(row&&(action==='Download invoice'||action==='Print invoice')){await this.download(row,action==='Print invoice'?'print':'download');return;}
    if(row&&['Archive','Cancel invoice','Cancel appointment','Start consultation'].includes(action)){
      if(!await this.confirm.ask(action+'?',{detail:row.number||row.patient||row.id.slice(0,8),confirmLabel:action}))return;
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
    if(this.section()==='Appointments' && ['New','Edit'].includes(action)) this.fetchDoctors();
    if(action==='New'&&this.section()!=='Patients'){this.patientInvalid.set(false);this.pick='';this.patients.set([]);this.patientSearchLoading.set(false);this.patientId=this.prefill()?.id??'';}
    if(action==='Payment history'&&row){this.ledger.set([]);try{const data=await firstValueFrom(this.api.get<ReturnType<typeof this.ledger>>('/directory/invoices/'+row.id+'/history'));if(this.selected()?.id===row.id)this.ledger.set(data);}catch{this.modalError.set('Could not load payment history.');}}

  }
  close(){this.active.set(null);this.selected.set(null);this.modalError.set('');}
  async mutate(fn:()=>Promise<void>,message:string){if(this.busy())return;this.busy.set(true);
    try{await fn();this.close();this.reload();this.notice.emit(message);}catch(e){const err=e as {status?:number;error?:{error?:string}};const msg=(err.status===400&&typeof err.error?.error==='string'&&err.error.error.length<240?err.error.error:null)??(err.status===409?'Record changed. Close and refresh before continuing.':'Could not save. Check the fields and try again.');(this.active()?this.modalError:this.error).set(msg);if(!this.active())this.toasts.show(msg,'error');}
    finally{this.busy.set(false);}}
  addLine(){this.lines.update(l=>[...l,{description:'',amount:0}]);}
  removeLine(i:number){this.lines.update(l=>l.filter((_,n)=>n!==i));}
  async save(form:HTMLFormElement){
    if(this.active()==='New' && this.section()!=='Patients' && this.patientSelection.invalid){
      this.patientInvalid.set(true);form.checkValidity();
      form.querySelector<HTMLButtonElement>('.search-select-trigger')?.focus();
      return;
    }
    if(!form.reportValidity())return;
    const v=Object.fromEntries(new FormData(form)) as Record<string,string>, r=this.selected(), mode=this.active();
    await this.mutate(async()=>{
      if(this.section()==='Patients'){
        await firstValueFrom(r?this.api.put(this.path+'/'+r.id,{patient:v,version:r.version}):this.api.post('/patients',v));
        if(r && this.profile()?.id===r.id){
          this.api.get<Result>(this.path,{search:r.number,status:r.archived?'Archived':''}).subscribe({
            next:data=>{const updated=data.rows.find(row=>row.id===r.id);if(updated&&this.profile()?.id===r.id)this.profile.set(updated);},
            error:()=>this.profileError.set('Patient saved. Reopen the profile to refresh its details.')
          });
        }
      }
      else if(this.section()==='Appointments'){
        const startsAt=v['startsAt']?v['startsAt']+':00+05:30':null;
        await firstValueFrom(r?this.api.put('/appointments/'+r.id,{...v,startsAt:startsAt&&this.localDate(r.startsAt)!==v['startsAt']?startsAt:null,status:v['status']??r.status,version:r.version}):this.api.post('/appointments',{...v,startsAt}));}
      else if(mode==='Record payment'&&r){await firstValueFrom(this.api.post('/billing/'+r.id+'/payments',{amount:Number(v['amount']),method:v['method'],requestId:this.paymentRequest,reference:v['reference']}));}
      else{const items=this.lines().filter(i=>i.description||i.amount).map(i=>({description:i.description,amount:Number(i.amount)}));await firstValueFrom(r?this.api.put(this.path+'/'+r.id,{items,version:r.version}):this.api.post('/billing/'+v['patientId'],{items,includeClinical:v['includeClinical']==='on',discount:Number(v['discount']||0),taxRate:Number(v['taxRate']||0)}));}
    },mode==='New'?this.addLabel+' saved.':mode==='Record payment'?'Payment recorded.':'Record updated.');}
  private chargeTable(r: Row) {
    return { columns: ['Description', 'Amount'], widths: [123, 50],
      rows: r.items.map(item => [item.description, documentMoney(item.amount)]) };
  }

  private invoiceTotals(r: Row): [string, string][] {
    const totals: [string, string][] = [
      ['Subtotal', documentMoney(r.total + r.discount - r.taxAmount)],
      ['Discount', documentMoney(r.discount)],
    ];
    if (r.taxAmount > 0) totals.push(['Tax (' + r.taxRate + '%)', documentMoney(r.taxAmount)]);
    totals.push(['Grand total', documentMoney(r.total)], ['Total received', documentMoney(r.paid)],
      ['Outstanding balance', documentMoney(r.cancelled ? 0 : r.total - r.paid)]);
    return totals;
  }

  async receipt(r: Row, p: {id: string; receivedAt: string; method: string; reference?: string; amount: number}, mode: DocumentMode) {
    try {
      await renderClinicalDocument({
        brand: this.session(), title: 'Payment receipt', filename: 'Receipt-' + p.id,
        fields: [
          ['Receipt number', p.id], ['Invoice number', this.invoice(r)], ['Patient', r.patient], ['Patient ID', r.number],
          ['Payment date and time', this.documentDate(p.receivedAt)], ['Payment method', p.method],
          ['Transaction reference', p.reference || '—'], ['Invoice status', this.documentStatus(r)],
        ],
        tables: [this.chargeTable(r)],
        totals: [['Current payment', documentMoney(p.amount)], ...this.invoiceTotals(r)],
        signature: 'Authorized signature', footer: 'Thank you for your payment.',
      }, mode);
    } catch {
      this.modalError.set('Could not open the receipt. Check popup permissions and try again.');
    }
  }

  private documentStatus(r: Row) {
    const status = this.billStatus(r);
    return status === 'Partial' ? 'Partially paid' : status;
  }

  private documentDate(date: string) { return this.date(date) + ' ' + this.date(date, true) + ' IST'; }

  protected async registrationDocument(r: Row, mode: DocumentMode) {
    const appointment = this.section() === 'Appointments';
    const title = appointment ? 'Appointment slip' : 'Patient registration slip';
    const fields: [string, string][] = appointment ? [
      ['Appointment reference', r.id], ['Patient', r.patient], ['Doctor', r.doctorName || '—'],
      ['Scheduled for', this.documentDate(r.startsAt)], ['Specialty', r.specialty],
      ['Visit type', r.type], ['Status', r.status],
    ] : [
      ['Patient', r.firstName + ' ' + r.lastName], ['Patient ID', r.number], ['Date of birth', this.date(r.dateOfBirth)],
      ['Gender', r.gender], ['Mobile', r.mobile], ['Status', r.archived ? 'Archived' : 'Active'],
    ];
    try {
      await renderClinicalDocument({ brand: this.session(), title, fields,
        filename: (appointment ? 'Appointment-' : 'Registration-') + r.id, signature: 'Authorized signature' }, mode);
    } catch {
      this.modalError.set('Could not open the slip. Check popup permissions and try again.');
    }
  }

  protected async download(r: Row, mode: DocumentMode = 'download') {
    const preview = mode === 'download' ? null : window.open('about:blank', '_blank');
    if (mode !== 'download' && !preview) {
      this.error.set('Allow popups to open the invoice.');
      return;
    }
    if (preview) preview.opener = null;
    try {
      const [people, ledger] = await Promise.all([
        firstValueFrom(this.api.get<{displayName: string; registrationNumber?: string}[]>('/directory/invoices/' + r.id + '/clinicians')),
        firstValueFrom(this.api.get<ReturnType<typeof this.ledger>>('/directory/invoices/' + r.id + '/history')),
      ]);
      await renderClinicalDocument({
        brand: this.session(), title: 'Patient invoice', filename: this.invoice(r),
        fields: [
          ['Invoice number', this.invoice(r)], ['Issued', this.documentDate(r.createdAt)],
          ['Patient', r.patient], ['Patient ID', r.number], ['Date of birth', this.date(r.dateOfBirth)],
          ['Gender', r.gender], ['Status', this.documentStatus(r)],
          ...people.map((person): [string, string] => ['Doctor', person.displayName
            + (person.registrationNumber ? ' | Reg. ' + person.registrationNumber : '')]),
        ],
        tables: [this.chargeTable(r), {
          columns: ['Payment date', 'Method', 'Transaction reference', 'Amount'], widths: [42, 30, 64, 37],
          rows: ledger.map(payment => [this.documentDate(payment.receivedAt), payment.method, payment.reference ?? '—', documentMoney(payment.amount)]),
        }],
        totals: this.invoiceTotals(r), signature: 'Authorized signature',
      }, mode, preview);
    } catch {
      preview?.close();
      this.error.set('Could not generate invoice. Refresh and try again.');
    }
  }
  exportPage(){const csv=[['Patient ID','Patient name','Gender','Mobile','Blood group'],...this.rows().map(r=>[r.number,r.firstName+' '+r.lastName,r.gender,r.mobile,r.bloodGroup??''])];
    const quote=(v:string)=>'"'+(/^[\s]*[=+@-]/.test(v)?"'":'')+v.replaceAll('"','""')+'"';const url=URL.createObjectURL(new Blob(['\uFEFF'+csv.map(row=>row.map(quote).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
    const a=document.createElement('a');a.href=url;a.download='patient-directory-page-'+this.page()+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
}















