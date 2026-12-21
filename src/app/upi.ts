import { NgTemplateOutlet } from '@angular/common';
import { Component, inject, input, output, signal, OnInit, viewChild, ElementRef } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { ClinicApi } from './clinic-api';
import { documentMoney, renderClinicalDocument, type DocumentMode } from './clinical-pdf';

interface Merchant {
  name: string;
  vpa: string;
  mcc: string;
  enabled: boolean;
}
interface Order {
  id: string;
  billId: string | null;
  invoice: string;
  amount: number;
  merchant: string;
  vpa: string;
  status: string;
  utr: string | null;
  verifiedAt: string | null;
}
interface Catalog {
  price: number;
  until: string | null;
  reviewer: boolean;
  enabled: boolean;
  orders: Order[];
}
interface Checkout {
  items?: {description: string; amount: number}[];
  invoice: string;
  amount: number;
  status: string;
  merchant: string;
  vpa: string;
  intent: string | null;
  qr: string | null;
  reference: string;
  clinicLogo?: string | null;
  utr?: string;
  verifiedAt?: string;
}
interface EventRow {
  at: string;
  action: string;
  actor: string;
  evidence: string;
}

@Component({ selector: 'clinic-upi', imports: [FormsModule, NgTemplateOutlet], templateUrl: './upi.html' })
export class UpiPanel implements OnInit {
  readonly settingsSection=input<'all'|'merchant'|'subscription'>('all');
  readonly historyOnly=input(false);
  readonly bill = input('');
  readonly balance = input(0);
  readonly upiStatus = input<'loading' | 'enabled' | 'disabled' | 'error'>('loading');
  readonly token = input('');
  readonly changed = output<void>();
  private api = inject(ClinicApi);
  merchant: Merchant = { name: '', vpa: '', mcc: '', enabled: false };
  catalog = signal<Catalog | null>(null);
  orders = signal<Order[]>([]);
  queue = signal<Order[]>([]);
  audit = signal<EventRow[]>([]);
  selected = signal<Order | null>(null);
  checkout = signal<Checkout | null>(null);
  readonly popupToken = signal('');
  private readonly dialog = viewChild<ElementRef<HTMLDialogElement>>('paymentDialog');
  busy = signal(false);
  message = signal('');
  ready = signal(false);
  amount = 0;
  private requestId = crypto.randomUUID();
  ngOnInit() {
    this.amount = this.balance();
    this.run(async () => {
      await this.load();
      this.ready.set(true);
    });
  }
  private async load() {
    if (this.token()) {
      this.checkout.set(
        await firstValueFrom(this.api.post<Checkout>('/upi/checkout', { token: this.token() })),
      );
      return;
    }
    if (this.bill()) {
      this.orders.set(await firstValueFrom(this.api.get<Order[]>('/upi/bill/' + this.bill())));
      return;
    }
    if(this.settingsSection()!=='subscription')this.merchant = await firstValueFrom(this.api.get<Merchant>('/upi/settings'));
    if(this.settingsSection()==='merchant')return;
    const catalog = await firstValueFrom(this.api.get<Catalog>('/upi/subscriptions'));
    this.catalog.set(catalog);
    this.orders.set(catalog.orders);
    if (catalog.reviewer)
      this.queue.set(await firstValueFrom(this.api.get<Order[]>('/upi/platform-queue')));
  }
  private async run(action: () => Promise<void>) {
    if (this.busy()) return;
    this.busy.set(true);
    this.message.set('');
    try {
      await action();
    } catch (e) {
      const err = e as { status?: number; error?: { error?: string } };
      this.message.set(
        err.error?.error ??
          (err.status === 409
            ? 'Payment changed or reference already used. Refresh and check history.'
            : 'Could not complete this request. Check the link or try again.'),
      );
    } finally {
      this.busy.set(false);
    }
  }
  save() {
    this.run(async () => {
      await firstValueFrom(this.api.put('/upi/settings', this.merchant));
      this.message.set('Merchant settings saved.');
    });
  }
  create() {
    if (this.bill() && this.upiStatus() !== 'enabled') return;
    this.run(async () => {
      const order = await firstValueFrom(
        this.api.post<Order>('/upi/orders', {
          billId: this.bill() || null,
          amount: this.bill() ? this.amount : this.catalog()?.price,
          requestId: this.requestId,
        }),
      );
      this.requestId = crypto.randomUUID();
      await this.load();
      await this.showCheckout(order);
    });
  }
  private async showCheckout(o: Order) {
    const { token } = await firstValueFrom(
      this.api.get<{ token: string }>('/upi/orders/' + o.id + '/link'),
    );
    this.popupToken.set(token);
    this.dialog()?.nativeElement.showModal();
  }
  open(o: Order) {
    this.run(() => this.showCheckout(o));
  }
  closeCheckout() {
    this.popupToken.set('');
    this.refresh();
  }
  history(id: string) {
    this.run(async () =>
      this.audit.set(
        await firstValueFrom(
          this.api.get<EventRow[]>(id ? '/upi/orders/' + id + '/audit' : '/upi/settings/audit'),
        ),
      ),
    );
  }
  submitUtr(utr: string) {
    this.run(async () => {
      await firstValueFrom(this.api.post('/upi/checkout', { token: this.token(), utr }));
      await this.load();
    });
  }
  readonly steps = ['Generate invoice', 'Generate amount-specific UPI QR', 'Pay and submit the bank reference', 'Confirm credit in the receiving bank account', 'Match the transaction to the invoice', 'Update the payment status and balance', 'Issue payment receipt'];
  readonly mobileUpi = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  launch() {
    if (!this.mobileUpi) return;
    const intent = this.checkout()?.intent;
    if (intent?.startsWith('upi://pay?')) location.assign(intent);
  }
  refresh() {
    this.run(() => this.load());
  }
  receipt(mode: DocumentMode) {
    const payment = this.checkout();
    if (payment?.status !== 'Verified') return;
    const date = payment.verifiedAt ? new Intl.DateTimeFormat('en-IN', {
      dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata',
    }).format(new Date(payment.verifiedAt)) + ' IST' : '—';
    return this.run(() => renderClinicalDocument({
      brand: { name: payment.merchant, logo: payment.clinicLogo ?? undefined },
      title: payment.invoice.startsWith('SUB-') ? 'Subscription payment receipt' : 'UPI payment receipt',
      filename: 'Receipt-' + payment.reference,
      fields: [['Receipt number', payment.reference], ['Invoice number', payment.invoice],
        ['Verified on', date], ['Payment method', 'UPI'], ['Merchant UPI ID', payment.vpa],
        ['Bank reference', payment.utr ?? '—'], ['Payment status', 'Verified']],
      tables: [{ columns: ['Invoice item', 'Amount'], widths: [123, 50],
        rows: (payment.items ?? []).map(item => [item.description, documentMoney(item.amount)]) }],
      totals: [['Amount received for this payment', documentMoney(payment.amount)]],
      signature: 'Authorized signature', footer: 'Thank you for your payment.',
    }, mode));
  }
  review(form: HTMLFormElement) {
    this.run(async () => {
      const o = this.selected();
      if (!o) return;
      const data = Object.fromEntries(new FormData(form));
      await firstValueFrom(
        this.api.post('/upi/orders/' + o.id + '/review', {
          ...data,
          statementAmount: Number(data['statementAmount']),
        }),
      );
      this.selected.set(null);
      this.audit.set([]);
      await this.load();
      this.changed.emit();
      this.message.set('Payment history updated.');
    });
  }
}
