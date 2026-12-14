import { PatientHeading } from './clinic-ui';
import { ConfirmAction } from './clinic-confirm';
import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { DentalTreatment } from './dental-treatment';
import { FormsModule } from '@angular/forms';
import { ClinicApi, Patient } from './clinic-api';
import { CrudModal } from './crud-modal';

type Dentition = 'Adult' | 'Primary' | 'Mixed';
interface Finding {
  tooth: number;
  surface: string;
  condition: string;
  notes: string;
}
interface Snapshot {
  id: string;
  dentition: Dentition;
  recordedAt: string;
  findings: Finding[];
}
interface Catalog {
  conditions: string[];
  surfaces: string[];
}
interface History {
  snapshots: Snapshot[];
  count: number;
  page: number;
}

const adult = [
  [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28],
  [48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38],
];
const primary = [
  [55, 54, 53, 52, 51, 61, 62, 63, 64, 65],
  [85, 84, 83, 82, 81, 71, 72, 73, 74, 75],
];

@Component({
  selector: 'clinic-dental-chart',
  imports: [PatientHeading, FormsModule, DentalTreatment,CrudModal],
  templateUrl: './dental-chart.html',
  styleUrl: './dental-chart.scss',
})
export class DentalChart {
  private readonly confirmAction = inject(ConfirmAction);
  private readonly api = inject(ClinicApi);
  readonly patient = input.required<Patient>();
  protected readonly catalog = signal<Catalog | null>(null);
  protected readonly dentition = signal<Dentition>('Adult');
  protected readonly selected = signal<number[]>([]);
  protected readonly findings = signal<Finding[]>([]);
  protected readonly history = signal<History | null>(null);
  protected readonly selectedSnapshot=signal<Snapshot|null>(null);
  protected readonly page = signal(1);
  protected readonly error = signal('');
  protected readonly saving = signal(false);
  protected readonly groups = computed(() => [
    ...(this.dentition() === 'Primary'
      ? []
      : ([
          ['Upper permanent', adult[0]],
          ['Lower permanent', adult[1]],
        ] as const)),
    ...(this.dentition() === 'Adult'
      ? []
      : ([
          ['Upper primary', primary[0]],
          ['Lower primary', primary[1]],
        ] as const)),
  ]);

  constructor() {
    this.api.get<Catalog>('/dental/chart/catalog').subscribe({
      next: (catalog) => this.catalog.set(catalog),
      error: () => this.error.set('Could not load the dental chart catalog.'),
    });
    effect((onCleanup) => {
      const patientId = this.patient().id;
      this.findings.set([]);
      this.selected.set([]);
      this.page.set(1);
      const pending = this.getHistory(patientId, 1);
      onCleanup(() => pending.unsubscribe());
    });
  }

  protected async switchDentition(value: Dentition) {
    if (this.findings().length && !await this.confirmAction.ask('Clear unsaved findings and change dentition?')) return;
    this.dentition.set(value);
    this.findings.set([]);
    this.selected.set([]);
  }

  protected toggleTooth(tooth: number) {
    this.selected.update((selected) =>
      selected.includes(tooth) ? selected.filter((value) => value !== tooth) : [...selected, tooth],
    );
  }

  protected toothHasFinding(tooth: number) {
    return this.findings().some((finding) => finding.tooth === tooth);
  }

  protected addFindings(form: HTMLFormElement) {
    if (!this.selected().length || !form.reportValidity()) return;
    const data = new FormData(form);
    const surface = String(data.get('surface'));
    const condition = String(data.get('condition'));
    const notes = String(data.get('notes'));
    const additions = this.selected().map((tooth) => ({ tooth, surface, condition, notes }));
    this.findings.update((entries) => [
      ...entries.filter(
        (entry) => entry.surface !== surface || !this.selected().includes(entry.tooth),
      ),
      ...additions,
    ]);
    this.selected.set([]);
    form.reset();
  }

  protected removeFinding(tooth: number, surface: string) {
    this.findings.update((entries) =>
      entries.filter((entry) => entry.tooth !== tooth || entry.surface !== surface),
    );
  }

  protected save() {
    if (!this.findings().length || this.saving()) return;
    const id = this.patient().id;
    this.saving.set(true);
    this.error.set('');
    this.api
      .post('/dental/chart/' + id, { dentition: this.dentition(), findings: this.findings() })
      .subscribe({
        next: () => {
          this.saving.set(false);
          if (id !== this.patient().id) return;
          this.findings.set([]);
          this.getHistory(id, 1);
        },
        error: (error) => {
          this.saving.set(false);
          this.error.set(error.error?.error ?? 'Could not save the dental chart.');
        },
      });
  }

  protected goToPage(page: number) {
    this.getHistory(this.patient().id, page);
  }
  protected viewSnapshot(snapshot:Snapshot){this.selectedSnapshot.set(snapshot);}
  protected closeSnapshot(){this.selectedSnapshot.set(null);}
  protected toothNumbers(snapshot:Snapshot){return snapshot.findings.map(f=>f.tooth).join(', ')||'—';}
  protected historyPages(count:number){return Math.max(1,Math.ceil(count/10));}

  private getHistory(id: string, page: number) {
    return this.api.get<History>('/dental/chart/' + id, { page }).subscribe({
      next: (history) => {
        if (id !== this.patient().id) return;
        this.history.set(history);
        this.page.set(history.page);
      },
      error: () => this.error.set('Could not load dental chart history.'),
    });
  }
}
