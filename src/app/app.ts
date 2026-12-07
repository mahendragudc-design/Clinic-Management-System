import { Component, ElementRef, computed, effect, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';

@Component({
  selector: 'app-root',
  imports: [FormsModule],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  protected readonly page = signal(location.hash.slice(1) || 'Dashboard');
  protected readonly sidebar = signal(false);
  protected readonly query = signal('');
  protected readonly filtered = computed(() => {
    const query = this.query().trim().toLowerCase();
    return query.length > 0 && 'ananya mehta pat-100234 9876543210'.includes(query);
  });
  protected readonly message = signal('');
  protected readonly activeTab = signal('Pregnancy Tracking');
  protected readonly completed = signal(false);
  protected readonly primary = [
    ['⌂', 'Dashboard'],
    ['♙', 'Patients'],
    ['▦', 'Appointments'],
    ['♧', 'Visits'],
    ['℞', 'Prescriptions'],
    ['▤', 'Billing'],
    ['▥', 'Reports'],
  ];
  protected readonly obstetrics = [
    ['♙', 'Pregnancy Tracking'],
    ['♡', 'ANC Checkups'],
    ['▣', 'Sonography / USG Records'],
    ['♙', 'Delivery Records'],
    ['♧', 'Postnatal Care'],
  ];
  protected readonly clinicalPrimary = [
    ...this.primary.slice(0, 5),
    ['♧', 'Follow-ups'],
    ...this.primary.slice(5),
  ];
  protected readonly clinicalObstetrics = [
    ['♙', 'Gynecology Dashboard'],
    ['♧', 'Menstrual History'],
    ['♧', 'Obstetric History'],
    ['♙', 'Pregnancy Registration'],
    ...this.obstetrics.slice(0, 3),
    ['▤', 'Laboratory Investigations'],
    ...this.obstetrics.slice(3),
    ['♙', 'Newborn Records'],
    ['♡', 'Infertility Management'],
  ];
  protected readonly sections = [
    'Overview',
    'Medical History',
    'Visits',
    'Menstrual History',
    'Obstetric History',
    'Pregnancy Tracking',
    'ANC Records',
    'Sonography Reports',
    'Laboratory Reports',
    'Delivery History',
    'Postnatal History',
    'Documents',
    'Payments',
  ];
  protected readonly stats = [
    ['▦', 'Today’s Appointments', '24', '↑ +20% vs yesterday', 'blue'],
    ['♟', 'Today’s Patients', '18', '↑ +12% vs yesterday', 'mint'],
    ['♙', 'Active Pregnancies', '57', '↑ +5% vs last month', 'pink'],
    ['♡', 'ANC Checkups (Today)', '12', '↑ +33% vs yesterday', 'purple'],
    ['▤', 'Pending Payments', '₹ 18,500', '↓ −10% vs last month', 'gold'],
    ['▱', 'Monthly Revenue', '₹ 4,82,000', '↑ +16% vs last month', 'green'],
  ];
  protected readonly appointments = [
    ['09:00 AM', 'Consultation', 'Gynecology', 'Completed'],
    ['09:30 AM', 'ANC Checkup', 'Obstetrics', 'In Progress'],
    ['10:00 AM', 'General Consultation', 'General Medicine', 'Waiting'],
    ['10:30 AM', 'Pregnancy Follow-up', 'Obstetrics', 'Scheduled'],
    ['11:00 AM', 'Consultation', 'Gynecology', 'Scheduled'],
  ];
  protected readonly followups = [
    ['Feb 02, 2025', 'ANC Follow-up', 'Pregnancy', '8'],
    ['Feb 03, 2025', 'Sonography Review', 'Investigation', '5'],
    ['Feb 04, 2025', 'Postnatal Follow-up', 'Postnatal Care', '3'],
    ['Feb 05, 2025', 'Infertility Follow-up', 'Infertility', '4'],
    ['Feb 07, 2025', 'Routine Follow-up', 'Gynecology', '6'],
  ];
  protected readonly workflow = [
    ['♙', 'Patient Registration', '05 Oct 2024'],
    ['♧', 'Gynecology Consultation', '05 Oct 2024'],
    ['▤', 'Pregnancy Registration', '10 Oct 2024'],
    ['▦', 'Pregnancy Tracking', 'Ongoing'],
    ['♡', 'ANC Checkups', '3 / 4 Completed'],
    ['▣', 'Sonography & Lab Reports', '2 Reports'],
    ['▱', 'Delivery Management', 'Planned'],
    ['♧', 'Newborn Management', 'Pending'],
    ['♡', 'Postnatal Care', 'Pending'],
  ];
  protected readonly indicators = [
    ['▦', 'LMP', '03 Aug 2024', ''],
    ['□', 'EDD', '10 May 2025', ''],
    ['♙', 'Gestational Age', '28 Weeks 3 Days', ''],
    ['▱', 'Trimester', 'Third Trimester', ''],
    ['⚠', 'Risk Classification', 'Moderate Risk', 'risk'],
    ['▦', 'Next ANC Date', '28 Feb 2025', 'next'],
  ];
  protected readonly summary = [
    ['Pregnancy ID', 'PRG-000458'],
    ['Registration Date', '10 Oct 2024'],
    ['Current GA', '28 Weeks 3 Days'],
    ['Estimated Delivery Date (EDD)', '10 May 2025'],
    ['Pregnancy Type', 'Single Pregnancy'],
    ['Gravida / Para', 'G2 P1 A0 L1'],
    ['Previous Delivery', '15 Mar 2022 (NVD)'],
    ['Risk Factors', 'Mild Anemia'],
    ['Assigned Doctor', 'Dr. Priya Sharma'],
  ];
  protected readonly visit = signal(this.readVisit());
  protected readonly pregnancy = computed(() =>
    ['Pregnancy Tracking', 'Patients', 'ANC Checkups'].includes(this.page()),
  );

  private readonly trend = viewChild<ElementRef<HTMLCanvasElement>>('trend');

  constructor() {
    effect(() => {
      const canvas = this.trend()?.nativeElement;
      if (canvas) this.drawTrend(canvas);
    });
    addEventListener('hashchange', () =>
      this.page.set(decodeURIComponent(location.hash.slice(1)) || 'Dashboard'),
    );
    this.page.set(decodeURIComponent(location.hash.slice(1)) || 'Dashboard');
    this.completed.set(localStorage.getItem('clinic-demo-visit-status') === 'complete');
  }

  protected toggleSidebar(): void {
    this.sidebar.update((open) => !open);
  }

  protected navigate(page: string): void {
    this.page.set(page);
    this.sidebar.set(false);
    this.query.set('');
    this.message.set('');
    this.activeTab.set('Pregnancy Tracking');
    location.hash = encodeURIComponent(page);
  }

  protected setField(key: string, value: string | boolean): void {
    this.visit.update((visit) => ({ ...visit, [key]: value }));
  }

  protected save(form: HTMLFormElement, complete: boolean): void {
    if (complete && !form.reportValidity()) return;
    localStorage.setItem('clinic-demo-visit', JSON.stringify(this.visit()));
    localStorage.setItem('clinic-demo-visit-status', complete ? 'complete' : 'draft');
    this.completed.set(complete);
    this.message.set(
      complete ? 'Demo visit completed on this device.' : 'Demo draft saved on this device.',
    );
  }

  protected drawTrend(canvas: HTMLCanvasElement): void {
    const context = canvas.getContext('2d');
    if (!context) return;
    const width = canvas.width;
    const height = canvas.height;
    const left = 37;
    const right = width - 14;
    const bottom = height - 28;
    const top = 10;
    context.font = '12px system-ui';
    context.fillStyle = '#233655';
    for (let tick = 0; tick <= 30; tick += 5) {
      const y = bottom - (tick / 30) * (bottom - top);
      context.strokeStyle = '#dee7f1';
      context.beginPath();
      context.moveTo(left, y);
      context.lineTo(right, y);
      context.stroke();
      context.fillText(String(tick), 8, y + 4);
    }
    const point = (index: number, value: number) =>
      [left + (index * (right - left)) / 13, bottom - (value / 30) * (bottom - top)] as const;
    for (let index = 0; index < 14; index += 2) {
      context.fillText('Jan ' + (18 + index), point(index, 0)[0] - 14, bottom + 20);
    }
    const series = [
      {
        values: [14, 16, 14, 17, 15, 16, 18, 15, 19, 16, 18, 21, 19, 23],
        color: '#087cf2',
        fill: '#087cf222',
      },
      {
        values: [8, 10, 8, 11, 10, 11, 12, 10, 13, 10, 12, 14, 11, 15],
        color: '#08aeaf',
        fill: '#08aeaf33',
      },
    ];
    for (const trace of series) {
      const points = trace.values.map((value, index) => point(index, value));
      context.beginPath();
      points.forEach(([x, y], index) => (index ? context.lineTo(x, y) : context.moveTo(x, y)));
      context.strokeStyle = trace.color;
      context.lineWidth = 3;
      context.stroke();
      context.lineTo(right, bottom);
      context.lineTo(left, bottom);
      context.closePath();
      context.fillStyle = trace.fill;
      context.fill();
      context.fillStyle = trace.color;
      for (const [x, y] of points) {
        context.beginPath();
        context.arc(x, y, 4, 0, 2 * Math.PI);
        context.fill();
      }
    }
  }

  private readVisit(): Record<string, string | boolean> {
    const defaults = {
      type: 'ANC Checkup',
      date: '2025-02-18',
      complaints: 'Routine ANC checkup, no major complaints.',
      weight: '62.5',
      bp: '110 / 70',
      pulse: '82',
      temperature: '36.9',
      hb: '10.8',
      protein: 'Negative',
      sugar: 'Negative',
      fetal: 'Fetal Heart Rate: 144 bpm, Fetal Movements: Present.',
      exam: 'Uterus corresponding to gestational age, no tenderness, no edema.',
      diagnosis: 'Normal Antenatal Checkup (Z34.9)',
      advice: 'Continue iron and calcium. Adequate rest, balanced diet, hydration.',
      next: '2025-02-28',
      risk: false,
    };
    try {
      return { ...defaults, ...JSON.parse(localStorage.getItem('clinic-demo-visit') || '{}') };
    } catch {
      return defaults;
    }
  }
}
