import { Component, computed, inject, input, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ClinicApi, LicenseStatus } from './clinic-api';
import { ClinicCalendar } from './clinic-calendar';
import { CrudModal } from './crud-modal';
import { ClinicConfirm } from './clinic-confirm';
import { ClinicIcon, DisplayPreferences } from './clinic-ui';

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
  imports: [DatePipe, FormsModule, ClinicCalendar, CrudModal, ClinicConfirm, ClinicIcon],
  template: `
    <clinic-confirm/>
    <header class="platform-heading"><div><small>PLATFORM ADMINISTRATION</small><h1>Subscription Management</h1></div><button (click)="toggleTheme()" aria-label="Toggle color theme"><clinic-icon name="moon"/></button><button (click)="refresh()">Refresh</button></header>
    <div class="cards">
      @for (card of cards; track card.label) {
        <button [class.active]="filter() === card.label" (click)="filter.set(card.label); page.set(0)">
          <clinic-icon [name]="card.icon"/><strong>{{ count(card.label) }}</strong>{{card.label}}
        </button>
      }
      <button (click)="filter.set('Paid This Month'); page.set(0)"><strong>₹{{revenue().monthly}}</strong>Monthly Subscription Revenue</button>
      <button (click)="filter.set('Paid'); page.set(0)"><strong>₹{{revenue().total}}</strong>Total Subscription Revenue</button>
    </div>
    @if(config(); as settings) {
      <section class="configuration"><button type="button" class="config-toggle" [attr.aria-expanded]="configOpen()" (click)="configOpen.set(!configOpen())"><clinic-icon name="Settings"/> Plan prices and renewal support</button>
        @if(configOpen()){
        <form (submit)="$event.preventDefault(); saveConfiguration(settings, configForm)" #configForm>
          <label>Support name *<input name="supportName" required maxlength="100" [(ngModel)]="settings.supportName"></label>
          <label>Support mobile *<input name="supportMobile" type="tel" required [(ngModel)]="settings.supportMobile"></label>
          @for(field of priceFields; track field.key){
            <label>{{field.label}} (₹)<input [name]="field.key" type="number" min="0" step="0.01" [(ngModel)]="settings[field.key]"></label>
          }
          <button class="primary">Save configuration</button>
        </form>
        }
      </section>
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
            <td><button type="button" class="row-menu-trigger" [attr.aria-label]="'Actions for '+row.name" aria-haspopup="menu" [attr.aria-expanded]="menu()?.id===row.id" (click)="showActions($event,row)">⋯</button></td></tr>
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
    @if(menu();as row){
      <button class="action-dismiss" type="button" aria-label="Dismiss actions" (click)="closeActions()"></button>
      <div class="crud-action-menu platform-menu" [style.top.px]="menuY()" [style.left.px]="menuX" (keydown.escape)="closeActions()" role="menu">
        @for(item of actions(row);track item.key){
          <button role="menuitem" type="button" (click)="selectAction(row,item.key)"><clinic-icon [name]="item.icon"/> {{item.label}}</button>
        }
      </div>
    }
    <p role="status">{{message()}}</p>
    @if (selected(); as clinic) {
      <clinic-crud-modal [title]="modalTitle()" subtitle="Manage clinic access, validity and payments" [premium]="true"
        [formId]="mode()==='manage'?'subscription-action-form':''" [submitLabel]="action==='approve'?'Activate Trial':action==='payment'?'Record Payment':'Save Subscription'"
        [busy]="busy()" (closed)="selected.set(null)">
        <div class="selected-clinic"><clinic-icon name="hospital"/><div><small>Selected clinic</small><strong>{{clinic.name}}</strong></div><span class="state" [attr.data-state]="clinic.status">{{clinic.status}}</span></div>
        @if(mode() === 'history'){
          <ul>@for(item of events(); track item.id){
            <li>{{item.at | date:'medium':'+0530'}} · {{item.action}} {{item.amount ? '· ₹'+item.amount : ''}} {{item.method}} {{item.reference}} {{item.remarks}}</li>
          } @empty { <li>No subscription history.</li> }</ul>
        } @else if(mode()==='details'){
          <dl class="details-grid"><dt>Administrator</dt><dd>{{clinic.administrator?.displayName || '—'}}</dd><dt>Email</dt><dd>{{clinic.administrator?.email || '—'}}</dd><dt>Plan</dt><dd>{{clinic.license?.plan || '—'}}</dd><dt>Expiry</dt><dd>{{clinic.license?.end | date:'medium':'+0530'}}</dd></dl>
        } @else {
          <form id="subscription-action-form" (submit)="$event.preventDefault(); save(form)" #form>
            <label>Subscription action *<select name="action" [ngModel]="action" (ngModelChange)="setAction($event,clinic)">
              @for(option of actions(clinic);track option.key){@if(!['details','history'].includes(option.key)){<option [value]="option.key">{{option.label}}</option>}}
            </select></label>
            @if(action === 'assign' || action === 'renew'){
              <fieldset class="plan-field"><legend>Subscription plan *</legend><div class="plan-grid">
                @for(item of plans;track item.value){
                  <label [class.chosen]="plan===item.value"><input name="plan" type="radio" [value]="item.value" [ngModel]="plan" (ngModelChange)="choosePlan($event)"><span><b>{{item.label}}</b><small>{{item.term}}</small></span><span aria-hidden="true">{{plan===item.value?'✓':'○'}}</span></label>
                }
              </div></fieldset>
              <div class="date-grid">
                <label>Start date (India time) *<input name="start" type="date" required [ngModel]="start" (ngModelChange)="start=$event"></label>
                @if(plan === 'Custom') {<label>Exclusive expiry date *<input name="end" type="date" required [min]="start"></label>}
                @else {<label>Estimated expiry date<output>{{expiryPreview() | date:'dd MMM yyyy':'UTC'}}</output></label>}
              </div>
              @if(plan==='Trial' && clinic.license?.trialUsed){<label class="repeat-trial"><input name="repeat" type="checkbox"> Authorize repeat trial</label>}
            }
            @if(action === 'assign' || action === 'renew' || action === 'payment') {
              <label>Amount (₹) *<input name="amount" type="number" min="0" max="10000000" step="0.01" required [(ngModel)]="amount" [readOnly]="plan==='Trial' && action!=='payment'"></label>
            }
            @if(action === 'payment') {
              <label>Payment method *<select name="method"><option>Cash</option><option>UPI</option><option>Bank Transfer</option><option>Other</option></select></label>
              <label>Confirmed transaction reference<input name="reference" maxlength="100"></label>
            }
            <label>Remarks<textarea name="remarks" maxlength="500" rows="3" placeholder="Optional notes for the subscription history"></textarea></label>
            @if(['assign','renew','approve'].includes(action)){<p class="renewal-info"><clinic-icon name="bell"/> Renewal reminders begin 15 days before expiry. Access ends at the expiry time.</p>}
            <p role="status">{{message()}}</p>
          </form>
        }
      </clinic-crud-modal>
    }
  `,
  styles: `
    :host{display:block;max-width:1550px;margin:auto;padding:clamp(1rem,3vw,3rem);color:var(--ink,#122b45)}
    header,.toolbar{display:flex;gap:.75rem;align-items:center;flex-wrap:wrap} header{justify-content:space-between}
    small{color:#087b81;letter-spacing:.12em;font-weight:800} h1{margin:.3rem 0 1rem}
    .cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:.75rem;margin:1rem 0}
    .cards button{display:grid;gap:.35rem;text-align:left;background:#e8f5fb;color:#064d8c;padding:1rem}
    .cards button:nth-child(3n+2){background:#e8f8f0;color:#116949}
    .cards button:nth-child(3n){background:#fff2dd;color:#84490b}
    .cards button.active{outline:2px solid #00868b} .cards strong{font-size:1.55rem}
    .platform-heading{justify-content:flex-end}.platform-heading>div{margin-right:auto}
    section{padding:1rem;background:var(--paper,white);border:1px solid var(--edge,#dce7ed);border-radius:14px}
    .configuration{margin-bottom:1rem} .config-toggle{display:flex;align-items:center;gap:.5rem;font-weight:650}
    .configuration form{margin-top:1rem;grid-template-columns:repeat(auto-fit,minmax(12rem,1fr))}
    .toolbar{margin:.5rem 0 1rem} .toolbar input{flex:1;min-width:min(14rem,100%)}
    .table-scroll{overflow:auto} table{width:100%;min-width:930px;border-collapse:collapse;font-size:.9rem}
    th,td{text-align:left;padding:.82rem;border-bottom:1px solid var(--edge,#e8eef1)} th{background:var(--tint,#edf6f7)}
    button,input,select,textarea{font:inherit;border:1px solid var(--edge,#c8d9e2);background:var(--paper,white);color:var(--ink,#13334d);border-radius:8px;padding:.55rem .8rem}
    button{cursor:pointer} button:disabled{opacity:.5;cursor:default} .primary{background:#007e84;color:white}
    .state{display:inline-block;background:#e6f3f7;border-radius:20px;padding:.28rem .6rem;white-space:nowrap}
    .state[data-state=Expired],.state[data-state=Suspended]{background:#fee8e9;color:#9c2536}
    form,label{display:grid;gap:.5rem} form{gap:1rem}
    .row-menu-trigger{width:2.5rem;font-size:1.3rem;line-height:1;padding:.4rem}
    .action-dismiss{position:fixed;inset:0;z-index:29;opacity:0;border:0}
    .platform-menu{position:fixed;z-index:30;display:grid;width:min(240px,calc(100vw - 16px));max-height:calc(100dvh - 16px);overflow:auto;padding:.35rem;background:var(--paper,#fff);border:1px solid var(--edge,#dce7ed);border-radius:10px;box-shadow:0 12px 28px #061f3533}
    .platform-menu button{display:flex;align-items:center;gap:.6rem;border:0;text-align:left;min-height:37px}
    .platform-menu button:hover,.platform-menu button:focus-visible{background:var(--tint,#eaf6f7)}
    .selected-clinic{display:flex;align-items:center;gap:.75rem;background:var(--tint,#eef7fb);padding:.9rem;border-radius:10px;margin-bottom:1.1rem}
    .selected-clinic div{display:grid;gap:.25rem;margin-right:auto}.selected-clinic clinic-icon,.renewal-info clinic-icon{color:var(--brand,#007e84)}
    .plan-field{border:0;padding:0;margin:0;min-width:0}.plan-field legend{margin-bottom:.5rem;font-weight:600}
    .plan-grid,.date-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.6rem}
    .plan-grid label{position:relative;display:flex;align-items:center;justify-content:space-between;cursor:pointer;padding:.75rem;border:1px solid var(--edge,#ccdfe9);border-radius:9px}
    .plan-grid label.chosen{border-color:var(--brand,#007e84);background:var(--tint,#e8f7f7)}
    .plan-grid input{position:absolute;opacity:0;width:1px;height:1px}
    .plan-grid label:focus-within{outline:2px solid var(--brand,#007e84)}.plan-grid small{display:block;letter-spacing:0;color:var(--muted,#456079)}
    .date-grid output,.renewal-info{display:flex;align-items:center;gap:.55rem;background:var(--tint,#edf7fa);padding:.6rem .75rem;border-radius:8px}
    .date-grid input,.date-grid label{min-width:0}.repeat-trial{display:flex;align-items:center;gap:.6rem}.repeat-trial input{width:auto;margin:0}
    .details-grid{display:grid;grid-template-columns:auto 1fr;gap:.65rem}.details-grid dd{margin:0;overflow-wrap:anywhere}
  `
})
export class SubscriptionAdmin {
  private readonly api = inject(ClinicApi);
  private readonly preferences = inject(DisplayPreferences);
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
  readonly configOpen = signal(false);
  readonly revenue = computed(() => this.rows().reduce((totals,row)=>({
    monthly:totals.monthly+row.monthlyRevenue,total:totals.total+row.revenue
  }),{monthly:0,total:0}));
  readonly priceFields = [
    {key:'monthly',label:'Monthly'},{key:'twoMonths',label:'Two Months'},
    {key:'halfYearly',label:'Half Yearly'},{key:'yearly',label:'Yearly'},{key:'custom',label:'Custom'}
  ] as const;
  readonly plans = [
    {value:'Trial',label:'Free Trial',term:'30 days'},{value:'Monthly',label:'Monthly',term:'1 month'},
    {value:'Two Months',label:'Two Months',term:'2 months'},{value:'Half Yearly',label:'Half Yearly',term:'6 months'},
    {value:'Yearly',label:'Yearly',term:'12 months'},{value:'Custom',label:'Custom',term:'Choose expiry'}
  ];
  readonly cards = [
    ['Total Registered Clinics','hospital'],['Pending Approvals','clipboard-list'],['Active Trials','calendar-check'],
    ['Active Subscriptions','circle-check'],['Expiring Within 15 Days','clock'],['Expiring Within 7 Days','bell'],
    ['Expired Clinics','circle-alert'],['Suspended Clinics','circle-alert']
  ].map(([label,icon])=>({label,icon}));
  readonly filters = [...this.cards.map(card => card.label),'Paid This Month','Paid'];
  action = 'assign';
  plan = 'Monthly';
  amount = 499;
  start = '';
  private defaultStart = '';
  readonly menu = signal<ClinicRow | null>(null);
  menuX=0;
  readonly menuY=signal(0);
  private menuTrigger?: HTMLElement;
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
    this.plan=value;
    const price = this.priceFields.find(field=>field.label === value);
    this.amount = price ? this.config()?.[price.key] ?? 0 : 0;
  }
  expiryPreview() {
    if(!this.start)return null;
    const date = new Date(this.start + 'T00:00:00Z');
    if (this.plan === 'Trial') date.setUTCDate(date.getUTCDate()+30);
    else {
      const day = date.getUTCDate();
      const months = this.plan === 'Monthly' ? 1 : this.plan === 'Two Months' ? 2 : this.plan === 'Half Yearly' ? 6 : 12;
      date.setUTCDate(1);
      date.setUTCMonth(date.getUTCMonth()+months);
      date.setUTCDate(Math.min(day,new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,0)).getUTCDate()));
    }
    return date;
  }
  actions(row:ClinicRow) {
    const result=[{key:'details',label:'View Details',icon:'eye'}];
    if(row.status==='Pending Approval')result.push({key:'approve',label:'Approve and activate trial',icon:'circle-check'},{key:'reject',label:'Reject registration',icon:'x'});
    result.push({key:'assign',label:'Manage Subscription',icon:'calendar-check'});
    if(row.license?.end && row.status!=='Suspended')result.push({key:'renew',label:'Renew Subscription',icon:'clock'});
    if(row.license && row.license.amount>row.license.paid)result.push({key:'payment',label:'Record Payment',icon:'Billing'});
    result.push({key:'history',label:'Renewal History',icon:'clipboard-list'});
    if(['Trial Active','Active','Expiring Soon','Scheduled','Expired'].includes(row.status))result.push({key:'suspend',label:'Suspend Access',icon:'circle-alert'});
    if(row.status==='Suspended' && (row.days??0)>0)result.push({key:'reactivate',label:'Reactivate Access',icon:'circle-check'});
    return result;
  }
  showActions(event:MouseEvent,row:ClinicRow) {
    const trigger=event.currentTarget as HTMLElement;
    const box=trigger.getBoundingClientRect();
    this.menuTrigger=trigger;
    this.menuX=Math.max(8,Math.min(window.innerWidth-248,box.right-240));
    this.menuY.set(Math.max(8,Math.min(window.innerHeight-8,box.bottom+4)));
    this.menu.set(row);
    requestAnimationFrame(()=>{
      const overlay=trigger.ownerDocument.querySelector<HTMLElement>('.platform-menu');
      if(!overlay || this.menu()?.id!==row.id)return;
      const height=overlay.getBoundingClientRect().height;
      const top=box.bottom+4+height<=window.innerHeight-8 ? box.bottom+4 : box.top-height-4;
      this.menuY.set(Math.max(8,Math.min(window.innerHeight-height-8,top)));
      overlay.querySelector('button')?.focus({preventScroll:true});
    });
  }
  closeActions(){this.menu.set(null);this.menuTrigger?.focus();}
  selectAction(row:ClinicRow,key:string){
    this.closeActions();
    if(key==='history')this.history(row);
    else if(key==='details'){this.selected.set(row);this.mode.set('details');}
    else this.open(row,key);
  }
  modalTitle(){
    if(this.mode()==='history')return 'Renewal History';
    if(this.mode()==='details')return 'Clinic Subscription Details';
    return ({renew:'Renew Subscription',payment:'Record Subscription Payment',suspend:'Suspend Clinic Access',reactivate:'Reactivate Clinic Access',approve:'Approve Clinic',reject:'Reject Registration'} as Record<string,string>)[this.action] || 'Update Clinic Subscription';
  }
  toggleTheme(){this.preferences.dark.set(!this.preferences.dark());}
  setAction(action:string,row:ClinicRow){
    this.action=action;
    const end=row.license?.end ? new Date(row.license.end).getTime() : 0;
    const defaultTime=action==='renew' && end>Date.now()?end:Date.now();
    this.start=this.defaultStart=new Date(defaultTime+19800000).toISOString().slice(0,10);
    if(action==='payment')this.amount=(row.license?.amount??0)-(row.license?.paid??0);
    else this.choosePlan(this.plan);
  }
  open(row: ClinicRow,key='assign') {
    this.selected.set(row); this.mode.set('manage'); this.message.set('');
    this.plan = 'Monthly'; this.setAction(key,row); this.requestId = crypto.randomUUID();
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
      start:this.start===this.defaultStart?null:toDate(f.get('start')), end:toDate(f.get('end')), amount:Number(f.get('amount') ?? 0),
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
      <div class="plan-summary">
        <div class="summary-head"><small>Current plan</small><span>{{details().status}}</span></div>
        <h1>{{title()}}</h1><p>{{name()}}</p>
        @if(details().days !== null && !['Expired','Suspended'].includes(details().status)){
          <p class="remaining"><strong>{{details().days}}</strong> days remaining</p>
          @if(totalDays()>0){<progress aria-label="Days remaining" [max]="totalDays()" [value]="details().days ?? 0"></progress>}
        }
      </div>
      @if(details().status === 'Pending Approval'){<p>Super Admin approval is required before clinical access is enabled.</p>}
      @if(details().status === 'Expired' || details().status === 'Suspended'){<p>Contact renewal support to restore access to your clinic workspace.</p>}
      <dl><div><dt>Start date</dt><dd>{{(details().license?.start | date:'mediumDate':'+0530') || '—'}}</dd></div>
      <div><dt>Expiry date</dt><dd>{{(details().license?.end | date:'mediumDate':'+0530') || '—'}}</dd></div>
      @if(details().license; as license){<div><dt>Subscription amount</dt><dd>₹{{license.amount.toFixed(2)}}</dd></div><div><dt>Amount paid</dt><dd>₹{{license.paid.toFixed(2)}}</dd></div>}</dl>
      @if(showHistory()){
        <button class="history-toggle" (click)="loadHistory()" [attr.aria-expanded]="historyRows()!==null"><b>Renewal History</b><small>View previous plans and payments</small></button>
        @if(historyRows(); as rows) {
          <ul>@for(row of rows; track row.id){<li>{{row.at | date:'mediumDate':'+0530'}} · {{row.action}} {{row.amount ? '· ₹'+row.amount : ''}}</li>}
          @empty {<li>No subscription history.</li>}</ul>
        }
        @if(historyError()){<p role="alert">Unable to load subscription history.</p>}
      }
      <div class="support"><small>Need help with renewal?</small><b>{{details().supportName || 'Mahendra Patel'}}</b><a [href]="'tel:'+mobile()">{{mobile()}}</a></div>
      <a class="renew" [href]="whatsapp()" target="_blank" rel="noopener noreferrer">Renew via WhatsApp</a>
    </section>
  `,
  styles: `
    section{width:min(100%,36rem);margin:auto;color:var(--ink,#102a43);background:var(--paper,#fff);border-radius:14px;padding:1rem}
    .plan-summary{border-radius:12px;background:var(--tint,#eaf7f7);border:1px solid var(--edge,#b9e3e2);padding:1rem}
    .summary-head{display:flex;justify-content:space-between;align-items:center;gap:.5rem}.summary-head span{border-radius:20px;padding:.25rem .6rem;background:#dbf4e8;color:#116347;font-size:.8rem}
    h1{font-size:clamp(1.4rem,5vw,2rem);margin:.4rem 0} p{margin:.4rem 0}
    .remaining strong{font-size:1.8rem}progress{width:100%;height:.65rem;accent-color:#00868b}
    .warning .plan-summary{border-color:#efbc70}.urgent .plan-summary{border-color:#e5999e}small,strong{color:var(--brand,#007f86);font-weight:750}
    .warning strong{color:#9a5207}.urgent strong{color:#a32938}dl{display:grid;grid-template-columns:1fr 1fr;gap:1rem;margin:1rem 0}dd{margin:.25rem 0 0;font-weight:650}
    dt{color:var(--muted,#496179)}.support,.history-toggle{display:grid;gap:.25rem;border-radius:10px;padding:.75rem;margin:.7rem 0;background:var(--tint,#edf5f8);color:var(--ink,#102a43)}
    .history-toggle{border:1px solid var(--edge,#cbdde7);text-align:left;width:100%;cursor:pointer}.renew{display:block;text-align:center;background:#087f57;color:white;border-radius:9px;padding:.7rem 1rem;text-decoration:none;font-weight:650}
  `
})
export class SubscriptionStatusCard {
  readonly details = input.required<LicenseStatus>();
  readonly name = input.required<string>();
  readonly totalDays = computed(() => {
    const license=this.details().license;
    return license?.start && license.end ? Math.max(0,Math.ceil((Date.parse(license.end)-Date.parse(license.start))/86400000)) : 0;
  });
  readonly showHistory = input(false);
  readonly historyRows = signal<AuditRow[] | null>(null);
  readonly historyError = signal(false);
  private readonly api = inject(ClinicApi);
  loadHistory() {
    if(this.historyRows()!==null){this.historyRows.set(null);return;}
    this.historyError.set(false);
    this.api.get<AuditRow[]>('/subscription/history').subscribe({
      next: rows=>this.historyRows.set(rows),error:()=>this.historyError.set(true)
    });
  }
  readonly title = computed(() => {
    switch (this.details().status) {
      case 'Expired': return 'Your Subscription Has Expired';
      case 'Expiring Soon': return 'Subscription Expiring Soon!';
      case 'Active': case 'Trial Active': return this.details().license?.plan==='Trial'?'30-Day Free Trial':this.details().license?.plan || 'Active Subscription';
      default: return this.details().status;
    }
  });
  readonly mobile = computed(() => this.details().supportMobile || '+916353963044');
  readonly whatsapp = computed(() => 'https://wa.me/'+this.mobile().replace(/\D/g,'')+'?text=' + encodeURIComponent(
    'Hello, I would like to renew the Clinic Management System subscription for '+this.name()+
    '. Current plan: '+(this.details().license?.plan || 'Unassigned')+'.'));
}
