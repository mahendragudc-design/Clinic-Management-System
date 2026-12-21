import { Component, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ClinicApi, Session } from './clinic-api';
import { AppDateRangePickerComponent, DateRange } from './date-controls';
import { ClinicChart } from './clinic-chart';
import { ClinicIcon, DisplayPreferences } from './clinic-ui';
import { documentMoney, renderClinicalDocument, type DocumentMode } from './clinical-pdf';

interface Report {
  from: string; to: string; method: string | null; paymentMethods: string[];
  collected: number; pending: number; invoices: number; payments: number;
  openInvoices: number; settledInvoices: number;
  methods: {method:string; amount:number; count:number}[];
  trend: {date:string; amount:number}[];
}

@Component({
  selector:'clinic-collection-reports',
  imports:[FormsModule,AppDateRangePickerComponent,ClinicChart,ClinicIcon],
  template:`
    <div class="page-head analytics-head"><div><h1>Reports &amp; Analytics</h1><p>Monitor collections and invoice balances.</p></div>
      <button type="button" class="solid" [disabled]="loading() || !report()" (click)="export('download')"><clinic-icon name="download"/> Export report</button>
    </div>
    @if(report();as data){
      <div class="analytics-metrics">
        @for(metric of metrics();track metric.label){
          <section class="card" [attr.data-tone]="metric.tone"><span class="analytics-icon"><clinic-icon [name]="metric.icon"/></span>
            <span>{{metric.label}}</span><strong>{{metric.value}}</strong><small>{{metric.scope}}</small>
          </section>
        }
      </div>
    }
    <form class="card panel analytics-filters" (submit)="$event.preventDefault();load()">
      <h2>Report filters</h2>
      <fieldset><legend class="analytics-sr">Date preset</legend>
        @for(option of presets;track option){<button type="button" class="outline" [class.current]="preset===option" [attr.aria-pressed]="preset===option" (click)="setPreset(option)">{{option}}</button>}
      </fieldset>
      <div class="analytics-inputs">
        <app-date-range-picker name="range" [ngModel]="range" (ngModelChange)="changeRange($event)" [required]="true"/>
        <label>Payment method<select name="method" [(ngModel)]="method"><option value="">All payment methods</option>
          @for(item of report()?.paymentMethods;track item){<option [value]="item">{{item}}</option>}</select></label>
      </div>
      <div class="actions analytics-actions"><button type="button" class="outline" (click)="reset()">Reset filters</button><button class="solid" [disabled]="loading()">Apply filters</button></div>
    </form>
    @if(error()){<p class="card status-message" role="alert">{{error()}}</p>}
    @if(loading()){<p role="status">Loading report…</p>}
    @if(report();as data){
      <div class="analytics-charts">
        <section class="card panel analytics-trend">
          <div class="analytics-chart-filter"><label>Group revenue by<select aria-label="Group revenue by" [ngModel]="period()" (ngModelChange)="period.set($event)"><option>Daily</option><option>Weekly</option><option>Monthly</option></select></label></div>
          @defer (on immediate) {
            <clinic-chart title="Revenue Overview" [period]="data.from+' to '+data.to" kind="bar" [labels]="trend().labels" [series]="[{label:'Collections',data:trend().values}]"/>
          }
        </section>
        <section class="card panel">
          @defer (on immediate){
            @if(data.methods.length){<clinic-chart title="Collections by Payment Method" period="Selected dates and payment method" kind="doughnut" [labels]="methodLabels()" [series]="[{label:'Collections',data:methodValues()}]"/>}
            @else{<h2>Collections by Payment Method</h2><p>No collections match these filters.</p>}
          }
        </section>
        <section class="card panel">
          @defer (on immediate){
            @if(data.settledInvoices || data.openInvoices){<clinic-chart title="Paid vs Outstanding Invoices" period="All non-cancelled invoices" kind="doughnut" [labels]="['Settled','Outstanding']" [series]="[{label:'Invoices',data:[data.settledInvoices,data.openInvoices]}]"/>}
            @else{<h2>Paid vs Outstanding Invoices</h2><p>No invoices yet.</p>}
          }
        </section>
      </div>
      <section class="card panel analytics-table">
        <h2>Payment collections</h2><p>{{data.from}} to {{data.to}} · {{data.method || 'All payment methods'}}</p>
        <div class="crud-scroll"><table aria-label="Payment collections"><thead><tr>
          <th><button class="link" (click)="setSort('method')">Payment method ↕</button></th>
          <th><button class="link" (click)="setSort('count')">Payments ↕</button></th>
          <th><button class="link" (click)="setSort('amount')">Amount ↕</button></th>
        </tr></thead><tbody>
          @for(row of visibleRows();track row.method){<tr><td>{{row.method}}</td><td>{{row.count}}</td><td>{{ui.amount(row.amount)}}</td></tr>}
          @empty{<tr><td colspan="3">No collections match these filters.</td></tr>}
        </tbody><tfoot><tr><th>Total</th><th>{{data.payments}}</th><th>{{ui.amount(data.collected)}}</th></tr></tfoot></table></div>
        @if(data.methods.length>pageSize){<div class="actions"><button class="outline" [disabled]="page()===0" (click)="page.set(page()-1)">Previous</button><button class="outline" [disabled]="(page()+1)*pageSize>=data.methods.length" (click)="page.set(page()+1)">Next</button></div>}
        <div class="actions analytics-actions">
          <button class="outline" [disabled]="loading()" (click)="export('view')">View PDF</button>
          <button class="outline" [disabled]="loading()" (click)="export('print')">Print</button>
          <button class="solid" [disabled]="loading()" (click)="export('download')">Download PDF</button>
        </div>
      </section>
    }
  `
})
export class CollectionReports {
  private readonly api=inject(ClinicApi);
  readonly ui=inject(DisplayPreferences);
  readonly clinic=input.required<Session>();
  readonly report=signal<Report|null>(null);
  readonly loading=signal(false);
  readonly error=signal('');
  readonly period=signal<'Daily'|'Weekly'|'Monthly'>('Daily');
  readonly presets=['Today','Yesterday','This Week','This Month','Last Month','This Year','Custom'];
  preset='This Month';
  range:DateRange={from:'',to:''};
  method='';
  readonly page=signal(0);
  readonly pageSize=8;
  readonly sorting=signal<{key:'method'|'count'|'amount';ascending:boolean}>({key:'method',ascending:true});
  private request=0;

  constructor(){this.reset();}
  private format(date:Date){return date.toISOString().slice(0,10);}
  private today(){return new Date(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())+'T00:00:00Z');}
  setPreset(option:string){
    this.preset=option;
    if(option==='Custom')return;
    const today=this.today();
    const from=new Date(today),to=new Date(today);
    switch(option){
      case 'Yesterday':from.setUTCDate(from.getUTCDate()-1);to.setUTCDate(to.getUTCDate()-1);break;
      case 'This Week':from.setUTCDate(from.getUTCDate()-((from.getUTCDay()+6)%7));break;
      case 'This Month':from.setUTCDate(1);break;
      case 'Last Month':from.setUTCMonth(from.getUTCMonth()-1,1);to.setUTCDate(0);break;
      case 'This Year':from.setUTCMonth(0,1);break;
    }
    this.range={from:this.format(from),to:this.format(to)};
  }
  changeRange(value:DateRange){this.range=value;this.preset='Custom';}
  reset(){this.method='';this.setPreset('This Month');this.load();}
  load(){
    const req=++this.request;
    this.loading.set(true);this.error.set('');
    this.api.get<Report>('/reports/collections',{...this.range,...(this.method?{method:this.method}:{})}).subscribe({
      next:data=>{if(req===this.request){this.report.set(data);this.page.set(0);this.loading.set(false);}},
      error:e=>{if(req===this.request){this.loading.set(false);this.error.set(e.error?.error || 'Unable to load the report.');}}
    });
  }
  readonly metrics=computed(()=>{
    const r=this.report();if(!r)return [];
    return [
      {label:'Total Collections',value:this.ui.amount(r.collected),scope:'Selected period and method',tone:'teal',icon:'wallet'},
      {label:'Outstanding Amount',value:this.ui.amount(r.pending),scope:'Across all non-cancelled invoices',tone:'amber',icon:'circle-alert'},
      {label:'Total Invoices',value:r.invoices,scope:'Issued in the selected period',tone:'blue',icon:'clipboard-list'},
      {label:'Payments Received',value:r.payments,scope:'Selected period and method',tone:'green',icon:'circle-check'}
    ];
  });
  readonly methodLabels=computed(()=>this.report()?.methods.map(m=>m.method)??[]);
  readonly methodValues=computed(()=>this.report()?.methods.map(m=>m.amount)??[]);
  readonly trend=computed(()=>{
    const r=this.report();const period=this.period();
    if(!r)return {labels:[],values:[]};
    const amounts=new Map(r.trend.map(d=>[d.date,d.amount]));
    const grouped=new Map<string,number>();
    const date=new Date(r.from+'T00:00:00Z');
    for(;this.format(date)<=r.to;date.setUTCDate(date.getUTCDate()+1)){
      const day=this.format(date), bucket=new Date(date);
      if(period==='Weekly')bucket.setUTCDate(bucket.getUTCDate()-((bucket.getUTCDay()+6)%7));
      if(period==='Monthly')bucket.setUTCDate(1);
      const label=this.format(bucket);
      grouped.set(label,(grouped.get(label)??0)+(amounts.get(day)??0));
    }
    return {labels:[...grouped.keys()],values:[...grouped.values()]};
  });
  setSort(key:'method'|'count'|'amount'){
    const current=this.sorting();
    this.sorting.set({key,ascending:key===current.key?!current.ascending:true});this.page.set(0);
  }
  readonly visibleRows=computed(()=>{
    const {key,ascending}=this.sorting();
    return [...(this.report()?.methods??[])].sort((a,b)=>{
      const direction=ascending?1:-1;
      return direction*(key==='method'?a.method.localeCompare(b.method):a[key]-b[key]);
    }).slice(this.page()*this.pageSize,(this.page()+1)*this.pageSize);
  });
  async export(mode:DocumentMode){
    const report=this.report();if(!report)return;
    try{
      await renderClinicalDocument({brand:this.clinic(),title:'Collection report',filename:'Collections-'+report.from+'-'+report.to,
        fields:[['From',report.from],['Through',report.to],['Payment method',report.method || 'All']],
        tables:[{columns:['Payment method','Payments','Amount'],widths:[83,36,54],rows:report.methods.map(m=>[m.method,String(m.count),documentMoney(m.amount)])}],
        totals:[['Collected in period',documentMoney(report.collected)],['Outstanding across all invoices',documentMoney(report.pending)]]
      },mode);
    }catch{this.error.set('Unable to open the collection report.');}
  }
}
