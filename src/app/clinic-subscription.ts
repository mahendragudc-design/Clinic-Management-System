import { Component, computed, inject, input, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ClinicApi, LicenseStatus } from './clinic-api';

interface ClinicRow extends LicenseStatus {
  id: string;
  name: string;
  revenue: number;
  monthlyRevenue: number;
  administrator?: { displayName: string; email: string; phoneNumber?: string };
}
interface AuditRow {
  id: number; at: string; action: string; amount: number; method?: string; reference?: string; remarks?: string;
}
interface Configuration {
  supportName: string; supportMobile: string;
  monthly: number | null; twoMonths: number | null; halfYearly: number | null;
  yearly: number | null; custom: number | null;
}

@Component({
  selector: 'clinic-subscription-admin',
  imports: [DatePipe, FormsModule],
  template: `
    <header><div><small>PLATFORM ADMINISTRATION</small><h1>Subscription Management</h1></div><button (click)="refresh()">Refresh</button></header>
    <div class="cards">
      @for (card of cards; track card.label) {
        <button [class.active]="filter() === card.label" (click)="filter.set(card.label); page.set(0)">
          <strong>{{ count(card.label) }}</strong>{{card.label}}
        </button>
      }
      <button (click)="filter.set('Paid This Month'); page.set(0)"><strong>₹{{revenue().monthly}}</strong>Monthly Subscription Revenue</button>
      <button (click)="filter.set('Paid'); page.set(0)"><strong>₹{{revenue().total}}</strong>Total Subscription Revenue</button>
    </div>
    @if(config(); as settings) {
      <details><summary>Plan prices and renewal support</summary>
        <form (submit)="$event.preventDefault(); saveConfiguration(settings, configForm)" #configForm>
          <label>Support name *<input name="supportName" required maxlength="100" [(ngModel)]="settings.supportName"></label>
          <label>Support mobile *<input name="supportMobile" type="tel" required [(ngModel)]="settings.supportMobile"></label>
          @for(field of priceFields; track field.key){
            <label>{{field.label}} (₹)<input [name]="field.key" type="number" min="0" step="0.01" [(ngModel)]="settings[field.key]"></label>
          }
          <button class="primary">Save configuration</button>
        </form>
      </details>
    }
    <section>
      <div class="toolbar">
        <input aria-label="Search clinics" placeholder="Search clinic, administrator, email or phone" [ngModel]="query()" (ngModelChange)="query.set($event); page.set(0)">
        <select aria-label="Status filter" [ngModel]="filter()" (ngModelChange)="filter.set($event); page.set(0)">
          @for (choice of filters; track choice) { <option>{{choice}}</option> }
        </select>
        <select aria-label="Sort by" [ngModel]="sort()" (ngModelChange)="sort.set($event); page.set(0)">
          <option value="name">Clinic name</option><option value="expiry">Expiry date</option>
        </select>
      </div>
      <div class="table-scroll"><table>
        <thead><tr><th>Clinic</th><th>Administrator</th><th>Registered</th><th>Plan</th><th>Starts</th><th>Expires</th><th>Days left</th><th>Payment</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>
          @for (row of shown(); track row.id) {
            <tr><td><b>{{row.name}}</b></td><td>{{row.administrator?.displayName}}<br>{{row.administrator?.email}}<br>{{row.administrator?.phoneNumber}}</td>
            <td>{{row.license?.registered | date:'mediumDate':'+0530'}}</td><td>{{row.license?.plan || '—'}}</td>
            <td>{{row.license?.start | date:'mediumDate':'+0530'}}</td><td>{{row.license?.end | date:'mediumDate':'+0530'}}</td>
            <td>{{row.days ?? '—'}}</td><td>{{row.license ? ('₹' + row.license.paid + ' / ₹' + row.license.amount) : '—'}}</td>
            <td><span class="state" [attr.data-state]="row.status">{{row.status}}</span></td>
            <td><button (click)="open(row)">Manage</button> <button (click)="history(row)">History</button></td></tr>
          } @empty { <tr><td colspan="10">No clinics match these filters.</td></tr> }
        </tbody>
      </table></div>
      <div class="toolbar">
        <span>{{visible().length}} clinics</span>
        <select aria-label="Rows per page" [ngModel]="size()" (ngModelChange)="size.set(+$event); page.set(0)"><option>10</option><option>25</option><option>50</option></select>
        <button [disabled]="page() === 0" (click)="page.set(page()-1)">Previous</button>
        <button [disabled]="(page()+1)*size() >= visible().length" (click)="page.set(page()+1)">Next</button>
      </div>
    </section>
    <p role="status">{{message()}}</p>
    @if (selected(); as clinic) {
      <div class="backdrop"><section class="dialog" role="dialog" aria-modal="true" aria-labelledby="sub-dialog">
        <h2 id="sub-dialog">{{mode() === 'history' ? 'Subscription History' : 'Update Clinic Subscription'}}</h2>
        <p>{{clinic.name}}</p>
        @if(mode() === 'history'){
          <ul>@for(item of events(); track item.id){
            <li>{{item.at | date:'medium':'+0530'}} · {{item.action}} {{item.amount ? '· ₹'+item.amount : ''}} {{item.method}} {{item.reference}} {{item.remarks}}</li>
          } @empty { <li>No subscription history.</li> }</ul>
          <button (click)="selected.set(null)">Close</button>
        } @else {
          <form (submit)="$event.preventDefault(); save(form)" #form>
            <label>Action *<select name="action" [(ngModel)]="action">
              @if(clinic.status === 'Pending Approval'){ <option value="approve">Approve and activate 30-day trial</option><option value="reject">Reject clinic</option> }
              <option value="assign">Assign or update plan</option><option value="renew">Renew subscription</option>
              <option value="payment">Record payment</option><option value="suspend">Suspend access</option>
              <option value="reactivate">Reactivate access</option>
            </select></label>
            @if(action === 'assign' || action === 'renew'){
              <label>Plan *<select name="plan" [(ngModel)]="plan" (ngModelChange)="choosePlan($event)">
                @for(item of plans; track item) { <option>{{item}}</option> }
              </select></label>
              <label>Start date (India time)<input name="start" type="date" [(ngModel)]="start"></label>
              @if(plan === 'Custom') {<label>Exclusive expiry date *<input name="end" type="date" required></label>}
              @else {<p>{{expiryPreview(clinic)}}</p>}
              <label><input name="repeat" type="checkbox"> Authorize repeat trial</label>
            }
            @if(action === 'assign' || action === 'renew' || action === 'payment') {
              <label>Amount (₹) *<input name="amount" type="number" min="0" step="0.01" required [(ngModel)]="amount"></label>
            }
            @if(action === 'payment') {
              <label>Payment method *<select name="method"><option>Cash</option><option>UPI</option><option>Bank Transfer</option><option>Other</option></select></label>
              <label>Confirmed transaction reference<input name="reference" maxlength="100"></label>
            }
            <label>Remarks<textarea name="remarks" maxlength="500"></textarea></label>
            <p role="status">{{message()}}</p>
            <div class="toolbar"><button type="button" (click)="selected.set(null)">Cancel</button><button class="primary" [disabled]="busy()">Save</button></div>
          </form>
        }
      </section></div>
    }
  `,
  styles: `
    :host{display:block;max-width:1550px;margin:auto;padding:clamp(1rem,3vw,3rem);color:#122b45}
    header,.toolbar{display:flex;gap:.75rem;align-items:center;flex-wrap:wrap} header{justify-content:space-between}
    small{color:#087b81;letter-spacing:.12em;font-weight:800} h1{margin:.3rem 0 1rem}
    .cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:.75rem;margin:1rem 0}
    .cards button{display:grid;gap:.35rem;text-align:left;background:#e8f5fb;color:#064d8c;padding:1rem}
    .cards button:nth-child(3n+2){background:#e8f8f0;color:#116949}
    .cards button:nth-child(3n){background:#fff2dd;color:#84490b}
    .cards button.active{outline:2px solid #00868b} .cards strong{font-size:1.55rem}
    section,details{padding:1rem;background:white;border:1px solid #dce7ed;border-radius:14px}
    details{margin-bottom:1rem} summary{cursor:pointer;font-weight:650} details form{margin-top:1rem;grid-template-columns:repeat(auto-fit,minmax(12rem,1fr))}
    .toolbar{margin:.5rem 0 1rem} .toolbar input{flex:1;min-width:min(14rem,100%)}
    .table-scroll{overflow:auto} table{width:100%;min-width:930px;border-collapse:collapse;font-size:.9rem}
    th,td{text-align:left;padding:.7rem;border-bottom:1px solid #e8eef1} th{background:#edf6f7}
    button,input,select,textarea{font:inherit;border:1px solid #c8d9e2;background:white;color:#13334d;border-radius:8px;padding:.55rem .8rem}
    button{cursor:pointer} button:disabled{opacity:.5;cursor:default} .primary{background:#007e84;color:white}
    .state{display:inline-block;background:#e6f3f7;border-radius:20px;padding:.28rem .6rem;white-space:nowrap}
    .state[data-state=Expired],.state[data-state=Suspended]{background:#fee8e9;color:#9c2536}
    .backdrop{position:fixed;inset:0;z-index:20;display:grid;place-items:center;background:#06203e80;padding:1rem}
    .dialog{width:min(100%,36rem);max-height:90dvh;overflow:auto;box-shadow:0 20px 60px #06203e45}
    form,label{display:grid;gap:.5rem} form{gap:.8rem} input[type=checkbox]{justify-self:start}
  `
})
export class SubscriptionAdmin {
  private readonly api = inject(ClinicApi);
  readonly rows = signal<ClinicRow[]>([]);
  readonly selected = signal<ClinicRow | null>(null);
  readonly events = signal<AuditRow[]>([]);
  readonly mode = signal('manage');
  readonly query = signal('');
  readonly filter = signal('Total Registered Clinics');
  readonly sort = signal('name');
  readonly page = signal(0);
  readonly size = signal(10);
  readonly message = signal('');
  readonly busy = signal(false);
  readonly config = signal<Configuration | null>(null);
  readonly revenue = computed(() => this.rows().reduce((totals,row)=>({
    monthly:totals.monthly+row.monthlyRevenue,total:totals.total+row.revenue
  }),{monthly:0,total:0}));
  readonly priceFields = [
    {key:'monthly',label:'Monthly'},{key:'twoMonths',label:'Two Months'},
    {key:'halfYearly',label:'Half Yearly'},{key:'yearly',label:'Yearly'},{key:'custom',label:'Custom'}
  ] as const;
  readonly plans = ['Trial', 'Monthly', 'Two Months', 'Half Yearly', 'Yearly', 'Custom'];
  readonly cards = ['Total Registered Clinics', 'Pending Approvals', 'Active Trials', 'Active Subscriptions', 'Expiring Within 15 Days', 'Expiring Within 7 Days', 'Expired Clinics', 'Suspended Clinics'].map(label => ({label}));
  readonly filters = [...this.cards.map(card => card.label),'Paid This Month','Paid'];
  action = 'assign';
  plan = 'Monthly';
  amount = 499;
  start = '';
  private requestId = '';

  readonly visible = computed(() => {
    const term = this.query().trim().toLowerCase();
    return this.rows().filter(row => this.matches(row, this.filter()) &&
      [row.name, row.administrator?.displayName, row.administrator?.email, row.administrator?.phoneNumber]
        .some(value => value?.toLowerCase().includes(term)))
      .sort((a,b) => this.sort() === 'expiry'
        ? (a.license?.end ?? '9999').localeCompare(b.license?.end ?? '9999')
        : a.name.localeCompare(b.name));
  });
  readonly shown = computed(() => this.visible().slice(this.page()*this.size(), (this.page()+1)*this.size()));

  constructor() {
    this.refresh();
    this.api.get<Configuration>('/platform/configuration').subscribe({
      next: value=>this.config.set(value), error:()=>this.message.set('Unable to load subscription configuration.')
    });
  }
  refresh() {
    this.api.get<ClinicRow[]>('/platform/clinics').subscribe({
      next: rows => this.rows.set(rows),
      error: () => this.message.set('Unable to load clinics.')
    });
  }
  saveConfiguration(settings: Configuration, form:HTMLFormElement) {
    if (!form.reportValidity()) return;
    this.api.put<Configuration>('/platform/configuration',settings).subscribe({
      next:value=>{this.config.set(value);this.message.set('Configuration saved.');},
      error:e=>this.message.set(e.error?.error || 'Unable to save subscription configuration.')
    });
  }
  count(label: string) { return this.rows().filter(row => this.matches(row,label)).length; }
  private matches(row: ClinicRow, label: string) {
    switch(label) {
      case 'Pending Approvals': return row.status === 'Pending Approval';
      case 'Active Trials': return row.license?.plan === 'Trial' && ['Trial Active','Expiring Soon'].includes(row.status);
      case 'Active Subscriptions': return row.license?.plan !== 'Trial' && ['Active','Expiring Soon'].includes(row.status);
      case 'Expiring Within 15 Days': return row.status === 'Expiring Soon';
      case 'Expiring Within 7 Days': return row.status === 'Expiring Soon' && (row.days ?? 16) <= 7;
      case 'Expired Clinics': return row.status === 'Expired';
      case 'Suspended Clinics': return row.status === 'Suspended';
      case 'Paid': return row.revenue > 0;
      case 'Paid This Month': return row.monthlyRevenue > 0;
      default: return true;
    }
  }
  choosePlan(value: string) {
    const price = this.priceFields.find(field=>field.label === value);
    this.amount = price ? this.config()?.[price.key] ?? 0 : 0;
  }
  expiryPreview(clinic: ClinicRow) {
    const renewal = this.action === 'renew' && clinic.license?.end && new Date(clinic.license.end).getTime() > Date.now();
    const base = this.start || (renewal ? new Date(new Date(clinic.license!.end!).getTime() + 19800000).toISOString().slice(0,10) : new Date(Date.now()+19800000).toISOString().slice(0,10));
    const date = new Date(base + 'T00:00:00Z');
    if (this.plan === 'Trial') date.setUTCDate(date.getUTCDate()+30);
    else {
      const day = date.getUTCDate();
      const months = this.plan === 'Monthly' ? 1 : this.plan === 'Two Months' ? 2 : this.plan === 'Half Yearly' ? 6 : 12;
      date.setUTCDate(1);
      date.setUTCMonth(date.getUTCMonth()+months);
      date.setUTCDate(Math.min(day,new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,0)).getUTCDate()));
    }
    return 'Estimated expiry: ' + date.toISOString().slice(0,10);
  }
  open(row: ClinicRow) {
    this.selected.set(row); this.mode.set('manage'); this.message.set('');
    this.action = row.status === 'Pending Approval' ? 'approve' : 'assign';
    this.plan = 'Monthly'; this.choosePlan(this.plan); this.start = ''; this.requestId = crypto.randomUUID();
  }
  history(row: ClinicRow) {
    this.selected.set(row); this.mode.set('history'); this.events.set([]);
    this.api.get<AuditRow[]>('/platform/clinics/'+row.id+'/history').subscribe({next: rows=>this.events.set(rows),
      error:()=>this.message.set('Unable to load subscription history.')});
  }
  save(form: HTMLFormElement) {
    const row = this.selected();
    if (!row || this.busy() || !form.reportValidity()) return;
    const f = new FormData(form);
    const toDate = (value: FormDataEntryValue | null) => value ? value + 'T00:00:00+05:30' : null;
    this.busy.set(true);
    this.api.post('/platform/clinics/'+row.id, {requestId:this.requestId, action:this.action, plan:this.plan,
      start:toDate(f.get('start')), end:toDate(f.get('end')), amount:Number(f.get('amount') ?? 0),
      remarks:f.get('remarks'), allowRepeatTrial:f.has('repeat'), method:f.get('method'), reference:f.get('reference')}).subscribe({
        next:()=>{this.busy.set(false);this.selected.set(null);this.message.set('Subscription saved.');this.refresh();},
        error:e=>{this.busy.set(false);this.message.set(e.error?.error || 'Unable to save this subscription.');}
      });
  }
}

@Component({
  selector: 'clinic-subscription-status',
  imports: [DatePipe],
  template: `
    <section [class.urgent]="(details().days ?? 16) <= 3" [class.warning]="(details().days ?? 16) <= 7">
      <small>CLINIC SUBSCRIPTION</small>
      <h1>{{title()}}</h1><p>{{name()}}</p>
      @if(details().days !== null && details().status === 'Expiring Soon'){<strong>{{details().days}} days remaining</strong>}
      @if(details().status === 'Pending Approval'){<p>Super Admin approval is required before clinical access is enabled.</p>}
      @if(details().status === 'Expired' || details().status === 'Suspended'){<p>Contact renewal support to restore access to your clinic workspace.</p>}
      <dl><dt>Status</dt><dd>{{details().status}}</dd><dt>Plan</dt><dd>{{details().license?.plan || '—'}}</dd>
      <dt>Start date</dt><dd>{{(details().license?.start | date:'medium':'+0530') || '—'}}</dd>
      <dt>Expiry date</dt><dd>{{(details().license?.end | date:'medium':'+0530') || '—'}}</dd>
      @if(details().license; as license){<dt>Subscription amount</dt><dd>₹{{license.amount}}</dd><dt>Amount paid</dt><dd>₹{{license.paid}}</dd>}</dl>
      @if(showHistory()){
        <button (click)="loadHistory()">View renewal history</button>
        @if(historyRows(); as rows) {
          <ul>@for(row of rows; track row.id){<li>{{row.at | date:'mediumDate':'+0530'}} · {{row.action}} {{row.amount ? '· ₹'+row.amount : ''}}</li>}
          @empty {<li>No subscription history.</li>}</ul>
        }
        @if(historyError()){<p role="alert">Unable to load subscription history.</p>}
      }
      <p>{{details().supportName || 'Mahendra Patel'}} · <a [href]="'tel:'+mobile()">{{mobile()}}</a></p>
      <a class="renew" [href]="whatsapp()" target="_blank" rel="noopener noreferrer">Renew via WhatsApp</a>
    </section>
  `,
  styles: `
    section{width:min(100%,36rem);margin:auto;padding:clamp(1rem,4vw,2.5rem);background:white;border:1px solid #cde7ea;border-radius:16px;color:#102a43;text-align:center}
    .warning{border-color:#efbc70}.urgent{border-color:#e5999e} small,strong{color:#007f86;font-weight:800}
    .warning strong{color:#9a5207}.urgent strong{color:#a32938} dl{display:grid;grid-template-columns:1fr 1fr;gap:.5rem;text-align:left}dd{margin:0;font-weight:600}
    .renew{display:inline-block;background:#087f57;color:white;border-radius:8px;padding:.7rem 1rem;text-decoration:none}
  `
})
export class SubscriptionStatusCard {
  readonly details = input.required<LicenseStatus>();
  readonly name = input.required<string>();
  readonly showHistory = input(false);
  readonly historyRows = signal<AuditRow[] | null>(null);
  readonly historyError = signal(false);
  private readonly api = inject(ClinicApi);
  loadHistory() {
    this.historyError.set(false);
    this.api.get<AuditRow[]>('/subscription/history').subscribe({
      next: rows=>this.historyRows.set(rows),error:()=>this.historyError.set(true)
    });
  }
  readonly title = computed(() => {
    switch (this.details().status) {
      case 'Expired': return 'Your Subscription Has Expired';
      case 'Expiring Soon': return 'Subscription Expiring Soon!';
      default: return this.details().status;
    }
  });
  readonly mobile = computed(() => this.details().supportMobile || '+916353963044');
  readonly whatsapp = computed(() => 'https://wa.me/'+this.mobile().replace(/\D/g,'')+'?text=' + encodeURIComponent(
    'Hello, I would like to renew the Clinic Management System subscription for '+this.name()+
    '. Current plan: '+(this.details().license?.plan || 'Unassigned')+'.'));
}
