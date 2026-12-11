import {CrudModal} from './crud-modal';
import {downloadClinicalPdf} from './clinical-pdf';
import { ReportDirectory } from './report-directory';
import { PatientHeading } from './clinic-ui';
import { ConfirmAction } from './clinic-confirm';
import { ClinicCalendar } from './clinic-calendar';
import { Component, effect, inject, input, signal } from '@angular/core';
import { UpiPanel } from './upi';
import { ClinicApi, Patient } from './clinic-api';

export type CareMode = 'Visits' | 'Prescriptions' | 'Patient Reports' | 'Billing';
interface Visit {
  id?: string;
  version?: string;
  date: string;
  appointmentId?:string;fee?:number;
  complaints: string;
  medicalHistory?: string;
  doctorNotes?: string;
  bloodPressure?: string;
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
  imports: [CrudModal,ReportDirectory,PatientHeading, ClinicCalendar, UpiPanel],
  templateUrl: './patient-care.html',
})
export class PatientCare {
  private readonly confirmAction = inject(ConfirmAction);
  private readonly api = inject(ClinicApi);
  readonly patient = input.required<Patient>();
  readonly mode = input.required<CareMode>();
  readonly clinicName = input.required<string>();
  protected readonly slots=signal<{id:string;startsAt:string;type:string}[]>([]);
  protected readonly revisionLines=signal<{at:string;actor:string;action:string;previousRecord?:string}[]>([]);
  protected readonly revisionId=signal('');
  protected loadRevisions(id:string){this.revisionId.set(id);this.revisionLines.set([]);this.api.get<ReturnType<typeof this.revisionLines>>('/visits/'+this.patient().id+'/'+id+'/revisions').subscribe({next:r=>{if(this.revisionId()===id)this.revisionLines.set(r);},error:()=>this.message.set('Could not load revisions.')});}
  protected readonly visits = signal<Visit[]>([]);
  protected readonly edit = signal(blankVisit());
  protected readonly composing=signal(false);
  protected editLine=-1;
  protected editMedicine(i:number,form:HTMLFormElement){const item=this.medicines()[i];for(const [key,val] of Object.entries(item)){const field=form.elements.namedItem(key) as HTMLInputElement|null;if(field){if(field.type==='checkbox')field.checked=!!val;else field.value=String(val);}}this.editLine=i;}
  protected async closeComposer(){if(this.medicines().length&&!await this.confirmAction.ask('Discard this prescription draft?'))return;this.medicines.set([]);this.editLine=-1;this.composing.set(false);}
  protected readonly medicines = signal<Medicine[]>([]);
  protected readonly prescriptions = signal<Prescription[]>([]);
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
      onCleanup(() => pending.unsubscribe());
    });
  }

  protected saveVisit(form: HTMLFormElement, completed: boolean) {
    if (this.pending() || !form.reportValidity()) return;
    const record = this.edit();
    const fields = this.fields(form);
    const payload = {
      ...fields, appointmentId:fields['appointmentId']||null, fee:Number(fields['fee']||0),
      followUp: fields['followUp'] || null,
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
      },
    );
  }

  protected addMedicine(form: HTMLFormElement) {
    if (!form.reportValidity() || (this.editLine<0 && this.medicines().length >= 30)) return;
    const data = this.fields(form);
    this.medicines.update((items) => [
      ...(this.editLine<0?items:items.slice(0,this.editLine)),
      {
        quantity:Number(data['quantity']),unitPrice:Number(data['unitPrice']),discount:Number(data['discount']),supplied:data['supplied']==='on',medicine:data['medicine'],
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

  protected medicineSlip(r:Prescription,mode:'download'|'view'|'print'){
    const p=this.patient(),items=r.items.filter(i=>i.supplied);
    return downloadClinicalPdf(this.clinicName(),'Medicine slip',[p.firstName+' '+p.lastName+' · '+p.number,r.issuedAt.slice(0,10)+' · '+r.doctorName,
      ...items.map(i=>i.medicine+' '+i.strength+' | '+i.quantity+' x INR '+i.unitPrice+' | Discount INR '+i.discount+' | INR '+i.total),
      'Total supplied: INR '+items.reduce((sum,i)=>sum+(i.total??0),0).toFixed(2)],'Medicine-'+r.id,mode);
  }
  protected downloadPrescription(r:Prescription){const p=this.patient();return downloadClinicalPdf(this.clinicName(),'Prescription',[p.firstName+' '+p.lastName+' · '+p.number,r.issuedAt.slice(0,10)+' · '+r.doctorName,...r.items.map(i=>[i.medicine,i.strength,i.dosage,i.frequency,i.duration,i.instructions,'Qty '+i.quantity,'INR '+i.total].join(' | ')),'Doctor signature __________________'],'Prescription-'+r.id);}
  protected printPrescription(id: string) {
    this.print.set(id);
    setTimeout(() => window.print(), 0);
  }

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
    const observer = { error: () => this.message.set('Could not load patient records.') };
    if(mode==='Patient Reports')return this.api.get<Visit[]>('/visits/'+id).subscribe({...observer,next:v=>this.visits.set(v)});
    if (mode === 'Visits')
      return this.api.get<Visit[]>('/visits/' + id).subscribe({
        ...observer,
        next: (value) => this.visits.set(value),
      });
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
