import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Appointment, ClinicApi, Session } from './clinic-api';
import { ClinicCalendar } from './clinic-calendar';
import { CrudModal } from './crud-modal';
import { documentMoney, renderClinicalDocument } from './clinical-pdf';

interface Page<T> { rows: T[]; count: number; page: number }
interface Medicine { id: string; name: string; strength: string; minimumStock: number; available: number }
type StatKey = 'total' | 'available' | 'low' | 'outOfStock' | 'expiring' | 'expired';
interface Receipt { id: string; batch: string; supplier: string; quantity: number; expiry: string; unitCost: number }
interface DispenseRow { id: string; patient: string; medicine: string; quantity: number; dispensed: number; doctorName: string; prescriptionId: string }
interface Supplier { id: string; name: string; contact?: string; mobile?: string; email?: string; address?: string; taxNumber?: string; active: boolean; version: string }
interface Communication { id: string; patient: string; kind: string; openedAt: string; confirmedAt: string | null }

@Component({
  selector: 'clinic-pharmacy',
  imports: [CrudModal, ClinicCalendar],
  templateUrl: './pharmacy.html',
})
export class Pharmacy {
  private readonly api = inject(ClinicApi);
  readonly session = input.required<Session>();
  protected readonly showDispensing = signal(false);
  protected readonly showSuppliers = signal(false);
  protected readonly suppliers = signal<Page<Supplier>>({ rows: [], count: 0, page: 1 });
  protected readonly supplierPicker = signal<Supplier[]>([]);
  protected readonly editingSupplier = signal<Supplier | 'new' | null>(null);
  protected readonly supplierSearch = signal('');
  protected readonly queue = signal<Page<DispenseRow>>({ rows: [], count: 0, page: 1 });
  protected readonly selectedDispense = signal<DispenseRow | null>(null);
  private dispenseRequest = '';
  protected readonly result = signal<Page<Medicine>>({ rows: [], count: 0, page: 1 });
  protected readonly receipts = signal<Page<Receipt>>({ rows: [], count: 0, page: 1 });
  protected readonly modal = signal<'medicine' | 'receipt' | 'history' | null>(null);
  protected readonly medicine = signal<Medicine | null>(null);
  protected readonly status = signal('');
  protected readonly error = signal('');
  protected readonly busy = signal(false);
  protected readonly loading = signal(false);
  protected readonly exporting = signal(false);
  protected readonly stats = signal<Partial<Record<StatKey, number>>>({});
  protected readonly activeFilter = signal<StatKey>('total');
  protected readonly cards: { key: StatKey; label: string; tone: string }[] = [
    { key: 'total', label: 'Total medicines', tone: 'Today' },
    { key: 'available', label: 'Available units', tone: 'Completed' },
    { key: 'low', label: 'Low stock', tone: 'Waiting' },
    { key: 'outOfStock', label: 'Out of stock', tone: 'Scheduled' },
    { key: 'expiring', label: 'Expiring in 30 days', tone: 'In Progress' },
    { key: 'expired', label: 'Expired batches', tone: 'Cancelled' },
  ];
  private timer?: ReturnType<typeof setTimeout>;
  private request = 0;
  private receiptId = '';
  private search = '';

  constructor() { void this.load(); }

  protected async loadDispensing(page = 1) {
    this.showSuppliers.set(false);
    this.showDispensing.set(true);
    this.error.set('');
    try {
      this.queue.set(await firstValueFrom(this.api.get<Page<DispenseRow>>('/pharmacy/dispensing', { page })));
    } catch { this.error.set('Could not load dispensing records.'); }
  }

  protected async findSuppliers(page = 1) {
    this.showDispensing.set(false);
    this.showSuppliers.set(true);
    this.error.set('');
    try {
      this.suppliers.set(await firstValueFrom(this.api.get<Page<Supplier>>('/pharmacy/suppliers',
        { page, search: this.supplierSearch() })));
    } catch { this.error.set('Could not load suppliers.'); }
  }

  protected async searchSupplierPicker(term: string) {
    try {
      const result = await firstValueFrom(this.api.get<Page<Supplier>>('/pharmacy/suppliers', { search: term.trim(), active: 'true' }));
      this.supplierPicker.set(result.rows);
    } catch { this.error.set('Could not load active suppliers.'); }
  }

  protected async saveSupplier(form: HTMLFormElement) {
    const current = this.editingSupplier();
    if (!current || !form.reportValidity() || this.busy()) return;
    const data = Object.fromEntries(new FormData(form));
    const body = { ...data, active: data['active'] === 'on', version: current === 'new' ? null : current.version };
    this.busy.set(true);
    this.error.set('');
    try {
      await firstValueFrom(current === 'new' ? this.api.post('/pharmacy/suppliers', body)
        : this.api.put('/pharmacy/suppliers/' + current.id, body));
      this.editingSupplier.set(null);
      this.status.set('Supplier saved.');
      await this.findSuppliers(this.suppliers().page);
    } catch (e) { this.error.set((e as {error?:{error?:string}}).error?.error ?? 'Could not save the supplier.'); }
    finally { this.busy.set(false); }
  }

  protected openDispense(record: DispenseRow) {
    this.dispenseRequest = crypto.randomUUID();
    this.error.set('');
    this.selectedDispense.set(record);
  }

  protected async dispense(form: HTMLFormElement) {
    const record = this.selectedDispense();
    if (!record || !form.reportValidity() || this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      await firstValueFrom(this.api.post('/pharmacy/dispensing', {
        itemId: record.id, requestId: this.dispenseRequest, quantity: Number(new FormData(form).get('quantity')),
      }));
      this.selectedDispense.set(null);
      this.status.set('Dispensing confirmed. Stock updated.');
      await Promise.all([this.load(this.result().page), this.loadDispensing(this.queue().page)]);
    } catch (e) {
      this.error.set((e as {error?:{error?:string}}).error?.error ?? 'Could not dispense. Refresh the queue before retrying.');
    } finally { this.busy.set(false); }
  }

  protected filter(value: string) {
    clearTimeout(this.timer);
    this.search = value;
    this.timer = setTimeout(() => void this.load(), 300);
  }

  protected async load(page = 1) {
    const request = ++this.request;
    this.loading.set(true);
    try {
      const data = await firstValueFrom(this.api.get<Page<Medicine> & { stats: Record<StatKey, number> }>(
        '/pharmacy/medicines', { page, search: this.search, filter: this.activeFilter() }));
      if (request === this.request) {
        this.result.set(data);
        this.stats.set(data.stats);
      }
    } catch { if (request === this.request) this.error.set('Could not load medicines.'); }
    finally { if (request === this.request) this.loading.set(false); }
  }

  protected open(mode: 'medicine' | 'receipt' | 'history', medicine?: Medicine) {
    this.error.set('');
    this.status.set('');
    this.receiptId = crypto.randomUUID();
    this.medicine.set(medicine ?? null);
    this.modal.set(mode);
    if(mode === 'receipt') void this.searchSupplierPicker('');
    if (mode === 'history') {
      this.receipts.set({ rows: [], count: 0, page: 1 });
      void this.history(1);
    }
  }

  protected async history(page: number) {
    const medicineId = this.medicine()?.id;
    if (!medicineId) return;
    try {
      const data = await firstValueFrom(this.api.get<Page<Receipt>>('/pharmacy/receipts', { medicineId, page }));
      if (medicineId === this.medicine()?.id) this.receipts.set(data);
    } catch { this.error.set('Could not load the receipt history.'); }
  }

  protected async downloadStock() {
    if (this.exporting()) return;
    this.exporting.set(true);
    this.error.set('');
    try {
      const rows = await firstValueFrom(this.api.get<(Receipt & { name: string; strength: string })[]>('/pharmacy/stock-report'));
      const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
      await renderClinicalDocument({
        brand: this.session(), title: 'Pharmacy batch stock', filename: 'Pharmacy-stock-' + day,
        fields: [['As of', day + ' IST'], ['Scope', 'Confirmed receipts by medicine and batch']],
        tables: [{
          columns: ['Medicine', 'Batch', 'Supplier', 'Expiry', 'Stock', 'Unit cost'],
          widths: [48, 21, 32, 26, 16, 30],
          rows: rows.map(row => [row.name + (row.strength ? ' ' + row.strength : ''), row.batch, row.supplier,
            row.expiry, String(row.expiry < day ? 0 : row.quantity), documentMoney(row.unitCost)]),
        }],
      });
    } catch (e) {
      this.error.set((e as {error?:{error?:string}}).error?.error ?? 'Could not generate the stock PDF.');
    } finally { this.exporting.set(false); }
  }

  protected async save(form: HTMLFormElement) {
    if (this.busy() || !form.reportValidity()) return;
    const fields = new FormData(form);
    const newMedicine = this.modal() === 'medicine';
    const payload = newMedicine
      ? { name: fields.get('name'), strength: fields.get('strength'), minimumStock: Number(fields.get('minimumStock')) }
      : { medicineId: this.medicine()?.id, requestId: this.receiptId, batch: fields.get('batch'),
        supplier: fields.get('supplier'), supplierId: fields.get('supplierId') || null, expiry: fields.get('expiry'), quantity: Number(fields.get('quantity')),
        unitCost: Number(fields.get('unitCost')) };
    this.busy.set(true);
    this.error.set('');
    try {
      await firstValueFrom(this.api.post(newMedicine ? '/pharmacy/medicines' : '/pharmacy/receipts', payload));
      this.modal.set(null);
      this.status.set(newMedicine ? 'Medicine added.' : 'Stock receipt recorded.');
      await this.load(this.result().page);
    } catch (e) {
      this.error.set((e as {error?:{error?:string}}).error?.error ?? 'Could not save this record.');
    } finally { this.busy.set(false); }
  }
}

@Component({
  selector: 'clinic-communications',
  templateUrl: './communications.html',
})
export class Communications {
  private readonly api = inject(ClinicApi);
  readonly appointmentId = input('');
  protected readonly appointments = signal<Appointment[]>([]);
  protected readonly selected = signal('');
  protected readonly eligibleAppointments = computed(() => this.appointments()
    .filter(appointment => appointment.status !== 'Completed' && appointment.status !== 'No Show'));
  protected readonly cancellation = computed(() =>
    this.eligibleAppointments().some(appointment => appointment.id === this.selected() && appointment.status === 'Cancelled'));
  protected readonly kind = signal('confirmation');
  protected readonly preview = signal<{ mobile: string; text: string } | null>(null);
  protected readonly history = signal<Page<Communication>>({ rows: [], count: 0, page: 1 });
  protected readonly error = signal('');
  protected readonly consent = signal(false);
  protected readonly busy = signal(false);
  private version = 0;

  constructor() {
    effect(() => {
      const id = this.appointmentId();
      const records = this.appointments();
      if (id && records.length) untracked(() => this.select(id));
    });
    this.api.get<Appointment[]>('/appointments').subscribe({
      next: records => this.appointments.set(records),
      error: () => this.error.set('Could not load appointments.'),
    });
    void this.loadHistory();
  }

  protected select(id: string) {
    const appointment = this.eligibleAppointments().find(row => row.id === id);
    if (id && !appointment) {
      this.selected.set('');
      void this.prepare();
      this.error.set('This appointment is no longer available for WhatsApp messages. Choose an eligible appointment.');
      return;
    }
    this.selected.set(id);
    if (appointment?.status === 'Cancelled') this.kind.set('cancellation');
    else if (this.kind() === 'cancellation') this.kind.set('confirmation');
    void this.prepare();
  }

  protected async prepare() {
    const version = ++this.version;
    this.preview.set(null);
    this.consent.set(false);
    this.error.set('');
    const id = this.selected();
    if (!id) return;
    try {
      const preview = await firstValueFrom(this.api.get<{ mobile: string; text: string }>(
        '/communications/appointments/' + id, { kind: this.kind() }));
      if (version === this.version) this.preview.set(preview);
    } catch {
      if (version === this.version) this.error.set('Check the patient’s registered mobile number and refresh the appointment list if the status changed.');
    }
  }

  protected async openWhatsApp() {
    const preview = this.preview();
    if (!preview || !this.consent() || this.busy()) return;
    const tab = window.open('about:blank', '_blank');
    if (!tab) { this.error.set('Allow popups to open WhatsApp.'); return; }
    tab.opener = null;
    this.busy.set(true);
    this.error.set('');
    try {
      await firstValueFrom(this.api.post('/communications/appointments/' + this.selected() + '/opened',
        { kind: this.kind(), consent: this.consent(), preview }));
      tab.location.replace('https://wa.me/' + preview.mobile + '?text=' + encodeURIComponent(preview.text));
      await this.loadHistory();
    } catch {
      tab.close();
      this.error.set('Could not record the communication. Generate a fresh preview and try again.');
    } finally { this.busy.set(false); }
  }

  protected async confirm(id: string) {
    if (this.busy() || !window.confirm('Confirm that you sent this message in WhatsApp?')) return;
    this.busy.set(true);
    try {
      await firstValueFrom(this.api.post('/communications/history/' + id + '/confirm', {}));
      await this.loadHistory(this.history().page);
    } catch { this.error.set('Could not record the confirmation.'); }
    finally { this.busy.set(false); }
  }

  protected async loadHistory(page = 1) {
    try { this.history.set(await firstValueFrom(this.api.get<Page<Communication>>('/communications/history', { page }))); }
    catch { this.error.set('Could not load communication history.'); }
  }

  protected label(value: string) {
    return value.replace(/^./, character => character.toUpperCase());
  }
}
