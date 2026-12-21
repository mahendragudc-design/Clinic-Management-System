import { SlicePipe } from '@angular/common';
import { Component, computed, inject, input, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ClinicApi, Session } from './clinic-api';
import { ClinicChart } from './clinic-chart';
import { ClinicCalendar } from './clinic-calendar';
import { documentMoney, renderClinicalDocument } from './clinical-pdf';

export interface StockBatch {id:string;batch:string;available:number;expiry:string;supplier?:string}
export interface DispensedBatch {id:string;stockReceiptId:string;batch:string;quantity:number;quarantined:number;amount:number;at:string}
interface Economics {from:string;to:string;sales:number;cost:number;profit:number;purchased:number;value:number;todaySales:number;quarantined:number;daily:{date:string;sales:number;cost:number;units:number}[]}
interface Movement {id:string;name:string;batch:string;quantity:number;stockDelta:number;balance:number;kind:string;actor:string;at:string;reason:string}
interface Page {rows:Movement[];count:number;page:number}

@Component({
  selector:'clinic-pharmacy-analytics',
  imports:[ClinicChart,ClinicCalendar,SlicePipe],
  template:`
    <section class="card panel">
      <header class="crud-header"><div><h2>Pharmacy Analytics</h2><p>Confirmed dispensing and batch acquisition costs</p></div>
        <button type="button" class="outline" (click)="export()" [disabled]="!report()">Download profit PDF</button>
      </header>
      <form class="crud-form" #reportFilter (submit)="$event.preventDefault();load(reportFilter)">
        <label>From date<input type="date" name="from" [value]="report()?.from"></label>
        <label>To date<input type="date" name="to" [value]="report()?.to"></label>
        <div class="actions"><button class="solid">Apply filters</button></div>
      </form>
      @if(error()){<p role="alert">{{error()}}</p>}
      @if(report();as r){
        <div class="analytics-metrics">
          @for(card of cards();track card.label){<section class="card" [attr.data-tone]="card.tone"><span>{{card.label}}</span><strong>{{money(card.value)}}</strong><small>{{card.period}}</small></section>}
        </div>
        <p>{{r.quarantined}} patient-returned units quarantined in this period. Sales and cost totals reflect original confirmed dispensing before any refund or credit.</p>
        @defer(on immediate){
          @if(r.daily.length){<div class="analytics-charts"><section class="card panel analytics-trend">
            <clinic-chart title="Sales and batch costs" [period]="r.from+' to '+r.to" kind="bar" [labels]="dates()" [series]="series()"/>
          </section></div>}
        }
        <div class="crud-scroll"><table aria-label="Daily pharmacy profit"><thead><tr><th>Date</th><th>Units</th><th>Sales</th><th>Batch costs</th><th>Gross profit before returns</th></tr></thead>
          <tbody>@for(row of r.daily;track row.date){<tr><td>{{row.date}}</td><td>{{row.units}}</td><td>{{money(row.sales)}}</td><td>{{money(row.cost)}}</td><td>{{money(row.sales-row.cost)}}</td></tr>}
          @empty{<tr><td colspan="5">No confirmed dispensing in this period.</td></tr>}</tbody>
        </table></div>
      }
    </section>
    <section class="card panel">
      <header><h2>Stock adjustment and return history</h2></header>
      <div class="crud-scroll"><table aria-label="Stock adjustments and returns"><thead><tr><th>Date</th><th>Medicine</th><th>Batch</th><th>Movement</th><th>Units</th><th>Stock change</th><th>Balance after</th><th>Reason</th></tr></thead>
      <tbody>@for(row of movements().rows;track row.id){<tr><td>{{row.at | slice:0:10}}</td><td>{{row.name}}</td><td>{{row.batch}}</td><td>{{row.kind==='Patient return'?'Patient return · Quarantined':row.kind}}</td><td>{{row.quantity}}</td><td>{{row.stockDelta}}</td><td>{{row.balance}}</td><td>{{row.reason}}</td></tr>}
      @empty{<tr><td colspan="8">No adjustments or returns recorded.</td></tr>}</tbody></table></div>
      <footer class="crud-pager"><span>Page {{movements().page}}</span><button class="outline" [disabled]="movements().page<=1" (click)="loadMovements(movements().page-1)">Previous</button><button class="outline" [disabled]="movements().page*20>=movements().count" (click)="loadMovements(movements().page+1)">Next</button></footer>
    </section>
  `
})
export class PharmacyAnalytics {
  private readonly api=inject(ClinicApi);
  readonly session=input.required<Session>();
  readonly money=documentMoney;
  readonly report=signal<Economics|null>(null);
  readonly movements=signal<Page>({rows:[],count:0,page:1});
  readonly error=signal('');
  readonly dates=computed(()=>this.report()?.daily.map(row=>row.date)??[]);
  readonly series=computed(()=>[
    {label:'Sales',data:this.report()?.daily.map(row=>row.sales)??[]},
    {label:'Batch costs',data:this.report()?.daily.map(row=>row.cost)??[]}
  ]);
  readonly cards=computed(()=>{
    const r=this.report();
    return r?[
      {label:"Today's Medicine Sales",value:r.todaySales,tone:'teal',period:'Today · India time'},
      {label:'Stock Receipt Purchases',value:r.purchased,tone:'blue',period:'Selected period'},
      {label:'Sellable Stock Value',value:r.value,tone:'amber',period:'Current batch acquisition cost'},
      {label:'Estimated Gross Profit',value:r.profit,tone:'green',period:'Selected period · before refunds and credits'}
    ]:[];
  });
  constructor(){void this.load();void this.loadMovements(1);}
  async load(form?:HTMLFormElement){
    this.error.set('');
    const params:Record<string,string>={};
    if(form)for(const [key,value] of new FormData(form))if(value)params[key]=String(value);
    try{this.report.set(await firstValueFrom(this.api.get<Economics>('/pharmacy/economics',params)));}
    catch(e){this.error.set((e as {error?:{error?:string}}).error?.error||'Unable to load pharmacy analytics.');}
  }
  async loadMovements(page:number){
    try{this.movements.set(await firstValueFrom(this.api.get<Page>('/pharmacy/movements',{page})));}
    catch{this.error.set('Unable to load stock movements.');}
  }
  async export(){
    const r=this.report();if(!r)return;
    try{await renderClinicalDocument({brand:this.session(),title:'Pharmacy gross profit before returns',filename:'Pharmacy-Gross-Profit-'+r.from+'-'+r.to,
      fields:[['From',r.from],['Through',r.to],['Quarantined returns',String(r.quarantined)]],
      tables:[{columns:['Date','Units','Sales','Batch costs','Gross profit'],widths:[34,19,40,40,40],rows:r.daily.map(x=>[x.date,String(x.units),this.money(x.sales),this.money(x.cost),this.money(x.sales-x.cost)])}],
      totals:[['Confirmed dispensing sales',this.money(r.sales)],['Batch cost of goods sold',this.money(r.cost)],['Gross profit before returns',this.money(r.profit)]]
    });}catch{this.error.set('Unable to generate pharmacy profit PDF.');}
  }
}
