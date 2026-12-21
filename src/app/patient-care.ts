import { patientProfileText } from './patient-profile-language';
import {CrudModal} from './crud-modal';
import { documentMoney, renderClinicalDocument, type DocumentBrand, type DocumentMode } from './clinical-pdf';
import { ReportDirectory } from './report-directory';
import { PatientHeading, ClinicDataTable, ClinicIcon, DisplayPreferences } from './clinic-ui';
import { ConfirmAction } from './clinic-confirm';
import { ClinicCalendar } from './clinic-calendar';
import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { UpiPanel } from './upi';
import { ClinicApi, Patient } from './clinic-api';
import { firstValueFrom } from 'rxjs';

export type CareMode = 'Visits' | 'Prescriptions' | 'Patient Reports' | 'Billing';
interface Visit {
  id?: string;
  version?: string;
  date: string;
  doctorName?:string;
  appointmentId?:string;fee?:number;
  complaints: string;
  medicalHistory?: string;
  doctorNotes?: string;
  bloodPressure?: string;
  heightCm?: number;
  temperature?: string;
  weight?: string;
  pulse?: string;
  examination: string;
  diagnosis: string;
  plan: string;
  followUp: string | null;
  completed: boolean;
}
interface Medicine {
  stockMedicineId?: string | null;
  quantity:number;unitPrice:number;discount:number;supplied:boolean;total?:number;
  medicine: string;
  strength: string;
  dosage: string;
  frequency: string;
  duration: string;
  instructions: string;
}
interface Prescription {
  id: string;
  issuedAt: string;
  doctorName: string;
  items: Medicine[];
}
interface Charge {
  description: string;
  amount: number;
}
interface Bill {
  id: string;
  createdAt: string;
  total: number;
  paid: number;
  items: Charge[];
}

function blankVisit(): Visit {
  return {
    date: new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date()),
    complaints: '',
    examination: '',
    diagnosis: '',
    plan: '',
    followUp: null,
    completed: false,
  };
}

@Component({
  selector: 'clinic-patient-care',
  imports: [CrudModal,ReportDirectory,PatientHeading, ClinicCalendar, UpiPanel, ClinicDataTable, ClinicIcon],
  templateUrl: './patient-care.html',
  styleUrl: './patient-care.scss',
})
export class PatientCare {
  private readonly display = inject(DisplayPreferences);
  protected profileText(value:string){return patientProfileText(this.display.locale(),value);}
  private readonly confirmAction = inject(ConfirmAction);
  private readonly api = inject(ClinicApi);
  readonly patient = input.required<Patient>();
  readonly mode = input.required<CareMode>();
  readonly clinicName = input.required<string>();
  readonly brand = input<DocumentBrand>();
  readonly openNew = input(0);
  readonly allergyAlerts = input<{name:string;reaction?:string;severity:string;verified:boolean}[]>([]);
  protected readonly slots=signal<{id:string;startsAt:string;type:string}[]>([]);
  protected readonly revisionLines=signal<{at:string;actor:string;action:string;previousRecord?:string}[]>([]);
  protected readonly revisionId=signal('');
  protected readonly revisionLoading=signal(false);
  protected loadRevisions(id:string){this.revisionId.set(id);this.revisionLines.set([]);this.revisionLoading.set(true);this.api.get<ReturnType<typeof this.revisionLines>>('/visits/'+this.patient().id+'/'+id+'/revisions').subscribe({next:r=>{if(this.revisionId()===id)this.revisionLines.set(r);this.revisionLoading.set(false);},error:()=>{this.revisionLoading.set(false);this.message.set('Could not load revisions.');}});}
  protected readonly visits = signal<Visit[]>([]);
  protected readonly visitsLoading=signal(false);
  protected readonly visitSearch=signal('');
  protected readonly visitStatus=signal('');
  protected readonly visitFilters=signal(false);
  protected readonly visitFrom=signal('');
  protected readonly visitTo=signal('');
  protected readonly visitSort=signal<'date-desc'|'date-asc'|'diagnosis'|'bloodPressure'>('date-desc');
  protected readonly visitPage=signal(1);
  protected readonly visitPageSize=signal(10);
  protected readonly visitComposer=signal(false);
  protected readonly completeAttempt=signal(false);
  protected readonly visitErrors=signal<Record<string,string>>({});
  protected readonly selectedVisit=signal<Visit|null>(null);
  protected readonly visitMatches=computed(()=>{
    const term=this.visitSearch().trim().toLocaleLowerCase(),from=this.visitFrom(),to=this.visitTo(),status=this.visitStatus();
    const rows=this.visits().filter(r=>(!from||r.date>=from)&&(!to||r.date<=to)&&(!status||(status==='Completed'?r.completed:!r.completed))&&(!term||[r.date,r.doctorName,r.complaints,r.diagnosis,r.bloodPressure,r.temperature,r.weight,r.pulse,r.completed?'completed':'draft'].some(v=>String(v??'').toLocaleLowerCase().includes(term))));
    const sort=this.visitSort();
    rows.sort((a,b)=>sort==='date-asc'?a.date.localeCompare(b.date):sort==='diagnosis'?a.diagnosis.localeCompare(b.diagnosis):sort==='bloodPressure'?String(a.bloodPressure??'').localeCompare(String(b.bloodPressure??'')):b.date.localeCompare(a.date));
    return rows;
  });
  protected readonly visitPageCount=computed(()=>Math.max(1,Math.ceil(this.visitMatches().length/this.visitPageSize())));
  protected readonly visibleVisits=computed(()=>this.visitMatches().slice((this.visitPage()-1)*this.visitPageSize(),this.visitPage()*this.visitPageSize()));
  protected readonly edit = signal(blankVisit());
  protected readonly composing=signal(false);
  protected editLine=-1;
  protected editMedicine(i:number,form:HTMLFormElement){const item=this.medicines()[i];for(const [key,val] of Object.entries(item)){const field=form.elements.namedItem(key) as HTMLInputElement|null;if(field){if(field.type==='checkbox')field.checked=!!val;else field.value=String(val??'');}}const stock = form.elements.namedItem('stockMedicineId') as HTMLInputElement;stock.value=item.stockMedicineId??'';this.editLine=i;}
  protected async closeComposer(){if(this.medicines().length&&!await this.confirmAction.ask('Discard this prescription draft?'))return;this.medicines.set([]);this.editLine=-1;this.composing.set(false);}
  protected readonly medicines = signal<Medicine[]>([]);
  protected readonly stockOptions = signal<{id:string;name:string;strength:string;available:number;minimumStock:number;defaultSellingPrice?:number}[]>([]);
  private stockRequest = 0;

  protected async searchStock(value: string) {
    const request = ++this.stockRequest;
    this.stockOptions.set([]);
    if (value.trim().length < 2) return;
    try {
      const rows = await firstValueFrom(this.api.get<ReturnType<typeof this.stockOptions>>('/prescriptions/stock-options', {search:value.trim()}));
      if (request === this.stockRequest) this.stockOptions.set(rows);
    } catch { if (request === this.stockRequest) this.message.set('Could not load medicine stock.'); }
  }

  protected selectStock(form: HTMLFormElement, value: string) {
    const item = this.stockOptions().find(option => option.id === value);
    const input = (name: string) => form.elements.namedItem(name) as HTMLInputElement;
    input('stockMedicineId').value = item?.id ?? '';
    if(item?.defaultSellingPrice!=null)input('unitPrice').value=String(item.defaultSellingPrice);
    if (!item) return;
    input('medicine').value = item.name;
    input('strength').value = item.strength;
    input('supplied').checked = true;
  }
  protected readonly prescriptions = signal<Prescription[]>([]);
  protected readonly prescriptionDetail=signal<Prescription|null>(null);
  protected readonly print = signal<string | null>(null);
  protected readonly charges = signal<Charge[]>([]);
  protected readonly bills = signal<Bill[]>([]);
  protected readonly upiStatus = signal<'loading' | 'enabled' | 'disabled' | 'error'>('loading');
  protected readonly message = signal('');
  protected readonly pending = signal(false);
  private generation = 0;

  constructor() {
    effect((onCleanup) => {
      const patientId = this.patient().id;
      const mode = this.mode();
      this.composing.set(false);this.editLine=-1;this.generation++;this.revisionId.set('');this.revisionLines.set([]);
      this.visitComposer.set(false);this.selectedVisit.set(null);this.visitErrors.set({});this.visitPage.set(1);
      this.visits.set([]);
      this.prescriptions.set([]);
      this.bills.set([]);
      this.edit.set(blankVisit());
      this.medicines.set([]);
      this.charges.set([]);
      this.message.set('');
      this.slots.set([]);
      const slots=mode==='Visits'?this.api.get<ReturnType<typeof this.slots>>('/visits/'+patientId+'/appointments').subscribe(v=>this.slots.set(v)):undefined;
      onCleanup(()=>slots?.unsubscribe());
      const pending = this.load(patientId, mode);
      if (mode === 'Billing') {
        this.upiStatus.set('loading');
        const settingsRequest = this.api.get<{ enabled: boolean }>('/upi/settings').subscribe({
          next: settings => this.upiStatus.set(settings.enabled ? 'enabled' : 'disabled'),
          error: () => this.upiStatus.set('error'),
        });
        onCleanup(() => settingsRequest.unsubscribe());
      }
      if (mode === 'Visits' && this.openNew()) this.startVisit();
      onCleanup(() => pending.unsubscribe());
    });
  }

  protected saveVisit(form: HTMLFormElement, completed: boolean) {
    if (this.pending()) return;
    const record = this.edit();
    const fields = this.fields(form);
    this.completeAttempt.set(completed);
    const errors=this.validateVisit(fields,completed);
    this.visitErrors.set(errors);
    if(Object.keys(errors).length||!form.reportValidity())return;
    const payload = {
      ...fields, appointmentId:fields['appointmentId']||null, fee:Number(fields['fee']||0),
      followUp: fields['followUp'] || null, heightCm: fields['heightCm'] ? Number(fields['heightCm']) : null,
      version: record.version,
      completed,
    };
    const path = '/visits/' + this.patient().id;
    const request = record.id
      ? this.api.put(path + '/' + record.id, payload)
      : this.api.post(path, payload);
    this.submit(
      request,
      completed ? 'Consultation completed.' : 'Consultation draft saved.',
      () => {
        form.reset();
        const draft = blankVisit();
        this.edit.set(draft);
        const date = form.elements.namedItem('date') as HTMLInputElement;
        date.value = draft.date;
        this.visitComposer.set(false);this.completeAttempt.set(false);this.visitErrors.set({});
      },
    );
  }


  protected startVisit(){this.edit.set(blankVisit());this.visitErrors.set({});this.completeAttempt.set(false);this.visitComposer.set(true);}
  protected closeVisitComposer(){this.visitComposer.set(false);this.edit.set(blankVisit());this.visitErrors.set({});this.completeAttempt.set(false);}
  protected openVisitDetails(record:Visit){this.selectedVisit.set(record);this.revisionId.set('');this.revisionLines.set([]);if(record.id)this.loadRevisions(record.id);}
  protected closeVisitDetails(){this.selectedVisit.set(null);this.revisionId.set('');this.revisionLines.set([]);}
  protected editVisitDraft(record:Visit){this.edit.set({...record});this.visitErrors.set({});this.completeAttempt.set(false);this.selectedVisit.set(null);this.visitComposer.set(true);}
  protected changeVisitPage(page:number){this.visitPage.set(Math.max(1,Math.min(this.visitPageCount(),page)));}
  protected changeVisitPageSize(value:number){this.visitPageSize.set(value);this.visitPage.set(1);}
  protected visitShownEnd(){return Math.min(this.visitPage()*this.visitPageSize(),this.visitMatches().length);}
  protected updateVisitFilter(kind:'search'|'from'|'to',value:string){if(kind==='search')this.visitSearch.set(value);else if(kind==='from')this.visitFrom.set(value);else this.visitTo.set(value);this.visitPage.set(1);}
  protected sortVisit(key:'date'|'diagnosis'|'bloodPressure'){const current=this.visitSort();this.visitSort.set(key==='date'?(current==='date-asc'?'date-desc':'date-asc'):key);}
  protected validateVisitField(form:HTMLFormElement,name:string){const errors={...this.visitErrors()};const error=this.validateVisit(this.fields(form),this.completeAttempt())[name];if(error)errors[name]=error;else delete errors[name];this.visitErrors.set(errors);}
  protected guardVitalInput(event:InputEvent,name:string){
    const inserted=event.dataTransfer?.getData('text')??event.data;if(!inserted)return;
    const input=event.target as HTMLInputElement;const start=input.selectionStart??input.value.length;const end=input.selectionEnd??start;
    const candidate=input.value.slice(0,start)+inserted+input.value.slice(end);
    const allowed=name==='bloodPressure'?/^\d{0,3}(?: *\/? *\d{0,3})?$/:name==='pulse'?/^\d{0,3}$/:/^\d{0,4}(?:\.\d{0,2})?$/;
    if(!allowed.test(candidate)){event.preventDefault();this.visitErrors.update(old=>({...old,[name]:name==='bloodPressure'?'Use digits and one slash, for example 120/80.':'Use digits and at most one decimal point.'}));}
  }
  protected guardVitalPaste(event:ClipboardEvent,name:string){
    const value=event.clipboardData?.getData('text')??'';const input=event.target as HTMLInputElement;const start=input.selectionStart??input.value.length;const end=input.selectionEnd??start;
    const candidate=input.value.slice(0,start)+value+input.value.slice(end);
    const allowed=name==='bloodPressure'?/^\d{0,3}(?: *\/? *\d{0,3})?$/:name==='pulse'?/^\d{0,3}$/:/^\d{0,4}(?:\.\d{0,2})?$/;
    if(!allowed.test(candidate)){event.preventDefault();this.visitErrors.update(old=>({...old,[name]:name==='bloodPressure'?'Use digits and one slash, for example 120/80.':'Use digits and at most one decimal point.'}));}
  }
  protected today(){return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(new Date());}
  private validateVisit(fields:Record<string,string>,completed:boolean):Record<string,string>{
    const errors:Record<string,string>={};
    if(completed&&!fields['complaints']?.trim())errors['complaints']='Chief complaints are required to complete this consultation.';
    if(completed&&!fields['diagnosis']?.trim())errors['diagnosis']='Diagnosis is required to complete this consultation.';
    const bp=fields['bloodPressure']?.trim();if(bp&&!/^[0-9]{2,3}\s*\/\s*[0-9]{2,3}$/.test(bp)){errors['bloodPressure']='Enter blood pressure as systolic/diastolic, for example 120/80.';}else if(bp){const [sys,dia]=bp.split('/').map(Number);if(sys<20||sys>400||dia<10||dia>300||sys<=dia)errors['bloodPressure']='Use a systolic value greater than diastolic (systolic 20–400, diastolic 10–300).';}
    const vital=(name:string,label:string,pattern:RegExp,min:number,max:number,decimals:string)=>{const value=fields[name]?.trim();if(value&&(!pattern.test(value)||Number(value)<min||Number(value)>max))errors[name]=`${label} must be ${decimals} and between ${min} and ${max}.`;};
    vital('temperature','Temperature',/^\d{1,2}(\.\d)?$/,0,60,'numeric (up to 1 decimal)');
    vital('weight','Weight',/^\d{1,4}(\.\d{1,2})?$/,0.01,1000,'numeric (up to 2 decimals)');
    vital('pulse','Pulse',/^\d{1,3}$/,1,500,'a whole number');
    const date=fields['date']||'';if(date&&date>this.today())errors['date']='Visit date cannot be in the future.';
    const followUp=fields['followUp']||'';if(followUp&&date&&followUp<date)errors['followUp']='Follow-up date must be on or after the visit date.';
    return errors;
  }

  protected addMedicine(form: HTMLFormElement) {
    if (!form.reportValidity() || (this.editLine<0 && this.medicines().length >= 30)) return;
    const data = this.fields(form);
    this.medicines.update((items) => [
      ...(this.editLine<0?items:items.slice(0,this.editLine)),
      {
        stockMedicineId:data['stockMedicineId']||null, quantity:Number(data['quantity']),unitPrice:Number(data['unitPrice']),discount:Number(data['discount']),supplied:data['supplied']==='on',medicine:data['medicine'],
        strength: data['strength'],
        dosage: data['dosage'],
        frequency: data['frequency'],
        duration: data['duration'],
        instructions: data['instructions'],
      },
      ...(this.editLine<0?[]:items.slice(this.editLine+1))
    ]);this.editLine=-1;
    form.reset();
  }

  protected removeMedicine(index: number) {
    this.medicines.update((items) => items.filter((_, position) => position !== index));
  }

  protected async issue() {
    if (
      !this.medicines().length ||
      !await this.confirmAction.ask('Issue this prescription with the recorded medicines?')
    )
      return;
    this.submit(
      this.api.post('/prescriptions/' + this.patient().id, { items: this.medicines() }),
      'Prescription issued.',
      () => {this.medicines.set([]);this.editLine=-1;this.composing.set(false);},
    );
  }

  private documentFields(doctor: string, date: string): [string, string][] {
    const patient = this.patient();
    return [['Patient', patient.firstName + ' ' + patient.lastName], ['Patient ID', patient.number],
      ['Date', date], ['Doctor', doctor || '—']];
  }

  private showDocument(model: Parameters<typeof renderClinicalDocument>[0], mode: DocumentMode) {
    return renderClinicalDocument(model, mode).catch(() => this.message.set('Could not open the document. Check popup permissions and try again.'));
  }

  protected medicineSlip(record: Prescription, mode: DocumentMode) {
    const items = record.items.filter(item => item.supplied);
    return this.showDocument({
      brand: this.brand() ?? { name: this.clinicName() }, title: 'Medicine slip', filename: 'Medicine-' + record.id,
      fields: this.documentFields(record.doctorName, record.issuedAt.slice(0, 10)),
      tables: [{columns: ['Medicine / strength', 'Qty', 'Unit price', 'Discount', 'Amount'], widths: [61, 14, 32, 32, 34],
        rows: items.map(item => [item.medicine + ' ' + item.strength, String(item.quantity),
          documentMoney(item.unitPrice), documentMoney(item.discount), documentMoney(item.total ?? 0)])}],
      totals: [['Total supplied', documentMoney(items.reduce((sum, item) => sum + (item.total ?? 0), 0))]],
      signature: 'Authorized signature',
    }, mode);
  }

  protected downloadPrescription(record: Prescription, mode: DocumentMode = 'download') {
    return this.showDocument({
      brand: this.brand() ?? { name: this.clinicName() }, title: 'Doctor prescription', filename: 'Prescription-' + record.id,
      fields: [['Prescription number', 'RX-' + record.id], ...this.documentFields(record.doctorName, record.issuedAt.slice(0, 10))],
      tables: [{columns: ['Medicine / strength', 'Dosage', 'Frequency', 'Duration / qty', 'Instructions'], widths: [46, 24, 26, 30, 47],
        rows: record.items.map(item => [item.medicine + ' ' + item.strength, item.dosage, item.frequency,
          item.duration + ' / ' + item.quantity, item.instructions])}],
      signature: 'Doctor signature',
    }, mode);
  }

  protected consultationDocument(record: Visit, mode: DocumentMode) {
    return this.showDocument({
      brand: this.brand() ?? { name: this.clinicName() }, title: 'Consultation report', filename: 'Consultation-' + record.id,
      fields: [...this.documentFields(record.doctorName ?? '', record.date), ['Status', record.completed ? 'Completed' : 'Draft'],
        ['Chief complaints', record.complaints], ['Diagnosis', record.diagnosis], ['Clinical examination', record.examination],
        ['Blood pressure', record.bloodPressure || '—'], ['Temperature (°C)', record.temperature || '—'],
        ['Weight (kg)', record.weight || '—'], ['Pulse (bpm)', record.pulse || '—'], ['Medical history', record.medicalHistory || '—'],
        ['Doctor notes', record.doctorNotes || '—'], ['Treatment plan', record.plan], ['Follow-up', record.followUp || '—']],
      signature: 'Doctor signature',
    }, mode);
  }
  protected openPrescription(record:Prescription){this.prescriptionDetail.set(record);}
  protected closePrescription(){this.prescriptionDetail.set(null);}
  protected medicineTotal(record:Prescription){return record.items.reduce((sum,item)=>sum+(item.total??Math.max(0,item.quantity*item.unitPrice-item.discount)),0);}

  protected addCharge(form: HTMLFormElement) {
    if (!form.reportValidity() || this.charges().length >= 50) return;
    const data = this.fields(form);
    this.charges.update((items) => [
      ...items,
      { description: data['description'], amount: Number(data['amount']) },
    ]);
    form.reset();
  }

  protected removeCharge(index: number) {
    this.charges.update((items) => items.filter((_, position) => position !== index));
  }

  protected createBill() {
    if (!this.charges().length) return;
    this.submit(
      this.api.post('/billing/' + this.patient().id, { items: this.charges() }),
      'Bill created.',
      () => this.charges.set([]),
    );
  }

  protected async pay(id: string, form: HTMLFormElement) {
    if (this.pending() || !form.reportValidity()) return;
    const data = this.fields(form);
    if (!await this.confirmAction.ask('Record this payment?')) return;
    this.submit(
      this.api.post('/billing/' + id + '/payments', {
        amount: Number(data['amount']),
        method: data['method'],
      }),
      'Payment recorded.',
      () => form.reset(),
    );
  }

  protected refreshBills() { this.load(this.patient().id, 'Billing'); }

  private load(id: string, mode: CareMode) {
    const observer = { error: () => {this.visitsLoading.set(false);this.message.set('Could not load patient records.');} };
    if(mode==='Patient Reports')return this.api.get<Visit[]>('/visits/'+id).subscribe({...observer,next:v=>this.visits.set(v)});
    if (mode === 'Visits') {
      this.visitsLoading.set(true);
      return this.api.get<Visit[]>('/visits/' + id).subscribe({
        ...observer,
        next: (value) => {this.visits.set(value);this.visitsLoading.set(false);this.visitPage.set(1);},
      });
    }
    if (mode === 'Prescriptions')
      return this.api.get<Prescription[]>('/prescriptions/' + id).subscribe({
        ...observer,
        next: (value) => this.prescriptions.set(value),
      });
    return this.api.get<Bill[]>('/billing/' + id).subscribe({
      ...observer,
      next: (value) => this.bills.set(value),
    });
  }

  private fields(form: HTMLFormElement): Record<string, string> {
    return Object.fromEntries(new FormData(form)) as Record<string, string>;
  }

  private submit(request: ReturnType<ClinicApi['post']>, message: string, after: () => void) {
    if (this.pending()) return;
    const generation = this.generation;
    this.pending.set(true);
    this.message.set('');
    request.subscribe({
      next: () => {
        this.pending.set(false);
        if (generation !== this.generation) return;
        after();
        this.message.set(message);
        this.load(this.patient().id, this.mode());
      },
      error: (error) => {
        this.pending.set(false);
        if (generation !== this.generation) return;
        this.message.set(
          error.error?.error ||
            (error.status === 409
              ? 'This record changed. Reopen it before editing.'
              : 'The record could not be saved.'),
        );
      },
    });
  }
}





