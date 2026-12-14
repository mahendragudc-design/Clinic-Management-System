import { ClinicCalendar } from './clinic-calendar';
import { Component, effect, inject, input, signal } from '@angular/core';
import { ClinicApi } from './clinic-api';
import { CrudModal } from './crud-modal';

interface ProcedureLine {
  tooth: number;
  procedure: string;
  plannedSessions: number;
  estimate: number;
}
interface Treatment {
  plan: {
    id: string;
    startsOn: string;
    expectedCompletion: string | null;
    notes: string;
    items: ProcedureLine[];
  };
  sessions: { id: string; startsAt: string; status: string; notes: string }[];
}

@Component({
  imports: [ClinicCalendar,CrudModal],
  selector: 'clinic-dental-treatment',
  templateUrl: './dental-treatment.html',
})
export class DentalTreatment {
  private readonly api = inject(ClinicApi);
  readonly patientId = input.required<string>();
  readonly patientName=input('');
  protected readonly treatments = signal<Treatment[]>([]);
  protected readonly procedures = signal<ProcedureLine[]>([]);
  protected readonly pending = signal(false);
  protected readonly message = signal('');
  protected readonly addingPlan=signal(false);
  protected readonly selectedTreatment=signal<Treatment|null>(null);

  constructor() {
    effect((onCleanup) => {
      const id = this.patientId();
      this.procedures.set([]);
      const pending = this.load(id);
      onCleanup(() => pending.unsubscribe());
    });
  }

  protected addProcedure(form: HTMLFormElement) {
    if (!form.reportValidity() || this.procedures().length >= 20) return;
    const data = new FormData(form);
    this.procedures.update((items) => [
      ...items,
      {
        tooth: Number(data.get('tooth')),
        procedure: String(data.get('procedure')),
        plannedSessions: Number(data.get('plannedSessions')),
        estimate: Number(data.get('estimate')),
      },
    ]);
    form.reset();
  }

  protected removeProcedure(index: number) {
    this.procedures.update((items) => items.filter((_, position) => index !== position));
  }

  protected addPlan(form: HTMLFormElement) {
    if (!form.reportValidity() || !this.procedures().length || this.pending()) return;
    const data = new FormData(form);
    this.submit(
      '/dental/treatment-plans/' + this.patientId(),
      {
        startsOn: data.get('startsOn'),
        expectedCompletion: data.get('expectedCompletion') || null,
        notes: data.get('notes'),
        items: this.procedures(),
      },
      'Treatment plan saved.',
      () => {
        this.procedures.set([]);
        form.reset();
        this.addingPlan.set(false);
      },
    );
  }

  protected addSession(planId: string, form: HTMLFormElement) {
    if (!form.reportValidity() || this.pending()) return;
    const data = new FormData(form);
    this.submit(
      '/dental/treatment-plans/' + planId + '/sessions',
      {
        startsAt: String(data.get('startsAt')) + ':00+05:30',
        status: data.get('status'),
        notes: data.get('notes'),
      },
      'Session recorded.',
      () => form.reset(),
    );
  }

  protected time(iso: string) {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso));
  }
  protected viewTreatment(record:Treatment){this.selectedTreatment.set(record);}
  protected closeTreatment(){this.selectedTreatment.set(null);}
  protected planTotal(record:Treatment){return record.plan.items.reduce((sum,item)=>sum+item.estimate,0);}

  private load(id: string) {
    return this.api.get<Treatment[]>('/dental/treatment-plans/' + id).subscribe({
      next: (treatments) => {
        if (id === this.patientId()) this.treatments.set(treatments);
      },
      error: () => this.message.set('Could not load dental treatments.'),
    });
  }

  private submit(path: string, payload: unknown, message: string, after: () => void) {
    const id = this.patientId();
    this.pending.set(true);
    this.message.set('');
    this.api.post(path, payload).subscribe({
      next: () => {
        this.pending.set(false);
        if (id !== this.patientId()) return;
        after();
        this.message.set(message);
        this.load(id);
      },
      error: (error) => {
        this.pending.set(false);
        this.message.set(error.error?.error ?? 'Could not save the dental treatment record.');
      },
    });
  }
}
